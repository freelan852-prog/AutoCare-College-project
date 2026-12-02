const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Service = require("../models/Service");
const { getBookingAccessFilter } = require("../services/serviceTracking");

function serviceTrackingRoom(bookingId) {
    return `booking:${bookingId}`;
}

function registerServiceTrackingSocket(io, { userModel = User, serviceModel = Service } = {}) {
    io.use(async (socket, next) => {
        const token = socket.handshake.auth?.token;
        if (typeof token !== "string" || !token.trim()) {
            return next(new Error("Authentication required."));
        }

        try {
            const decoded = jwt.verify(token.trim(), process.env.JWT_SECRET);
            if (!decoded.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
                return next(new Error("Invalid authentication token."));
            }
            const user = await userModel.findById(decoded.id).select("_id role name email");
            if (!user) return next(new Error("Authenticated user was not found."));
            socket.data.user = {
                id: user._id.toString(),
                role: user.role,
                name: user.name,
                email: user.email
            };
            return next();
        } catch (_error) {
            return next(new Error("Invalid or expired authentication token."));
        }
    });

    io.on("connection", (socket) => {
        const joinedBookings = new Set();

        socket.on("subscribeBookingTracking", async (payload = {}, acknowledge) => {
            const reply = typeof acknowledge === "function" ? acknowledge : () => {};
            const requestedId = payload?.bookingId;
            if (typeof requestedId !== "string" || !mongoose.Types.ObjectId.isValid(requestedId)) {
                return reply({ success: false, status: 400, message: "Invalid booking ID." });
            }
            const bookingId = new mongoose.Types.ObjectId(requestedId).toString();
            if (joinedBookings.has(bookingId)) return reply({ success: true });
            if (joinedBookings.size >= 50) {
                return reply({ success: false, status: 429, message: "Too many active tracking subscriptions." });
            }

            try {
                const filter = getBookingAccessFilter(socket.data.user, bookingId);
                const authorizedBooking = await serviceModel.exists(filter);
                if (!authorizedBooking) {
                    return reply({ success: false, status: 404, message: "Service booking not found." });
                }

                const room = serviceTrackingRoom(bookingId);
                await socket.join(room);
                joinedBookings.add(bookingId);
                return reply({ success: true });
            } catch (_error) {
                return reply({ success: false, status: 500, message: "Could not subscribe to service tracking." });
            }
        });

        socket.on("unsubscribeBookingTracking", async (payload = {}, acknowledge) => {
            const reply = typeof acknowledge === "function" ? acknowledge : () => {};
            const bookingId = payload?.bookingId;
            if (typeof bookingId !== "string" || !joinedBookings.has(bookingId)) {
                return reply({ success: true });
            }
            await socket.leave(serviceTrackingRoom(bookingId));
            joinedBookings.delete(bookingId);
            return reply({ success: true });
        });

        socket.on("disconnect", () => joinedBookings.clear());
    });
}

module.exports = { registerServiceTrackingSocket, serviceTrackingRoom };
