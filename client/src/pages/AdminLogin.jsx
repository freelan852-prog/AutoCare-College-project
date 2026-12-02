import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./AdminLogin.css";

function AdminLogin() {

    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        email: "",
        password: ""
    });

    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setError("");

        try {

            setLoading(true);

            const response = await api.post(
                "/users/admin/login",
                {
                    email: formData.email.trim().toLowerCase(),
                    password: formData.password
                }
            );

            const { token, user } = response.data;

            if (!token || user?.role !== "admin") {
                throw new Error("Invalid administrator credentials.");
            }

            // Start the authenticated admin session
            sessionStorage.setItem("autocare_token", token);
            sessionStorage.setItem(
                "autocare_user",
                JSON.stringify(user)
            );

            navigate("/admin", { replace: true });

        } catch (error) {

            setError(
                error.response?.data?.message ||
                error.message ||
                "Unable to authenticate administrator."
            );

        } finally {

            setLoading(false);

        }
    };

    return (

        <div className="admin-login-page">

            <div className="admin-login-card">

                <div className="admin-login-logo">
                    A
                </div>

                <span className="admin-login-label">
                    AUTOCARE ADMINISTRATION
                </span>

                <h1>Admin Portal</h1>

                <p className="admin-login-description">
                    Sign in with your administrator credentials
                    to manage AutoCare operations.
                </p>

                <form onSubmit={handleSubmit}>

                    <div className="admin-login-group">

                        <label htmlFor="admin-email">Email Address</label>

                        <input
                            type="email"
                            id="admin-email"
                            name="email"
                            placeholder="admin@example.com"
                            value={formData.email}
                            onChange={handleChange}
                            autoComplete="username"
                            required
                        />

                    </div>

                    <div className="admin-login-group">

                        <label htmlFor="admin-password">Password</label>

                        <div className="admin-password-wrapper">

                            <input
                                type={showPassword ? "text" : "password"}
                                id="admin-password"
                                name="password"
                                placeholder="Enter admin password"
                                value={formData.password}
                                onChange={handleChange}
                                autoComplete="current-password"
                                required
                            />

                            <button
                                type="button"
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                aria-pressed={showPassword}
                                onClick={() =>
                                    setShowPassword(!showPassword)
                                }
                            >
                                {showPassword ? "Hide" : "Show"}
                            </button>

                        </div>

                    </div>

                    {error && (
                        <div className="admin-login-error" role="alert">
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="admin-login-submit"
                        disabled={loading}
                    >
                        {loading ? "Verifying..." : "Access Admin Panel"}
                    </button>

                </form>

                <Link
                    to="/dashboard"
                    className="admin-back-link"
                >
                    ← Back to Customer Dashboard
                </Link>

                <div className="admin-security-note">
                    Restricted access · Authorized administrators only
                </div>

            </div>

        </div>
    );
}

export default AdminLogin;