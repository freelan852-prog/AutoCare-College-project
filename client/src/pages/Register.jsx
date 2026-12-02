import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "./Register.css";

function Register() {

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        password: "",
        confirmPassword: ""
    });

    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);

    // Handle input changes
    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    // Handle registration
    const handleSubmit = async (e) => {
        e.preventDefault();

        setError("");
        setSuccess("");

        const { name, email, password, confirmPassword } = formData;

        if (!name.trim() || !email.trim() || !password || !confirmPassword) {
            setError("Please fill in all fields.");
            return;
        }

        if (password.length < 8) {
            setError("Password must contain at least 8 characters.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        try {

            setLoading(true);

            const response = await api.post("/users/register", {
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password
            });

            setSuccess(response.data.message || "Account created successfully.");

            setFormData({
                name: "",
                email: "",
                password: "",
                confirmPassword: ""
            });

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Registration failed. Please try again."
            );

        } finally {

            setLoading(false);

        }
    };

    return (

        <div className="register-container">

            {/* LEFT SECTION */}

            <div className="register-left">

                <div className="register-brand">
                    <div className="register-brand-icon">A</div>
                    <h2>AutoCare</h2>
                </div>

                <div className="register-hero">

                    <span className="register-tag">
                        YOUR VEHICLE CARE PARTNER
                    </span>

                    <h1>
                        Better Care.<br />
                        Smarter Driving.
                    </h1>

                    <p>
                        Join AutoCare to manage your vehicles,
                        book maintenance and keep track of
                        every repair in one place.
                    </p>

                </div>

                <div className="register-footer">
                    © 2026 AutoCare. All rights reserved.
                </div>

            </div>


            {/* RIGHT SECTION */}

            <div className="register-right">

                <div className="register-card">

                    <div className="register-mobile-brand">
                        AutoCare
                    </div>

                    <span className="register-welcome">
                        GET STARTED
                    </span>

                    <h2>Create your account</h2>

                    <p className="register-description">
                        Enter your details to join AutoCare.
                    </p>


                    <form onSubmit={handleSubmit}>

                        {/* NAME */}

                        <div className="register-form-group">

                            <label htmlFor="name">Full Name</label>

                            <input
                                type="text"
                                id="name"
                                name="name"
                                maxLength={80}
                                placeholder="Enter your full name"
                                value={formData.name}
                                onChange={handleChange}
                                autoComplete="name"
                                required
                            />

                        </div>


                        {/* EMAIL */}

                        <div className="register-form-group">

                            <label htmlFor="email">Email Address</label>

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

                        <div className="register-form-group">

                            <label htmlFor="password">Password</label>

                            <div className="register-password-wrapper">

                                <input
                                    type={showPassword ? "text" : "password"}
                                    id="password"
                                    name="password"
                                    placeholder="Minimum 8 characters"
                                    value={formData.password}
                                    onChange={handleChange}
                                    autoComplete="new-password"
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


                        {/* CONFIRM PASSWORD */}

                        <div className="register-form-group">

                            <label htmlFor="confirmPassword">
                                Confirm Password
                            </label>

                            <input
                                type={showPassword ? "text" : "password"}
                                id="confirmPassword"
                                name="confirmPassword"
                                placeholder="Re-enter your password"
                                value={formData.confirmPassword}
                                onChange={handleChange}
                                autoComplete="new-password"
                                required
                            />

                        </div>


                        {/* ERROR */}

                        {error && (
                            <div className="register-error" role="alert">
                                {error}
                            </div>
                        )}


                        {/* SUCCESS */}

                        {success && (
                            <div className="register-success" role="status">
                                {success}
                            </div>
                        )}


                        {/* SUBMIT */}

                        <button
                            type="submit"
                            className="register-button"
                            disabled={loading}
                        >
                            {loading ? "Creating Account..." : "Create Account"}
                        </button>

                    </form>


                    <div className="register-login-link">
                        Already have an account?
                        {" "}
                        <Link to="/login">Sign In</Link>
                    </div>

                    <div className="register-secure-note">
                        Secure registration powered by AutoCare
                    </div>

                </div>

            </div>

        </div>

    );
}

export default Register;
