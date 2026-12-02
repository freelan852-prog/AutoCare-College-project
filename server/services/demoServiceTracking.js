const Service = require("../models/Service");
const {
    TRACKING_STAGES,
    SEQUENTIAL_STATUSES,
    legacyStatusForTracking
} = require("./serviceTracking");

const TERMINAL_BOOKING_STATUSES = ["Completed", "Cancelled"];
const MAX_BATCH_SIZE = 100;

function isDemoTrackingEnabled() {
    if (process.env.SERVICE_TRACKING_DEMO !== "true") return false;
    if (process.env.NODE_ENV === "production") {
        throw new Error("Automatic demo tracking cannot be enabled in production.");
    }
    return true;
}

function getDemoIntervalMs() {
    const configuredInterval = process.env.SERVICE_TRACKING_DEMO_INTERVAL_MS;
    const intervalMs = configuredInterval === undefined ? 10_000 : Number(configuredInterval);
    if (!Number.isSafeInteger(intervalMs) || intervalMs < 250 || intervalMs > 2_147_483_647) {
        throw new Error("SERVICE_TRACKING_DEMO_INTERVAL_MS must be an integer between 250 and 2147483647.");
    }
    return intervalMs;
}

function getLatestStatusDate(service) {
    const history = service.statusHistory || [];
    return history[history.length - 1]?.updatedAt || service.updatedAt;
}

async function advanceDemoTrackingService(serviceModel, service, { io, now, intervalMs }) {
    const currentIndex = SEQUENTIAL_STATUSES.indexOf(service.serviceStatus);
    const nextStatus = currentIndex >= 0 ? SEQUENTIAL_STATUSES[currentIndex + 1] : null;
    if (!nextStatus) return false;

    const latestStatusDate = getLatestStatusDate(service);
    const cutoff = new Date(now.getTime() - intervalMs);
    if (!latestStatusDate || new Date(latestStatusDate) > cutoff) return false;

    const latestStatusExpression = {
        $ifNull: [{ $arrayElemAt: ["$statusHistory.updatedAt", -1] }, "$updatedAt"]
    };
    const stage = TRACKING_STAGES.find((item) => item.status === nextStatus);
    const updated = await serviceModel.findOneAndUpdate(
        {
            _id: service._id,
            paymentStatus: "paid",
            serviceStatus: service.serviceStatus,
            status: { $nin: TERMINAL_BOOKING_STATUSES },
            $expr: {
                $and: [
                    { $lte: [latestStatusExpression, cutoff] },
                    { $eq: [latestStatusExpression, latestStatusDate] }
                ]
            }
        },
        {
            $set: {
                serviceStatus: nextStatus,
                status: legacyStatusForTracking(nextStatus),
                ...(nextStatus === "COMPLETED" ? { estimatedCompletionAt: null } : {})
            },
            $push: {
                statusHistory: {
                    status: nextStatus,
                    message: `Automatic demo update: ${stage.description}`,
                    updatedBy: null,
                    updatedAt: now
                }
            }
        },
        { new: true }
    );

    if (!updated) return false;
    const latest = updated.statusHistory[updated.statusHistory.length - 1];
    io.to(`booking:${updated._id}`).emit("serviceStatusUpdated", {
        bookingId: updated._id.toString(),
        serviceStatus: updated.serviceStatus,
        message: latest.message,
        updatedAt: latest.updatedAt,
        updatedBy: null,
        estimatedCompletionAt: updated.estimatedCompletionAt || null,
        statusHistory: updated.statusHistory
    });
    return true;
}

async function advanceDueDemoServices({ serviceModel = Service, io, now = new Date(), intervalMs }) {
    const cutoff = new Date(now.getTime() - intervalMs);
    const latestStatusExpression = {
        $ifNull: [{ $arrayElemAt: ["$statusHistory.updatedAt", -1] }, "$updatedAt"]
    };
    const dueServices = await serviceModel.find({
        paymentStatus: "paid",
        serviceStatus: { $in: SEQUENTIAL_STATUSES.slice(0, -1) },
        status: { $nin: TERMINAL_BOOKING_STATUSES },
        $expr: { $lte: [latestStatusExpression, cutoff] }
    }).sort({ updatedAt: 1 }).limit(MAX_BATCH_SIZE);

    let advanced = 0;
    for (const service of dueServices) {
        if (await advanceDemoTrackingService(serviceModel, service, { io, now, intervalMs })) {
            advanced += 1;
        }
    }
    return advanced;
}

function startDemoServiceTracking({ io }) {
    if (!isDemoTrackingEnabled()) {
        console.log("Automatic demo service tracking is disabled.");
        return () => {};
    }

    const intervalMs = getDemoIntervalMs();
    const run = () => {
        advanceDueDemoServices({ io, now: new Date(), intervalMs }).catch((error) => {
            console.error("Automatic demo service tracking failed:", error.message);
        });
    };

    run();
    const timer = setInterval(run, intervalMs);
    timer.unref();
    console.log(`Automatic demo service tracking enabled (${intervalMs} ms between stages).`);
    return () => clearInterval(timer);
}

module.exports = {
    isDemoTrackingEnabled,
    advanceDemoTrackingService,
    advanceDueDemoServices,
    startDemoServiceTracking
};
