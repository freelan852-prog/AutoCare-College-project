const express = require("express");
const router = express.Router();
const { addVehicle, getVehicles, getVehicleById, updateVehicle, deleteVehicle } = require("../controllers/vehicleController");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

router.use(protect);
router.use(authorizeRoles("customer", "admin"));

router.route("/").post(addVehicle).get(getVehicles);
router.route("/:id").get(getVehicleById).put(updateVehicle);
router.delete("/:id", authorizeRoles("admin"), deleteVehicle);

module.exports = router;
