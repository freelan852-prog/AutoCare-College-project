const mongoose = require("mongoose");

const trackingStatuses = [
    "BOOKING_CONFIRMED",
    "VEHICLE_RECEIVED",
    "INSPECTION_COMPLETED",
    "REPAIR_IN_PROGRESS",
    "QUALITY_CHECK",
    "READY_FOR_PICKUP",
    "COMPLETED",
    "CANCELLED"
];

const statusHistorySchema = new mongoose.Schema({
    status: { type: String, enum: trackingStatuses, required: true },
    message: { type: String, trim: true, maxlength: 500, required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedAt: { type: Date, default: Date.now, required: true }
});

const serviceSchema = new mongoose.Schema({

    // Customer who booked the service
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    // Vehicle requiring service
    vehicle: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Vehicle",
        required: true
    },

    // Type of service
    serviceType: {
        type: String,
        required: true,
        enum: [
            "General Service",
            "Engine Repair",
            "Oil Change",
            "Brake Repair",
            "AC Repair",
            "Other"
        ]
    },

    // Problem description
    description: {
        type: String,
        trim: true
    },

    // Appointment date
    appointmentDate: {
        type: Date,
        required: true
    },

    // Service status
    status: {
        type: String,
        enum: [
            "Pending",
            "Confirmed",
            "In Progress",
            "Completed",
            "Cancelled"
        ],
        default: "Pending"
    },

    // Detailed repair progress is independent from the booking and Stripe payment states.
    serviceStatus: {
        type: String,
        enum: trackingStatuses,
        default: null
    },

    statusHistory: {
        type: [statusHistorySchema],
        default: []
    },

    estimatedCompletionAt: {
        type: Date,
        default: null
    },

    // Payment lifecycle. Stripe is the source of truth for paid status.
    paymentStatus: {
        type: String,
        enum: ["unpaid", "pending", "paid", "failed", "refunded"],
        default: "unpaid"
    },

    stripeSessionId: {
        type: String,
        default: null
    },

    // Service cost (stored in INR rupees)
    cost: {
        type: Number,
        default: 0,
        min: 0
    }

}, {
    timestamps: true
});

// Support customer booking lists and vehicle service-history queries.
serviceSchema.index({ customer: 1, createdAt: -1 });
serviceSchema.index({ vehicle: 1, appointmentDate: -1 });

module.exports = mongoose.model("Service", serviceSchema);
module.exports.trackingStatuses = trackingStatuses;
