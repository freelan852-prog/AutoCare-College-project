const TRACKING_STAGES = Object.freeze([
    { status: "BOOKING_CONFIRMED", title: "Booking Confirmed", description: "Your service booking has been confirmed." },
    { status: "VEHICLE_RECEIVED", title: "Vehicle Received", description: "Your vehicle has been checked in at the service center." },
    { status: "INSPECTION_COMPLETED", title: "Inspection Completed", description: "The inspection is complete and the required work has been assessed." },
    { status: "REPAIR_IN_PROGRESS", title: "Repair In Progress", description: "Work on your vehicle is underway." },
    { status: "QUALITY_CHECK", title: "Quality Check", description: "The completed work is being checked." },
    { status: "READY_FOR_PICKUP", title: "Ready for Pickup", description: "Your vehicle is ready for collection." },
    { status: "COMPLETED", title: "Service Completed", description: "Your service has been completed." },
    { status: "CANCELLED", title: "Service Cancelled", description: "This service booking has been cancelled." }
]);

const SEQUENTIAL_STATUSES = TRACKING_STAGES.slice(0, 7).map((stage) => stage.status);
const TERMINAL_STATUSES = new Set(["COMPLETED", "CANCELLED"]);
const LEGACY_TRACKING_STATUS = Object.freeze({
    Confirmed: "BOOKING_CONFIRMED",
    "In Progress": "REPAIR_IN_PROGRESS",
    Completed: "COMPLETED",
    Cancelled: "CANCELLED"
});

class TrackingError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "TrackingError";
        this.statusCode = statusCode;
    }
}

function getTrackingSnapshot(service) {
    const savedHistory = Array.isArray(service.statusHistory)
        ? service.statusHistory.map((entry) => typeof entry?.toObject === "function" ? entry.toObject() : entry)
        : [];
    const savedStatus = service.serviceStatus || null;

    if (savedStatus) {
        if (savedHistory.length) return { serviceStatus: savedStatus, statusHistory: savedHistory };
        return {
            serviceStatus: savedStatus,
            statusHistory: [{
                status: savedStatus,
                message: "Earlier tracking history is unavailable.",
                updatedBy: null,
                updatedAt: service.updatedAt || service.createdAt || null
            }]
        };
    }

    const legacyStatus = LEGACY_TRACKING_STATUS[service.status];
    if (!legacyStatus) return { serviceStatus: null, statusHistory: savedHistory };

    const messages = {
        BOOKING_CONFIRMED: "Booking was confirmed before live tracking was enabled.",
        REPAIR_IN_PROGRESS: "Service was already in progress before live tracking was enabled.",
        COMPLETED: "Service was completed before live tracking was enabled.",
        CANCELLED: "Booking was cancelled before live tracking was enabled."
    };

    return {
        serviceStatus: legacyStatus,
        statusHistory: [{
            status: legacyStatus,
            message: messages[legacyStatus],
            updatedBy: null,
            updatedAt: service.updatedAt || service.createdAt || null,
            legacyRecord: true
        }]
    };
}

function validateTrackingTransition(service, nextStatus) {
    if (!TRACKING_STAGES.some((stage) => stage.status === nextStatus)) {
        throw new TrackingError("Invalid service tracking status.");
    }

    const { serviceStatus: currentStatus } = getTrackingSnapshot(service);
    if (TERMINAL_STATUSES.has(currentStatus)) {
        throw new TrackingError("Completed or cancelled service tracking cannot be reopened.", 409);
    }

    if (nextStatus === "CANCELLED") return currentStatus;

    if (currentStatus === null) {
        if (nextStatus !== "BOOKING_CONFIRMED" || service.status !== "Confirmed") {
            throw new TrackingError("Confirm the booking before starting service tracking.", 409);
        }
        throw new TrackingError("Booking confirmation is already represented by the booking status.", 409);
    }

    const currentIndex = SEQUENTIAL_STATUSES.indexOf(currentStatus);
    if (currentIndex < 0 || SEQUENTIAL_STATUSES[currentIndex + 1] !== nextStatus) {
        throw new TrackingError("Service stages must follow the defined order. Choose the next stage.", 409);
    }

    return currentStatus;
}

function nextTrackingStatuses(service) {
    const { serviceStatus } = getTrackingSnapshot(service);
    if (TERMINAL_STATUSES.has(serviceStatus)) return [];
    if (!serviceStatus) return service.status === "Confirmed" ? ["BOOKING_CONFIRMED", "CANCELLED"] : ["CANCELLED"];
    const index = SEQUENTIAL_STATUSES.indexOf(serviceStatus);
    const next = index >= 0 ? SEQUENTIAL_STATUSES[index + 1] : null;
    return [...(next ? [next] : []), "CANCELLED"];
}

function legacyStatusForTracking(status) {
    if (status === "BOOKING_CONFIRMED") return "Confirmed";
    if (status === "COMPLETED") return "Completed";
    if (status === "CANCELLED") return "Cancelled";
    return "In Progress";
}

function getBookingAccessFilter(user, bookingId) {
    return user.role === "admin"
        ? { _id: bookingId }
        : { _id: bookingId, customer: user.id };
}

module.exports = {
    TRACKING_STAGES,
    SEQUENTIAL_STATUSES,
    TERMINAL_STATUSES,
    TrackingError,
    getTrackingSnapshot,
    validateTrackingTransition,
    nextTrackingStatuses,
    legacyStatusForTracking,
    getBookingAccessFilter
};
