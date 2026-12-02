import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../services/api";
import "./Login.css";

function Login() {

    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        email: "",
        password: ""
    });

    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    // Handle input changes
    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    // Handle login
    const handleSubmit = async (e) => {
        e.preventDefault();

        setError("");

        if (!formData.email || !formData.password) {
            setError("Please enter your email and password.");
            return;
        }

        try {

            setLoading(true);

            const response = await api.post("/users/login", {
                email: formData.email.trim().toLowerCase(),
                password: formData.password
            });

            const { token, user } = response.data;

            if (!token || !user) {
                throw new Error("Invalid login response from server");
            }

            // Store authentication data for this browser session
            sessionStorage.setItem("autocare_token", token);
            sessionStorage.setItem("autocare_user", JSON.stringify(user));

            // Redirect after successful login
            if (user.role === "admin") {
                navigate("/admin", { replace: true });
            } else {
                navigate("/dashboard", { replace: true });
            }

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Unable to login. Please try again."
            );

        } finally {

            setLoading(false);

        }
    };

    return (

        <div className="login-container">

            {/* LEFT SECTION */}

            <div className="login-left">

                <div className="brand">
                    <div className="brand-icon">A</div>
                    <h2>AutoCare</h2>
                </div>

                <div className="login-hero">

                    <span className="hero-tag">
                        VEHICLE CARE MANAGEMENT
                    </span>

                    <h1>
                        Your Vehicle.<br />
                        Our Responsibility.
                    </h1>

                    <p>
                        Manage your vehicles, schedule maintenance
                        and track every repair with one simple platform.
                    </p>

                </div>

                <div className="login-footer">
                    © 2026 AutoCare. All rights reserved.
                </div>

            </div>


            {/* RIGHT SECTION */}

            <div className="login-right">

                <div className="login-card">

                    <div className="mobile-brand">
                        AutoCare
                    </div>

                    <span className="welcome-text">
                        WELCOME BACK
                    </span>

                    <h2>Sign in to AutoCare</h2>

                    <p className="login-description">
                        Enter your account details to continue.
                    </p>


                    <form onSubmit={handleSubmit}>

                        {/* EMAIL */}

                        <div className="form-group">

                            <label htmlFor="email">
                                Email Address
                            </label>

                            <input
                                type="email"
                                id="email"
                                name="email"
                                placeholder="you@example.com"
                                value={formData.email}
                                onChange={handleChange}
                                autoComplete="email"
                                required
                            />

                        </div>


                        {/* PASSWORD */}

                        <div className="form-group">

                            <label htmlFor="password">
                                Password
                            </label>

                            <div className="password-wrapper">

                                <input
                                    type={showPassword ? "text" : "password"}
                                    id="password"
                                    name="password"
                                    placeholder="Enter your password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    autoComplete="current-password"
                                    required
                                />

                                <button
                                    type="button"
                                    className="password-toggle"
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


                        {/* ERROR MESSAGE */}

                        {error && (
                            <div className="login-error" role="alert">
                                {error}
                            </div>
                        )}


                        {/* LOGIN BUTTON */}

                        <button
                            type="submit"
                            className="login-button"
                            disabled={loading}
                        >
                            {loading ? "Signing in..." : "Sign In"}
                        </button>

                    </form>


                    <div className="register-link">
                        Don't have an account?
                        {" "}
                        <Link to="/register">
                            Create Account
                        </Link>
                    </div>

                    <div className="secure-note">
                        Secure access powered by AutoCare
                    </div>

                </div>

            </div>

        </div>

    );
}

export default Login;
