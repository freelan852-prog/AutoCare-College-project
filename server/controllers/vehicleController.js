const mongoose = require("mongoose");
const Vehicle = require("../models/Vehicle");
const Service = require("../models/Service");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const addVehicle = async (req, res) => {
    try {
        const { brand, model, registrationNumber, manufacturingYear, fuelType, color } = req.body;
        if (!brand?.trim() || !model?.trim() || !registrationNumber?.trim() || manufacturingYear === undefined || !fuelType) {
            return res.status(400).json({ message: "Brand, model, registration number, year and fuel type are required." });
        }

        const year = Number(manufacturingYear);
        const currentYear = new Date().getFullYear();
        if (!Number.isInteger(year) || year < 1950 || year > currentYear + 1) {
            return res.status(400).json({ message: "Please provide a valid manufacturing year." });
        }

        const normalizedRegistration = registrationNumber.trim().replace(/\s+/g, "").toUpperCase();
        const duplicate = await Vehicle.findOne({ registrationNumber: normalizedRegistration });
        if (duplicate) return res.status(409).json({ message: "This registration number is already registered." });

        const vehicle = await Vehicle.create({
            owner: req.user.id,
            brand: brand.trim(),
            model: model.trim(),
            registrationNumber: normalizedRegistration,
            manufacturingYear: year,
            fuelType,
            color: color?.trim() || undefined
        });

        return res.status(201).json({ message: "Vehicle added successfully.", vehicle });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "This registration number is already registered." });
        if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: error.message });
        return res.status(500).json({ message: "Could not add vehicle." });
    }
};

const getVehicles = async (req, res) => {
    try {
        const filter = req.user.role === "admin" ? {} : { owner: req.user.id };
        const vehicles = await Vehicle.find(filter).populate("owner", "name email").sort({ createdAt: -1 });
        return res.status(200).json({ success: true, count: vehicles.length, vehicles });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve vehicles." });
    }
};

const getVehicleById = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
        const filter = req.user.role === "admin"
            ? { _id: req.params.id }
            : { _id: req.params.id, owner: req.user.id };
        const vehicle = await Vehicle.findOne(filter).populate("owner", "name email");
        if (!vehicle) return res.status(404).json({ message: "Vehicle not found." });
        return res.status(200).json({ success: true, vehicle });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve vehicle." });
    }
};

const updateVehicle = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
        const filter = req.user.role === "admin"
            ? { _id: req.params.id }
            : { _id: req.params.id, owner: req.user.id };
        const vehicle = await Vehicle.findOne(filter);
        if (!vehicle) return res.status(404).json({ message: "Vehicle not found." });

        const allowedFields = ["brand", "model", "registrationNumber", "manufacturingYear", "fuelType", "color"];
        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                vehicle[field] = field === "registrationNumber"
                    ? String(req.body[field]).trim().replace(/\s+/g, "").toUpperCase()
                    : req.body[field];
            }
        }

        await vehicle.save();
        return res.status(200).json({ message: "Vehicle updated successfully.", vehicle });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "This registration number is already registered." });
        if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ message: error.message });
        return res.status(500).json({ message: "Could not update vehicle." });
    }
};

const deleteVehicle = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                message: "Invalid vehicle ID."
            });
        }

        const filter = req.user.role === "admin"
            ? { _id: req.params.id }
            : {
                _id: req.params.id,
                owner: req.user.id
            };

        const vehicle = await Vehicle.findOne(filter);

        if (!vehicle) {
            return res.status(404).json({
                message: "Vehicle not found."
            });
        }

        const hasHistory = await Service.exists({
            vehicle: vehicle._id
        });
        if (hasHistory) {
            return res.status(409).json({
                message: "Vehicle has service history and cannot be deleted."
            });
        }

        await vehicle.deleteOne();
        return res.status(200).json({
            message: "Vehicle deleted successfully."
        });

    } catch (error) {
        return res.status(500).json({
            message: "Could not delete vehicle."
        });
    }
};

module.exports = { addVehicle, getVehicles, getVehicleById, updateVehicle, deleteVehicle };
