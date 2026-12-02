const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
    {
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        service: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Service",
            required: true
        },

        amount: {
            type: Number,
            required: true,
            min: 1
        },

        currency: {
            type: String,
            default: "inr"
        },

        status: {
            type: String,
            enum: ["Pending", "Paid", "Failed", "Cancelled"],
            default: "Pending"
        },

        stripeSessionId: {
            type: String,
            unique: true,
            sparse: true
        },

        paymentIntentId: {
            type: String,
            default: null
        },

        paidAt: {
            type: Date,
            default: null
        },

        cancelledAt: {
            type: Date,
            default: null
        },

        stripeEventId: {
            type: String,
            unique: true,
            sparse: true
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("Payment", paymentSchema);