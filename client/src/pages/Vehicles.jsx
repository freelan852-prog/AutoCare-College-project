import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import "./Vehicles.css";

const initialForm = {
    brand: "",
    model: "",
    registrationNumber: "",
    manufacturingYear: "",
    fuelType: "Petrol",
    color: ""
};

function Vehicles() {
    const navigate = useNavigate();

    const [vehicles, setVehicles] = useState([]);
    const [formData, setFormData] = useState(initialForm);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    // Fetch registered vehicles
    const fetchVehicles = async () => {
        try {
            const response = await api.get("/vehicles");

            const data = response.data;

            setVehicles(
                Array.isArray(data) ? data : data.vehicles || []
            );

        } catch (error) {
            if (error.response?.status === 401) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
            } else {
                setError("Unable to load vehicles.");
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchVehicles();
    }, []);

    // Handle form inputs
    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    // Add new vehicle
    const handleSubmit = async (e) => {
        e.preventDefault();

        setError("");
        setSuccess("");

        const year = Number(formData.manufacturingYear);

        if (
            !formData.brand.trim() ||
            !formData.model.trim() ||
            !formData.registrationNumber.trim() ||
            !formData.manufacturingYear ||
            !formData.fuelType
        ) {
            setError("Please complete all required fields.");
            return;
        }

        if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) {
            setError("Please enter a valid manufacturing year.");
            return;
        }

        try {
            setSubmitting(true);

            await api.post("/vehicles", {
                brand: formData.brand.trim(),
                model: formData.model.trim(),
                registrationNumber: formData.registrationNumber.trim().toUpperCase(),
                manufacturingYear: year,
                fuelType: formData.fuelType,
                color: formData.color.trim()
            });

            setSuccess("Vehicle registered successfully!");

            setFormData(initialForm);

            await fetchVehicles();

        } catch (error) {
            setError(
                error.response?.data?.message ||
                "Unable to register vehicle."
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <main className="vehicles-page">

            <header className="vehicles-header">
                <div>
                    <span className="vehicles-label">VEHICLE MANAGEMENT</span>
                    <h1>My Vehicles</h1>
                    <p>Manage and monitor your registered vehicles.</p>
                </div>

                <button
                    className="back-button"
                    onClick={() => navigate("/dashboard")}
                >
                    Back to Dashboard
                </button>
            </header>

            {/* ADD VEHICLE FORM */}

            <section className="add-vehicle-section">

                <h2>Register a New Vehicle</h2>

                <p className="form-description">
                    Enter your vehicle information below.
                </p>

                <form onSubmit={handleSubmit}>

                    <div className="vehicle-form-grid">

                        <div className="vehicle-form-group">
                            <label htmlFor="brand">Brand *</label>

                            <input
                                type="text"
                                id="brand"
                                name="brand"
                                placeholder="e.g. Honda"
                                value={formData.brand}
                                onChange={handleChange}
                                required
                            />
                        </div>

                        <div className="vehicle-form-group">
                            <label htmlFor="model">Model *</label>

                            <input
                                type="text"
                                id="model"
                                name="model"
                                placeholder="e.g. City"
                                value={formData.model}
                                onChange={handleChange}
                                required
                            />
                        </div>

                        <div className="vehicle-form-group">
                            <label htmlFor="registrationNumber">Registration Number *</label>

                            <input
                                type="text"
                                id="registrationNumber"
                                name="registrationNumber"
                                placeholder="e.g. WB40AB1234"
                                value={formData.registrationNumber}
                                onChange={handleChange}
                                required
                            />
                        </div>

                        <div className="vehicle-form-group">
                            <label htmlFor="manufacturingYear">Manufacturing Year *</label>

                            <input
                                type="number"
                                id="manufacturingYear"
                                name="manufacturingYear"
                                placeholder="e.g. 2022"
                                value={formData.manufacturingYear}
                                onChange={handleChange}
                                required
                            />
                        </div>

                        <div className="vehicle-form-group">
                            <label htmlFor="fuelType">Fuel Type *</label>

                            <select
                                id="fuelType"
                                name="fuelType"
                                value={formData.fuelType}
                                onChange={handleChange}
                                required
                            >
                                <option value="Petrol">Petrol</option>
                                <option value="Diesel">Diesel</option>
                                <option value="Electric">Electric</option>
                                <option value="Hybrid">Hybrid</option>
                                <option value="CNG">CNG</option>
                            </select>
                        </div>

                        <div className="vehicle-form-group">
                            <label htmlFor="color">Color</label>

                            <input
                                type="text"
                                id="color"
                                name="color"
                                placeholder="e.g. White"
                                value={formData.color}
                                onChange={handleChange}
                            />
                        </div>

                    </div>

                    {error && (
                        <div className="vehicle-error" role="alert">
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="vehicle-success" role="status">
                            {success}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="add-vehicle-button"
                        disabled={submitting}
                    >
                        {submitting ? "Registering..." : "+ Register Vehicle"}
                    </button>

                </form>

            </section>

            {/* REGISTERED VEHICLES */}

            <section className="registered-vehicles">

                <div className="registered-heading">
                    <div>
                        <h2>Registered Vehicles</h2>
                        <p>Your vehicles in AutoCare</p>
                    </div>

                    <span className="vehicle-count">
                        {vehicles.length} Vehicles
                    </span>
                </div>

                {loading ? (
                    <p className="vehicle-message">Loading vehicles...</p>
                ) : vehicles.length === 0 ? (
                    <p className="vehicle-message">
                        No vehicles registered yet. Add your first vehicle above.
                    </p>
                ) : (

                    <div className="registered-vehicle-grid">

                        {vehicles.map((vehicle) => (

                            <div className="registered-vehicle-card" key={vehicle._id}>

                                <div className="registered-vehicle-icon">
                                    🚘
                                </div>

                                <h3>
                                    {vehicle.brand} {vehicle.model}
                                </h3>

                                <p className="registration-number">
                                    {vehicle.registrationNumber}
                                </p>

                                <div className="registered-vehicle-details">
                                    <span>{vehicle.manufacturingYear}</span>
                                    <span>{vehicle.fuelType}</span>
                                    <span>{vehicle.color || "N/A"}</span>
                                </div>

                            </div>

                        ))}

                    </div>

                )}

            </section>

        </main>
    );
}

export default Vehicles;