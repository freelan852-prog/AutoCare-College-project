function getAllowedOrigins() {
    const configured = [
        process.env.CLIENT_URL || "http://localhost:5173",
        process.env.CLIENT_URLS || ""
    ].join(",");
    return [...new Set(configured.split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean))];
}

function isAllowedOrigin(origin, allowedOrigins = getAllowedOrigins()) {
    return !origin || allowedOrigins.includes(origin);
}

module.exports = { getAllowedOrigins, isAllowedOrigin };
