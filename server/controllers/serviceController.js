const mongoose = require("mongoose");
const Service = require("../models/Service");
const Vehicle = require("../models/Vehicle");
const Payment = require("../models/Payment");
const { isDemoTrackingEnabled } = require("../services/demoServiceTracking");
const {
    TRACKING_STAGES,
    TrackingError,
    getTrackingSnapshot,
    validateTrackingTransition,
    legacyStatusForTracking
} = require("../services/serviceTracking");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
function getConfiguredServiceCost(serviceType) {
    if (!process.env.SERVICE_PRICES_JSON) return 0;
    try {
        const prices = JSON.parse(process.env.SERVICE_PRICES_JSON);
        const cost = Number(prices?.[serviceType]);
        return Number.isFinite(cost) && cost > 0 ? cost : 0;
    } catch (_error) {
        return 0;
    }
}

const historyForQuery = (query) => query
    .populate("customer", "name email")
    .populate("vehicle")
    .populate("statusHistory.updatedBy", "name email role");

function serializeService(service) {
    const record = typeof service?.toObject === "function" ? service.toObject() : { ...service };
    return { ...record, ...getTrackingSnapshot(record) };
}

async function attachPaymentDetails(records) {
    const serviceIds = records.map((record) => record._id);
    if (!serviceIds.length) return records;
    const payments = await Payment.find({ service: { $in: serviceIds } }).sort({ updatedAt: -1 });
    const latestByService = new Map();
    for (const payment of payments) {
        const key = payment.service.toString();
        if (!latestByService.has(key)) latestByService.set(key, payment);
    }
    return records.map((record) => {
        const payment = latestByService.get(record._id.toString());
        return {
            ...record,
            payment: payment ? {
                status: payment.status,
                amount: payment.amount,
                currency: payment.currency,
                paidAt: payment.paidAt,
                updatedAt: payment.updatedAt,
                stripeSessionId: payment.stripeSessionId,
                paymentIntentId: payment.paymentIntentId
            } : null
        };
    });
}

function createTrackingEntry(status, message, updatedBy, updatedAt = new Date()) {
    return { status, message, updatedBy: updatedBy || null, updatedAt };
}

function emitTrackingUpdate(req, service) {
    const io = req.app?.get?.("io");
    if (!io) return;

    const latest = service.statusHistory?.[service.statusHistory.length - 1];
    if (!latest) return;

    try {
        io.to(`booking:${service._id}`).emit("serviceStatusUpdated", {
            bookingId: service._id.toString(),
            serviceStatus: service.serviceStatus,
            message: latest.message,
            updatedAt: latest.updatedAt,
            updatedBy: latest.updatedBy || null,
            estimatedCompletionAt: service.estimatedCompletionAt || null,
            statusHistory: service.statusHistory
        });
    } catch (error) {
        console.error("Could not emit service tracking update:", error.message);
    }
}

function legacyStatusMatchesTracking(status, serviceStatus) {
    if (status === "Pending") return false;
    if (status === "Confirmed") return serviceStatus === "BOOKING_CONFIRMED";
    if (status === "In Progress") return [
        "VEHICLE_RECEIVED", "INSPECTION_COMPLETED", "REPAIR_IN_PROGRESS", "QUALITY_CHECK", "READY_FOR_PICKUP"
    ].includes(serviceStatus);
    if (status === "Completed") return serviceStatus === "COMPLETED";
    if (status === "Cancelled") return serviceStatus === "CANCELLED";
    return false;
}

function materializeTrackingSnapshot(service) {
    const snapshot = getTrackingSnapshot(service);
    service.serviceStatus = snapshot.serviceStatus;
    service.statusHistory = snapshot.statusHistory.map((entry) => ({
        status: entry.status,
        message: entry.message,
        updatedBy: entry.updatedBy?._id || entry.updatedBy || null,
        updatedAt: entry.updatedAt || service.updatedAt || new Date()
    }));
}

function respondTrackingError(res, error) {
    if (error instanceof TrackingError) {
        return res.status(error.statusCode).json({ message: error.message });
    }

    if (["ValidationError", "CastError"].includes(error.name)) {
        return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: "Could not update service tracking." });
}

