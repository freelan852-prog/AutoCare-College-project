const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Service = require("../models/Service");
const {
    TRACKING_STAGES,
    getTrackingSnapshot,
    validateTrackingTransition,
    nextTrackingStatuses,
    getBookingAccessFilter
} = require("../services/serviceTracking");

const bookingId = new mongoose.Types.ObjectId().toString();
const customerId = new mongoose.Types.ObjectId().toString();

const pending = { status: "Pending", serviceStatus: null, statusHistory: [] };
assert.equal(getTrackingSnapshot(pending).serviceStatus, null, "Pending bookings must not appear confirmed");
assert.deepEqual(nextTrackingStatuses(pending), ["CANCELLED"]);
assert.throws(() => validateTrackingTransition(pending, "BOOKING_CONFIRMED"), /Confirm the booking/);
assert.doesNotThrow(() => validateTrackingTransition(pending, "CANCELLED"));

const confirmed = {
    status: "Confirmed",
    serviceStatus: "BOOKING_CONFIRMED",
    statusHistory: [{ status: "BOOKING_CONFIRMED", message: "Confirmed", updatedAt: new Date() }]
};
assert.equal(nextTrackingStatuses(confirmed)[0], "VEHICLE_RECEIVED");
assert.doesNotThrow(() => validateTrackingTransition(confirmed, "VEHICLE_RECEIVED"));
assert.throws(() => validateTrackingTransition(confirmed, "REPAIR_IN_PROGRESS"), /defined order/);

const terminal = { status: "Completed", serviceStatus: "COMPLETED", statusHistory: [] };
assert.throws(() => validateTrackingTransition(terminal, "REPAIR_IN_PROGRESS"), /cannot be reopened/);
assert.equal(nextTrackingStatuses(terminal).length, 0);

const legacyInProgress = getTrackingSnapshot({ status: "In Progress", updatedAt: new Date("2025-01-02T00:00:00Z") });
assert.equal(legacyInProgress.serviceStatus, "REPAIR_IN_PROGRESS");
assert.equal(legacyInProgress.statusHistory.length, 1, "Legacy records should not invent earlier timestamps");
assert.equal(legacyInProgress.statusHistory[0].legacyRecord, true);

assert.deepEqual(getBookingAccessFilter({ role: "customer", id: customerId }, bookingId), { _id: bookingId, customer: customerId });
assert.deepEqual(getBookingAccessFilter({ role: "admin", id: new mongoose.Types.ObjectId().toString() }, bookingId), { _id: bookingId });
assert.equal(TRACKING_STAGES.length, 8);

const newService = new Service({
    customer: customerId,
    vehicle: new mongoose.Types.ObjectId(),
    serviceType: "General Service",
    appointmentDate: new Date(Date.now() + 60_000)
});
assert.equal(newService.status, "Pending");
assert.equal(newService.serviceStatus, null);
assert.equal(newService.paymentStatus, "unpaid");
assert.equal(Service.schema.path("serviceStatus").enumValues.length, 8);

console.log("Service tracking checks passed: pending/confirmed flow, stage order, terminal states, legacy history, authorization filters, and payment separation.");
