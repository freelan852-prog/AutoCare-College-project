const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const { io: createClient } = require("socket.io-client");
const User = require("../models/User");
const Vehicle = require("../models/Vehicle");
const Service = require("../models/Service");
const serviceRoutes = require("../routes/serviceRoutes");
const { registerServiceTrackingSocket } = require("../sockets/serviceTrackingSocket");

const jwtSecret = crypto.randomBytes(32).toString("hex");
process.env.JWT_SECRET = jwtSecret;
const databaseName = `autocare_tracking_${process.pid}_${Date.now()}`;

function tokenFor(user) {
    return jwt.sign({ id: user._id.toString(), role: user.role }, jwtSecret, { expiresIn: "10m" });
}

async function apiRequest(baseUrl, method, path, token, body) {
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body ? { "Content-Type": "application/json" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
    const payload = await response.json();
    return { status: response.status, payload };
}

function connect(socket) {
    return new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
        socket.connect();
    });
}

function socketAck(socket, event, payload) {
    return new Promise((resolve, reject) => {
        socket.timeout(4000).emit(event, payload, (error, response) => {
            if (error) reject(error);
            else resolve(response);
        });
    });
}

function waitForStatus(socket, status) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            socket.off("serviceStatusUpdated", listener);
            reject(new Error(`Timed out waiting for ${status} socket event.`));
        }, 5000);
        const listener = (payload) => {
            if (payload.serviceStatus !== status) return;
            clearTimeout(timeout);
            socket.off("serviceStatusUpdated", listener);
            resolve(payload);
        };
        socket.on("serviceStatusUpdated", listener);
    });
}

async function updateTracking(baseUrl, adminToken, serviceId, status, message) {
    return apiRequest(baseUrl, "PATCH", `/api/services/${serviceId}/tracking`, adminToken, {
        serviceStatus: status,
        message,
        estimatedCompletionAt: new Date(Date.now() + 86_400_000).toISOString()
    });
}