// Customer books a service for their own vehicle. Admin may create a booking for a vehicle;
// the booking is recorded against the vehicle's owner. Pending bookings are not tracking-confirmed.
const createService = async (req, res) => {
    try {
        const { vehicle, serviceType, description, appointmentDate } = req.body;
        if (!vehicle || !serviceType || !appointmentDate) {
            return res.status(400).json({ message: "Vehicle, service type and appointment date are required." });
        }
        if (!isValidId(vehicle)) return res.status(400).json({ message: "Invalid vehicle ID." });

        const vehicleRecord = await Vehicle.findById(vehicle);
        if (!vehicleRecord) return res.status(404).json({ message: "Vehicle not found." });
        if (req.user.role !== "admin" && vehicleRecord.owner.toString() !== req.user.id.toString()) {
            return res.status(403).json({ message: "You cannot book a service for another customer's vehicle." });
        }

        const date = new Date(appointmentDate);
        if (Number.isNaN(date.getTime()) || date <= new Date()) {
            return res.status(400).json({ message: "Appointment date must be a valid future date." });
        }

        const service = await Service.create({
            customer: vehicleRecord.owner,
            vehicle,
            serviceType,
            description: typeof description === "string" ? description.trim() : "",
            appointmentDate,
            status: "Pending",
            serviceStatus: null,
            statusHistory: [],
            cost: getConfiguredServiceCost(serviceType),
            paymentStatus: "unpaid"
        });

        const populatedService = await historyForQuery(Service.findById(service._id));
        return res.status(201).json({
            message: "Service booked successfully.",
            service: serializeService(populatedService)
        });
    } catch (error) {
        if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: error.message });
        return res.status(500).json({ message: "Could not create service booking." });
    }
};

const getServices = async (req, res) => {
    try {
        const filter = req.user.role === "admin" ? {} : { customer: req.user.id };
        const services = await historyForQuery(Service.find(filter).sort({ appointmentDate: -1, createdAt: -1 }));
        const records = services.map(serializeService);
        const recordsWithPayments = await attachPaymentDetails(records);
        return res.status(200).json({ success: true, count: recordsWithPayments.length, services: recordsWithPayments });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve service bookings." });
    }
};

const getServiceById = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid service ID." });
        const filter = req.user.role === "admin"
            ? { _id: req.params.id }
            : { _id: req.params.id, customer: req.user.id };
        const service = await historyForQuery(Service.findOne(filter));
        if (!service) return res.status(404).json({ message: "Service booking not found." });
        const [record] = await attachPaymentDetails([serializeService(service)]);
        return res.status(200).json({ success: true, service: record });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve service booking." });
    }
};

// Customer-specific service history for one vehicle. Admin can view any vehicle history.
const getVehicleServiceHistory = async (req, res) => {
    try {
        const { vehicleId } = req.params;
        if (!isValidId(vehicleId)) return res.status(400).json({ message: "Invalid vehicle ID." });

        const vehicleFilter = req.user.role === "admin"
            ? { _id: vehicleId }
            : { _id: vehicleId, owner: req.user.id };
        const vehicle = await Vehicle.findOne(vehicleFilter);
        if (!vehicle) return res.status(404).json({ message: "Vehicle not found." });

        const services = await historyForQuery(Service.find({ vehicle: vehicle._id }).sort({ appointmentDate: -1, createdAt: -1 }));
        const records = services.map(serializeService);
        const recordsWithPayments = await attachPaymentDetails(records);
        return res.status(200).json({ success: true, vehicle, count: recordsWithPayments.length, services: recordsWithPayments });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve vehicle service history." });
    }
};

const getServiceTracking = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid service ID." });
        const filter = req.user.role === "admin"
            ? { _id: req.params.id }
            : { _id: req.params.id, customer: req.user.id };
        const service = await historyForQuery(Service.findOne(filter));
        if (!service) return res.status(404).json({ message: "Service booking not found." });

        const record = serializeService(service);
        return res.status(200).json({
            success: true,
            tracking: {
                bookingId: service._id,
                vehicle: record.vehicle,
                serviceType: record.serviceType,
                bookingStatus: record.status,
                serviceStatus: record.serviceStatus,
                statusHistory: record.statusHistory,
                estimatedCompletionAt: record.estimatedCompletionAt || null,
                updatedAt: record.updatedAt,
                demoMode: isDemoTrackingEnabled()
            }
        });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve service tracking." });
    }
};

