const mongoose = require("mongoose");

const vehicleSchema = new mongoose.Schema({

    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    brand: {
        type: String,
        required: true,
        trim: true
    },

    model: {
        type: String,
        required: true,
        trim: true
    },

    registrationNumber: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true
    },

    manufacturingYear: {
        type: Number,
        required: true,
        min: 1950,
        max: new Date().getFullYear() + 1
    },

    fuelType: {
        type: String,
        enum: ["Petrol", "Diesel", "Electric", "Hybrid", "CNG"],
        required: true
    },

    color: {
        type: String,
        trim: true
    }

}, { timestamps: true });

module.exports = mongoose.model("Vehicle", vehicleSchema);