async function main() {
    let customerSocket;
    let otherCustomerSocket;
    let httpServer;
    let ioServer;
    let connectedToDb = false;

    try {
        await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`);
        connectedToDb = true;
        await Promise.all([User.init(), Vehicle.init(), Service.init()]);

        const [customer, otherCustomer, admin] = await User.create([
            { name: "Tracking Customer", email: `customer-${databaseName}@example.test`, password: "test-password", role: "customer" },
            { name: "Other Customer", email: `other-${databaseName}@example.test`, password: "test-password", role: "customer" },
            { name: "Tracking Admin", email: `admin-${databaseName}@example.test`, password: "test-password", role: "admin" }
        ]);
        const [vehicle, otherVehicle] = await Vehicle.create([
            { owner: customer._id, brand: "Hyundai", model: "i20", registrationNumber: `TRK${Date.now()}A`, manufacturingYear: 2022, fuelType: "Petrol" },
            { owner: otherCustomer._id, brand: "Tata", model: "Nexon", registrationNumber: `TRK${Date.now()}B`, manufacturingYear: 2023, fuelType: "Electric" }
        ]);

        const app = express();
        app.use(express.json());
        app.use("/api/services", serviceRoutes);
        httpServer = http.createServer(app);
        ioServer = new Server(httpServer);
        app.set("io", ioServer);
        registerServiceTrackingSocket(ioServer);
        await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
        const baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
        const customerToken = tokenFor(customer);
        const otherCustomerToken = tokenFor(otherCustomer);
        const adminToken = tokenFor(admin);

        const created = await apiRequest(baseUrl, "POST", "/api/services", customerToken, {
            vehicle: vehicle._id.toString(),
            serviceType: "General Service",
            description: "Live tracking integration check",
            appointmentDate: new Date(Date.now() + 86_400_000).toISOString()
        });
        assert.equal(created.status, 201, "customer can create a service booking");
        const serviceId = created.payload.service._id;
        assert.equal(created.payload.service.status, "Pending");
        assert.equal(created.payload.service.serviceStatus, null, "new booking is not marked confirmed");
        assert.equal(created.payload.service.paymentStatus, "unpaid");

        const confirmed = await apiRequest(baseUrl, "PATCH", `/api/services/${serviceId}/status`, adminToken, {
            status: "Confirmed", cost: 500
        });
        assert.equal(confirmed.status, 200);
        assert.equal(confirmed.payload.service.serviceStatus, "BOOKING_CONFIRMED");
        assert.equal(confirmed.payload.service.statusHistory.length, 1);

        const initialTracking = await apiRequest(baseUrl, "GET", `/api/services/${serviceId}/tracking`, customerToken);
        assert.equal(initialTracking.status, 200, "booking owner can retrieve tracking");
        assert.equal(initialTracking.payload.tracking.serviceStatus, "BOOKING_CONFIRMED");
        assert.equal(initialTracking.payload.tracking.vehicle.registrationNumber, vehicle.registrationNumber);

        customerSocket = createClient(baseUrl, {
            autoConnect: false,
            reconnection: false,
            auth: { token: customerToken }
        });
        await connect(customerSocket);
        assert.deepEqual(
            await socketAck(customerSocket, "subscribeBookingTracking", { bookingId: serviceId }),
            { success: true }
        );

        otherCustomerSocket = createClient(baseUrl, {
            autoConnect: false,
            reconnection: false,
            auth: { token: otherCustomerToken }
        });
        await connect(otherCustomerSocket);
        const unauthorizedRest = await apiRequest(baseUrl, "GET", `/api/services/${serviceId}/tracking`, otherCustomerToken);
        assert.equal(unauthorizedRest.status, 404, "another customer cannot retrieve this booking");
        assert.equal((await socketAck(otherCustomerSocket, "subscribeBookingTracking", { bookingId: serviceId })).status, 404);

        const invalidId = await apiRequest(baseUrl, "GET", "/api/services/not-an-object-id/tracking", customerToken);
        assert.equal(invalidId.status, 400);
        const invalidStatus = await updateTracking(baseUrl, adminToken, serviceId, "NOT_A_STATUS", "Invalid test");
        assert.equal(invalidStatus.status, 400);
        const skippedStage = await updateTracking(baseUrl, adminToken, serviceId, "REPAIR_IN_PROGRESS", "This skips stages");
        assert.equal(skippedStage.status, 409, "tracking stages cannot be skipped");

        const vehicleReceivedEvent = waitForStatus(customerSocket, "VEHICLE_RECEIVED");
        const vehicleReceived = await updateTracking(baseUrl, adminToken, serviceId, "VEHICLE_RECEIVED", "Vehicle received by the service team.");
        assert.equal(vehicleReceived.status, 200);
        const pushedVehicleReceived = await vehicleReceivedEvent;
        assert.equal(pushedVehicleReceived.message, "Vehicle received by the service team.");
        assert.ok(pushedVehicleReceived.updatedAt);

        customerSocket.disconnect();
        await connect(customerSocket);
        assert.deepEqual(
            await socketAck(customerSocket, "subscribeBookingTracking", { bookingId: serviceId }),
            { success: true },
            "customer can rejoin the authorized room after reconnecting"
        );

        const nextUpdates = [
            ["INSPECTION_COMPLETED", "Inspection completed."],
            ["REPAIR_IN_PROGRESS", "Repair work has started."],
            ["QUALITY_CHECK", "Quality checks are underway."],
            ["READY_FOR_PICKUP", "Vehicle is ready for pickup."],
            ["COMPLETED", "Service completed." ]
        ];
        for (const [status, message] of nextUpdates) {
            const event = waitForStatus(customerSocket, status);
            const response = await updateTracking(baseUrl, adminToken, serviceId, status, message);
            assert.equal(response.status, 200, `${status} update succeeds in sequence`);
            await event;
        }

        const finalTracking = await apiRequest(baseUrl, "GET", `/api/services/${serviceId}/tracking`, customerToken);
        assert.equal(finalTracking.status, 200);
        assert.deepEqual(
            finalTracking.payload.tracking.statusHistory.map((entry) => entry.status),
            ["BOOKING_CONFIRMED", "VEHICLE_RECEIVED", "INSPECTION_COMPLETED", "REPAIR_IN_PROGRESS", "QUALITY_CHECK", "READY_FOR_PICKUP", "COMPLETED"]
        );
        assert.equal(finalTracking.payload.tracking.estimatedCompletionAt, null, "completion clears the ETA");
        assert.equal(finalTracking.payload.tracking.bookingStatus, "Completed");
        const paidStatus = await Service.findById(serviceId).select("paymentStatus");
        assert.equal(paidStatus.paymentStatus, "unpaid", "service progress does not change Stripe payment status");
        const reopen = await updateTracking(baseUrl, adminToken, serviceId, "REPAIR_IN_PROGRESS", "Attempt to reopen");
        assert.equal(reopen.status, 409);

        const adminList = await apiRequest(baseUrl, "GET", "/api/services", adminToken);
        const adminRecord = adminList.payload.services.find((item) => item._id === serviceId);
        assert.equal(adminRecord.serviceStatus, "COMPLETED");
        assert.equal(adminRecord.statusHistory.length, 7, "admin booking list includes full tracking history");

        const secondBooking = await apiRequest(baseUrl, "POST", "/api/services", customerToken, {
            vehicle: vehicle._id.toString(),
            serviceType: "Oil Change",
            appointmentDate: new Date(Date.now() + 172_800_000).toISOString()
        });
        assert.equal(secondBooking.status, 201);
        const secondId = secondBooking.payload.service._id;
        assert.equal((await apiRequest(baseUrl, "PATCH", `/api/services/${secondId}/status`, adminToken, { status: "Confirmed" })).status, 200);
        const cancelled = await updateTracking(baseUrl, adminToken, secondId, "CANCELLED", "Customer cancelled before vehicle drop-off.");
        assert.equal(cancelled.status, 200, "cancellation is available before the first service stage");
        assert.equal(cancelled.payload.service.serviceStatus, "CANCELLED");
        assert.deepEqual(cancelled.payload.service.statusHistory.map((entry) => entry.status), ["BOOKING_CONFIRMED", "CANCELLED"]);

        console.log("Live service tracking workflow passed using a temporary local MongoDB database: booking, confirmation, ordered stages, real-time delivery, reconnect, owner authorization, legacy admin reads, cancellation, terminal protection, and payment separation.");
    } finally {
        customerSocket?.disconnect();
        otherCustomerSocket?.disconnect();
        if (ioServer) await new Promise((resolve) => ioServer.close(resolve));
        if (connectedToDb) {
            await mongoose.connection.dropDatabase();
            await mongoose.disconnect();
        }
    }
}

main().catch((error) => {
    console.error("Live service tracking workflow failed:", error.message);
    process.exitCode = 1;
});
