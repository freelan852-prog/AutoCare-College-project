const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Authentication token is required."
        });
    }

    const token = authHeader.slice(7).trim();

    let decoded;

    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token."
        });
    }

    try {
        const user = await User.findById(decoded.id)
            .select("_id name email role");

        if (!user) {
            return res.status(401).json({
                message: "User account not found."
            });
        }

        req.user = {
            _id: user._id.toString(),
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: user.role
        };

        return next();

    } catch (error) {
        return res.status(500).json({
            message: "Authentication verification failed."
        });
    }
};

module.exports = { protect };