const updateServiceTracking = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid service ID." });
        const { serviceStatus, message, estimatedCompletionAt } = req.body || {};
        if (typeof message !== "string" || !message.trim() || message.trim().length > 500) {
            return res.status(400).json({ message: "A progress message of 1 to 500 characters is required." });
        }
        if (estimatedCompletionAt !== undefined && estimatedCompletionAt !== null && typeof estimatedCompletionAt !== "string") {
            return res.status(400).json({ message: "Estimated completion must be a valid date or null." });
        }
        const completionDate = estimatedCompletionAt == null ? null : new Date(estimatedCompletionAt);
        if (estimatedCompletionAt && Number.isNaN(completionDate.getTime())) {
            return res.status(400).json({ message: "Estimated completion must be a valid date or null." });
        }

        const service = await Service.findById(req.params.id);
        if (!service) return res.status(404).json({ message: "Service booking not found." });
        if (serviceStatus !== "CANCELLED" && service.paymentStatus !== "paid") {
            return res.status(409).json({ message: "Customer payment must be confirmed before service work can proceed." });
        }
        const previousStatus = validateTrackingTransition(service, serviceStatus);

        materializeTrackingSnapshot(service);
        const now = new Date();
        service.serviceStatus = serviceStatus;
        service.status = legacyStatusForTracking(serviceStatus);
        service.estimatedCompletionAt = ["COMPLETED", "CANCELLED"].includes(serviceStatus)
            ? null
            : estimatedCompletionAt === undefined ? service.estimatedCompletionAt : completionDate;
        service.statusHistory.push(createTrackingEntry(serviceStatus, message.trim(), req.user.id, now));
        await service.save();

        const updated = await historyForQuery(Service.findById(service._id));
        emitTrackingUpdate(req, updated);
        const record = serializeService(updated);
        return res.status(200).json({
            message: "Service tracking updated successfully.",
            service: record,
            tracking: {
                bookingId: updated._id,
                vehicle: record.vehicle,
                serviceType: record.serviceType,
                bookingStatus: record.status,
                serviceStatus: record.serviceStatus,
                statusHistory: record.statusHistory,
                estimatedCompletionAt: record.estimatedCompletionAt || null,
                updatedAt: record.updatedAt
            },
            previousStatus
        });
    } catch (error) {
        return respondTrackingError(res, error);
    }
};

