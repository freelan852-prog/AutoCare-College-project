const assert = require("node:assert/strict");
const {
    SEQUENTIAL_STATUSES
} = require("../services/serviceTracking");
const {
    advanceDemoTrackingService,
    isDemoTrackingEnabled
} = require("../services/demoServiceTracking");

const intervalMs = 10_000;
const bookingId = "demo-booking";
const service = {
    _id: bookingId,
    paymentStatus: "paid",
    status: "Confirmed",
    serviceStatus: "BOOKING_CONFIRMED",
    estimatedCompletionAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-11-29T00:00:00.000Z"),
    statusHistory: [{
        status: "BOOKING_CONFIRMED",
        message: "Payment confirmed.",
        updatedBy: null,
        updatedAt: new Date("2026-11-29T00:00:00.000Z")
    }]
};
const updates = [];
const events = [];
const serviceModel = {
    async findOneAndUpdate(filter, update, options) {
        assert.equal(filter.paymentStatus, "paid");
        assert.equal(filter.serviceStatus, service.serviceStatus);
        assert.deepEqual(filter.status, { $nin: ["Completed", "Cancelled"] });
        assert.deepEqual(options, { new: true });

        service.serviceStatus = update.$set.serviceStatus;
        service.status = update.$set.status;
        if (Object.hasOwn(update.$set, "estimatedCompletionAt")) {
            service.estimatedCompletionAt = update.$set.estimatedCompletionAt;
        }
        service.statusHistory.push(update.$push.statusHistory);
        service.updatedAt = update.$push.statusHistory.updatedAt;
        updates.push(update);
        return service;
    }
};
const io = {
    to(room) {
        assert.equal(room, `booking:${bookingId}`);
        return {
            emit(event, payload) {
                assert.equal(event, "serviceStatusUpdated");
                events.push(payload);
            }
        };
    }
};

async function main() {
    const firstStageAt = service.statusHistory[0].updatedAt;
    assert.equal(await advanceDemoTrackingService(serviceModel, service, {
        io,
        now: new Date(firstStageAt.getTime() + intervalMs - 1),
        intervalMs
    }), false, "a stage must wait for the configured buffer");
    assert.equal(updates.length, 0);

    for (const expectedStatus of SEQUENTIAL_STATUSES.slice(1)) {
        const now = new Date(service.statusHistory[service.statusHistory.length - 1].updatedAt.getTime() + intervalMs);
        assert.equal(await advanceDemoTrackingService(serviceModel, service, { io, now, intervalMs }), true);
        assert.equal(service.serviceStatus, expectedStatus);
        assert.equal(service.statusHistory[service.statusHistory.length - 1].updatedBy, null);
        assert.match(service.statusHistory[service.statusHistory.length - 1].message, /^Automatic demo update:/);
    }

    assert.equal(updates.length, SEQUENTIAL_STATUSES.length - 1);
    assert.equal(events.length, updates.length);
    assert.equal(events[0].serviceStatus, "VEHICLE_RECEIVED");
    assert.equal(events[0].updatedBy, null);
    assert.equal(service.status, "Completed");
    assert.equal(service.estimatedCompletionAt, null);
    assert.equal(await advanceDemoTrackingService(serviceModel, service, {
        io,
        now: new Date(Date.now() + intervalMs),
        intervalMs
    }), false, "completed demo tracking must remain terminal");

    const originalNodeEnv = process.env.NODE_ENV;
    const originalDemoSetting = process.env.SERVICE_TRACKING_DEMO;
    process.env.NODE_ENV = "development";
    delete process.env.SERVICE_TRACKING_DEMO;
    assert.equal(isDemoTrackingEnabled(), false, "demo tracking must be opt-in");
    process.env.SERVICE_TRACKING_DEMO = "true";
    assert.equal(isDemoTrackingEnabled(), true, "demo can be explicitly enabled outside production");
    process.env.NODE_ENV = "production";
    assert.throws(isDemoTrackingEnabled, /cannot be enabled in production/);
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDemoSetting === undefined) delete process.env.SERVICE_TRACKING_DEMO;
    else process.env.SERVICE_TRACKING_DEMO = originalDemoSetting;

    console.log("Automatic demo tracking checks passed: buffered ordered stages, anonymous history, socket updates, terminal completion, and production defaults.");
}

main().catch((error) => {
    console.error("Automatic demo tracking checks failed:", error.message);
    process.exitCode = 1;
});
