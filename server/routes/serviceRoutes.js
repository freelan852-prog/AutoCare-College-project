const express = require("express");
const router = express.Router();
const {
    createService,
    getServices,
    getServiceById,
    getVehicleServiceHistory,
    getServiceTracking,
    updateServiceTracking,
    updateServiceStatus
} = require("../controllers/serviceController");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

router.use(protect);
router.use(authorizeRoles("customer", "admin"));

router.route("/").post(createService).get(getServices);
router.get("/vehicle/:vehicleId/history", getVehicleServiceHistory);
router.get("/:id/tracking", getServiceTracking);
router.patch("/:id/tracking", authorizeRoles("admin"), updateServiceTracking);
router.patch("/:id/status", authorizeRoles("admin"), updateServiceStatus);
router.get("/:id", getServiceById);

module.exports = router;