// Admin-only: update the legacy booking state and/or cost. Tracking and payment remain separate.
const updateServiceStatus = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid service ID." });
        const { status, cost } = req.body;
        if (status === undefined && cost === undefined) {
            return res.status(400).json({ message: "Provide a status, a cost, or both." });
        }

        const allowedStatuses = ["Pending", "Confirmed", "In Progress", "Completed", "Cancelled"];
        if (status !== undefined && !allowedStatuses.includes(status)) {
            return res.status(400).json({ message: "Invalid service status." });
        }
        if (cost !== undefined && (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0)) {
            return res.status(400).json({ message: "Cost must be a non-negative number." });
        }

        const service = await Service.findById(req.params.id);
        if (!service) return res.status(404).json({ message: "Service booking not found." });
        if (
            status !== undefined &&
            status !== service.status &&
            ["Confirmed", "In Progress", "Completed"].includes(status) &&
            service.paymentStatus !== "paid"
        ) {
            return res.status(409).json({ message: "Customer payment must be confirmed before confirming or processing this service." });
        }
        if (
            service.paymentStatus === "paid" && cost !== undefined && cost !== service.cost
        ) {
            return res.status(409).json({ message: "Cannot modify the cost of an already paid service." });
        }
        if (
            service.paymentStatus === "pending" && cost !== undefined && cost !== service.cost
        ) {
            return res.status(409).json({ message: "Cannot change the cost while a payment session is active." });
        }

        let trackingChanged = false;
        const effectiveTrackingStatus = getTrackingSnapshot(service).serviceStatus;
        if (status !== undefined && service.serviceStatus) {
            const allowedCancellation = status === "Cancelled" && !["COMPLETED", "CANCELLED"].includes(effectiveTrackingStatus);
            const allowedCompletion = status === "Completed" && effectiveTrackingStatus === "READY_FOR_PICKUP";
            if (!allowedCancellation && !allowedCompletion && !legacyStatusMatchesTracking(status, effectiveTrackingStatus)) {
                return res.status(409).json({ message: "The booking status must match the current live service stage." });
            }
        }
        if (
            status !== undefined && !service.serviceStatus &&
            ["COMPLETED", "CANCELLED"].includes(effectiveTrackingStatus) &&
            !legacyStatusMatchesTracking(status, effectiveTrackingStatus)
        ) {
            return res.status(409).json({ message: "Completed or cancelled service bookings cannot be reopened." });
        }
        if (status === "In Progress" && ["Pending", "Confirmed"].includes(service.status)) {
            return res.status(409).json({ message: "Start a confirmed service through the next live tracking stage." });
        }
        if (status === "Completed" && service.status !== "Completed" && effectiveTrackingStatus !== "READY_FOR_PICKUP") {
            return res.status(409).json({ message: "Advance live tracking through Ready for Pickup before completing the service." });
        }

        if (status !== undefined && status === "Confirmed" && !service.serviceStatus) {
            if (!["Pending", "Confirmed"].includes(service.status)) {
                return res.status(409).json({ message: "A service already in progress or terminal cannot be reconfirmed." });
            }
            const snapshot = getTrackingSnapshot(service);
            service.serviceStatus = "BOOKING_CONFIRMED";
            service.statusHistory = snapshot.statusHistory.length
                ? snapshot.statusHistory.map((entry) => ({
                    status: entry.status,
                    message: entry.message,
                    updatedBy: entry.updatedBy?._id || entry.updatedBy || null,
                    updatedAt: entry.updatedAt || service.updatedAt || new Date()
                }))
                : [];
            if (!service.statusHistory.some((entry) => entry.status === "BOOKING_CONFIRMED")) {
                service.statusHistory.push(createTrackingEntry(
                    "BOOKING_CONFIRMED",
                    "Booking confirmed; live service tracking has started.",
                    req.user.id
                ));
            }
            trackingChanged = true;
        }

        if (status === "Cancelled" && service.serviceStatus !== "CANCELLED") {
            if (service.serviceStatus === "COMPLETED") {
                return res.status(409).json({ message: "A completed service cannot be cancelled." });
            }
            if (effectiveTrackingStatus === "CANCELLED") {
                materializeTrackingSnapshot(service);
            } else {
                materializeTrackingSnapshot(service);
                service.serviceStatus = "CANCELLED";
                service.estimatedCompletionAt = null;
                service.statusHistory.push(createTrackingEntry("CANCELLED", "Booking cancelled by an administrator.", req.user.id));
                trackingChanged = true;
            }
        }

        if (status === "Completed" && service.serviceStatus && service.serviceStatus !== "COMPLETED") {
            if (service.serviceStatus !== "READY_FOR_PICKUP") {
                return res.status(409).json({ message: "Complete the live tracking stages through Ready for Pickup first." });
            }
            service.statusHistory.push(createTrackingEntry("COMPLETED", "Service completed by an administrator.", req.user.id));
            service.serviceStatus = "COMPLETED";
            service.estimatedCompletionAt = null;
            trackingChanged = true;
        } else if (status === "Completed" && !service.serviceStatus && service.status === "Completed") {
            // Add a truthful terminal record for completed bookings that predate live tracking.
            service.serviceStatus = "COMPLETED";
            service.statusHistory = [createTrackingEntry(
                "COMPLETED",
                "Service was completed before live tracking was enabled; earlier stage timestamps are unavailable.",
                null,
                service.updatedAt || service.createdAt || new Date()
            )];
            trackingChanged = true;
        }

        if (status !== undefined) service.status = status;
        if (cost !== undefined) service.cost = cost;
        await service.save();

        const updatedService = await historyForQuery(Service.findById(service._id));
        if (trackingChanged) emitTrackingUpdate(req, updatedService);
        return res.status(200).json({ message: "Service updated successfully.", service: serializeService(updatedService) });
    } catch (error) {
        if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: error.message });
        return res.status(500).json({ message: "Could not update service." });
    }
};

module.exports = {
    createService,
    getServices,
    getServiceById,
    getVehicleServiceHistory,
    getServiceTracking,
    updateServiceTracking,
    updateServiceStatus,
    TRACKING_STAGES
};
