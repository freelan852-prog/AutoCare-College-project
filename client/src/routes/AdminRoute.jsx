import { Navigate } from "react-router-dom";

export default function AdminRoute({ children }) {
    const token = sessionStorage.getItem("autocare_token");
    let user = null;

    try {
        user = JSON.parse(sessionStorage.getItem("autocare_user") || "null");
    } catch {
        user = null;
    }

    if (!token || user?.role !== "admin") {
        return <Navigate to="/admin/login" replace />;
    }

    return children;
}
