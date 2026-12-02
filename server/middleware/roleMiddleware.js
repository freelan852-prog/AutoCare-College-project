// Restricts access to users with one of the supplied roles.
const authorizeRoles = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({
            message: "Access denied. You do not have permission."
        });
    }

    next();
};

module.exports = { authorizeRoles };
