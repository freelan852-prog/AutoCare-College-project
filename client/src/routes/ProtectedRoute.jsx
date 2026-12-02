import { Navigate } from "react-router-dom";
import CustomerLayout from "../layouts/CustomerLayout.jsx";

function readUser() {
    try {
        return JSON.parse(sessionStorage.getItem("autocare_user") || "null");
    } catch {
        return null;
    }
}

export default function ProtectedRoute() {
    const token = sessionStorage.getItem("autocare_token");
    const user = readUser();

    if (!token) return <Navigate to="/login" replace />;
    if (user?.role === "admin") return <Navigate to="/admin" replace />;

    return <CustomerLayout />;
}
