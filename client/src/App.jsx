import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import AdminRoute from "./routes/AdminRoute.jsx";

// Route-level code splitting keeps the initial login bundle small. Screens such as
// admin tools, live tracking and Stripe results are downloaded only when needed.
const Login = lazy(() => import("./pages/Login.jsx"));
const Register = lazy(() => import("./pages/Register.jsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const Vehicles = lazy(() => import("./pages/Vehicles.jsx"));
const ServiceBooking = lazy(() => import("./pages/ServiceBooking.jsx"));
const ServiceHistory = lazy(() => import("./pages/ServiceHistory.jsx"));
const ServiceTracking = lazy(() => import("./pages/ServiceTracking.jsx"));
const PaymentResult = lazy(() => import("./pages/PaymentResult.jsx"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard.jsx"));
const AdminLogin = lazy(() => import("./pages/AdminLogin.jsx"));

function PageLoader() {
    return (
        <div className="app-loading" role="status" aria-live="polite">
            <span className="app-loading-mark" aria-hidden="true">A</span>
            <span>Loading AutoCare…</span>
        </div>
    );
}

function App() {
    return (
        <Suspense fallback={<PageLoader />}>
            <Routes>
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/admin/login" element={<AdminLogin />} />

                <Route element={<ProtectedRoute />}>
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/vehicles" element={<Vehicles />} />
                    <Route path="/book-service" element={<ServiceBooking />} />
                    <Route path="/service-history" element={<ServiceHistory />} />
                    <Route path="/services/:serviceId/tracking" element={<ServiceTracking />} />
                    <Route path="/payment/success" element={<PaymentResult />} />
                    <Route path="/payment/cancel" element={<PaymentResult cancelled />} />
                </Route>

                <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </Suspense>
    );
}

export default App;
