const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const { io: createClient } = require("socket.io-client");
const { registerServiceTrackingSocket, serviceTrackingRoom } = require("../sockets/serviceTrackingSocket");

const secret = "service-tracking-check-secret";
process.env.JWT_SECRET = secret;

const customerId = new mongoose.Types.ObjectId().toString();
const otherCustomerId = new mongoose.Types.ObjectId().toString();
const adminId = new mongoose.Types.ObjectId().toString();
const bookingId = new mongoose.Types.ObjectId().toString();
const otherBookingId = new mongoose.Types.ObjectId().toString();
const users = new Map([
    [customerId, { _id: customerId, id: customerId, role: "customer", name: "Customer", email: "customer@example.test" }],
    [otherCustomerId, { _id: otherCustomerId, id: otherCustomerId, role: "customer", name: "Other", email: "other@example.test" }],
    [adminId, { _id: adminId, id: adminId, role: "admin", name: "Admin", email: "admin@example.test" }]
]);

const userModel = {
    findById(id) {
        return { select: async () => users.get(id) || null };
    }
};
const serviceModel = {
    async exists(filter) {
        if (filter._id === bookingId && (!filter.customer || filter.customer === customerId)) return { _id: bookingId };
        if (filter._id === otherBookingId && (!filter.customer || filter.customer === otherCustomerId)) return { _id: otherBookingId };
        return null;
    }
};

function tokenFor(id, role) {
    return jwt.sign({ id, role }, secret, { expiresIn: "1m" });
}

function connect(socket) {
    return new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
        socket.connect();
    });
}

function emitWithAck(socket, event, payload) {
    return new Promise((resolve, reject) => {
        socket.timeout(3000).emit(event, payload, (error, response) => {
            if (error) reject(error);
            else resolve(response);
        });
    });
}

async function main() {
    const httpServer = http.createServer();
    const ioServer = new Server(httpServer);
    registerServiceTrackingSocket(ioServer, { userModel, serviceModel });
    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const address = httpServer.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    let customerSocket;
    let adminSocket;

    try {
        customerSocket = createClient(baseUrl, {
            autoConnect: false,
            reconnection: false,
            auth: { token: tokenFor(customerId, "customer") }
        });
        await connect(customerSocket);
        assert.deepEqual(
            await emitWithAck(customerSocket, "subscribeBookingTracking", { bookingId }),
            { success: true }
        );
        assert.equal(serviceTrackingRoom(bookingId), `booking:${bookingId}`);
        assert.deepEqual(
            await emitWithAck(customerSocket, "subscribeBookingTracking", { bookingId: otherBookingId }),
            { success: false, status: 404, message: "Service booking not found." }
        );

        const receivedUpdate = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error("Authorized tracking room did not receive its update.")), 3000);
            customerSocket.once("serviceStatusUpdated", (payload) => {
                clearTimeout(timeout);
                resolve(payload);
            });
        });
        ioServer.to(serviceTrackingRoom(bookingId)).emit("serviceStatusUpdated", {
            bookingId,
            serviceStatus: "VEHICLE_RECEIVED",
            message: "Vehicle checked in"
        });
        assert.equal((await receivedUpdate).serviceStatus, "VEHICLE_RECEIVED");

        customerSocket.disconnect();
        await connect(customerSocket);
        assert.deepEqual(
            await emitWithAck(customerSocket, "subscribeBookingTracking", { bookingId }),
            { success: true },
            "A reconnecting customer can resubscribe after server authorization"
        );

        adminSocket = createClient(baseUrl, {
            autoConnect: false,
            reconnection: false,
            auth: { token: tokenFor(adminId, "admin") }
        });
        await connect(adminSocket);
        assert.deepEqual(
            await emitWithAck(adminSocket, "subscribeBookingTracking", { bookingId: otherBookingId }),
            { success: true },
            "An authenticated administrator can subscribe to an authorized booking"
        );

        console.log("Tracking socket checks passed: JWT authentication, owner-only rooms, admin access, event delivery, and reconnect resubscription.");
    } finally {
        customerSocket?.disconnect();
        adminSocket?.disconnect();
        await new Promise((resolve) => ioServer.close(resolve));
    }
}

main().catch((error) => {
    console.error("Tracking socket checks failed:", error.message);
    process.exitCode = 1;
});
