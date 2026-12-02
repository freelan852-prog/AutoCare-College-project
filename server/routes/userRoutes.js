const express = require("express");
const router = express.Router();
const {
    registerUser,
    getUsers,
    loginUser,
    adminLogin,
    getCurrentUser
} = require("../controllers/usercontroller");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/admin/login", adminLogin);
router.get("/me", protect, getCurrentUser);
router.get("/", protect, authorizeRoles("admin"), getUsers);

module.exports = router;
