const express = require("express");
const cors = require("cors");
const http = require("node:http");
const { Server: SocketIOServer } = require("socket.io");
require("dotenv").config();
const connectDB = require("./config/db");
const userRoutes = require("./routes/userRoutes");
const vehicleRoutes = require("./routes/vehicleRoutes");
const serviceRoutes = require("./routes/serviceRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const { handleStripeWebhook } = require("./controllers/paymentController");
const { getAllowedOrigins, isAllowedOrigin } = require("./config/corsOrigins");
const { registerServiceTrackingSocket } = require("./sockets/serviceTrackingSocket");
const { startDemoServiceTracking } = require("./services/demoServiceTracking");

const app = express();
const allowedOrigins = getAllowedOrigins();
app.use(cors({
    origin(origin, callback) {
        callback(null, isAllowedOrigin(origin, allowedOrigins));
    },
    credentials: true
}));
// Stripe requires the untouched raw body for signature verification.
app.post(
    "/api/payments/webhook",
    express.raw({ type: "application/json" }),
    handleStripeWebhook
);

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", app: "AutoCare API" });
});
app.use("/api/users", userRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/payments", paymentRoutes);

const server = http.createServer(app);
const io = new SocketIOServer(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
        credentials: true
    },
    allowRequest(request, callback) {
        callback(null, isAllowedOrigin(request.headers.origin, allowedOrigins));
    }
});
app.set("io", io);
registerServiceTrackingSocket(io);

app.use((req, res) => {
    res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((error, _req, res, _next) => {
    console.error("Unhandled API error:", error.message);
    res.status(500).json({ message: "Internal server error." });
});

const startServer = async () => {
    if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
        console.error("MONGO_URI and JWT_SECRET must be set in server/.env");
        process.exit(1);
    }
    try {
        await connectDB();
        startDemoServiceTracking({ io });
        const PORT = process.env.PORT || 5000;
        server.listen(PORT, () => console.log(`AutoCare API running on http://localhost:${PORT}`));
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();
