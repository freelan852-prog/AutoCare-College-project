const express = require("express");
const router = express.Router();

const {
    createCheckoutSession,
    confirmCheckoutSession,
    cancelCheckoutSession,
    getPaymentStatus
} = require("../controllers/paymentController");

const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

router.use(protect);
router.use(authorizeRoles("customer"));

router.post("/create-checkout-session", createCheckoutSession);
router.post("/confirm-checkout-session", confirmCheckoutSession);
router.post("/cancel-checkout-session", cancelCheckoutSession);
router.get("/status/:serviceId", getPaymentStatus);

module.exports = router;
