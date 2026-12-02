import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./ServiceBooking.css";

const initialForm = {
    vehicle: "",
    serviceType: "",
    description: "",
    appointmentDate: ""
};

const getLocalDateTime = () => {
    const date = new Date();

    date.setMinutes(
        date.getMinutes() - date.getTimezoneOffset()
    );

    return date.toISOString().slice(0, 16);
};

function ServiceBooking() {

    const navigate = useNavigate();

    const [vehicles, setVehicles] = useState([]);
    const [services, setServices] = useState([]);

    const [formData, setFormData] = useState(initialForm);

    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [paymentLoadingId, setPaymentLoadingId] = useState("");

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    // Fetch vehicles and service history
    const fetchData = async () => {
        try {

            const [vehicleResponse, serviceResponse] =
                await Promise.all([
                    api.get("/vehicles"),
                    api.get("/services")
                ]);

            const vehicleData = vehicleResponse.data;
            const serviceData = serviceResponse.data;

            setVehicles(
                Array.isArray(vehicleData)
                    ? vehicleData
                    : vehicleData.vehicles || []
            );

            setServices(
                Array.isArray(serviceData)
                    ? serviceData
                    : serviceData.services || []
            );

        } catch (error) {

            if (error.response?.status === 401) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
            } else {
                setError("Unable to load booking information.");
            }

        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    // Handle input changes
    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    // Start Stripe Checkout. The server loads the booking and calculates the amount.
    const handlePayment = async (serviceId) => {
        try {
            setError("");
            setPaymentLoadingId(serviceId);
            const response = await api.post("/payments/create-checkout-session", { serviceId });
            if (response.data?.paid) {
                await fetchData();
                setSuccess("Payment confirmed. Service work can proceed.");
                return;
            }
            if (!response.data?.url) throw new Error("Stripe did not return a Checkout URL.");
            window.location.assign(response.data.url);
        } catch (error) {
            setError(error.response?.data?.message || error.message || "Unable to start payment.");
        } finally {
            setPaymentLoadingId("");
        }
    };

    // Submit booking
    const handleSubmit = async (e) => {

        e.preventDefault();

        setError("");
        setSuccess("");

        if (
            !formData.vehicle ||
            !formData.serviceType ||
            !formData.appointmentDate
        ) {
            setError("Please complete all required fields.");
            return;
        }

        const appointment = new Date(formData.appointmentDate);

        if (
            Number.isNaN(appointment.getTime()) ||
            appointment <= new Date()
        ) {
            setError("Please select a future appointment date.");
            return;
        }

        let bookingCreated = false;
        try {

            setSubmitting(true);

            const bookingResponse = await api.post("/services", {
                vehicle: formData.vehicle,
                serviceType: formData.serviceType,
                description: formData.description.trim(),
                appointmentDate: appointment.toISOString()
            });

            bookingCreated = true;
            const bookedService = bookingResponse.data?.service;
            setFormData(initialForm);
            if (bookedService?._id && Number(bookedService.cost || 0) > 0) {
                setSuccess("Redirecting you to secure payment...");
                setPaymentLoadingId(bookedService._id);
                const paymentResponse = await api.post("/payments/create-checkout-session", {
                    serviceId: bookedService._id
                });
                if (!paymentResponse.data?.url) {
                    throw new Error("Stripe did not return a Checkout URL.");
                }
                window.location.assign(paymentResponse.data.url);
                return;
            }

            setSuccess("Your service request has been submitted. Payment will be available as soon as the service center confirms your estimate.");
            await fetchData();

        } catch (error) {

            if (error.response?.status === 401) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
                return;
            }

            const message = error.response?.data?.message || error.message || "Unable to book your service.";
            setError(bookingCreated
                ? `Your booking was created, but secure payment could not be opened. ${message} You can retry payment from your bookings.`
                : message);
            if (bookingCreated) await fetchData();

        } finally {

            setSubmitting(false);

        }
    };

    const formatDate = (date) => {
        if (!date) return "Not scheduled";

        return new Date(date).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const getStatusClass = (status) => {
        return status?.toLowerCase().replaceAll(" ", "-") || "pending";
    };

    if (loading) {
        return (
            <div className="booking-loading">
                Loading service bookings...
            </div>
        );
    }

    return (

        <main className="booking-page">

            {/* HEADER */}

            <header className="booking-header">

                <div>
                    <span className="booking-label">
                        SERVICE MANAGEMENT
                    </span>

                    <h1>Book a Service</h1>

                    <p>
                        Schedule maintenance and keep your vehicle
                        in excellent condition.
                    </p>
                </div>

                <button
                    className="booking-back-button"
                    onClick={() => navigate("/dashboard")}
                >
                    Back to Dashboard
                </button>

            </header>


            {/* BOOKING FORM */}

            <section className="booking-form-card">

                <div className="booking-section-heading">
                    <h2>Service Details</h2>
                    <p>Fill in the details to schedule your service.</p>
                </div>

                {vehicles.length === 0 ? (

                    <div className="no-vehicles">
                        <h3>No registered vehicles found</h3>

                        <p>
                            Register a vehicle before booking a service.
                        </p>

                        <button
                            onClick={() => navigate("/vehicles")}
                        >
                            Register Vehicle
                        </button>
                    </div>

                ) : (

                    <form onSubmit={handleSubmit}>

                        <div className="booking-form-grid">

                            {/* VEHICLE */}

                            <div className="booking-form-group">

                                <label htmlFor="vehicle">
                                    Select Vehicle *
                                </label>

                                <select
                                    id="vehicle"
                                    name="vehicle"
                                    value={formData.vehicle}
                                    onChange={handleChange}
                                    required
                                >

                                    <option value="">
                                        Choose your vehicle
                                    </option>

                                    {vehicles.map(vehicle => (

                                        <option
                                            key={vehicle._id}
                                            value={vehicle._id}
                                        >
                                            {vehicle.brand} {vehicle.model}
                                            {" - "}
                                            {vehicle.registrationNumber}
                                        </option>

                                    ))}

                                </select>

                            </div>


                            {/* SERVICE TYPE */}

                            <div className="booking-form-group">

                                <label htmlFor="serviceType">
                                    Service Category *
                                </label>

                                <select
                                    id="serviceType"
                                    name="serviceType"
                                    value={formData.serviceType}
                                    onChange={handleChange}
                                    required
                                >

                                    <option value="">
                                        Choose service
                                    </option>

                                    <option value="General Service">
                                        General Service
                                    </option>

                                    <option value="Engine Repair">
                                        Engine Repair
                                    </option>

                                    <option value="Oil Change">
                                        Oil Change
                                    </option>

                                    <option value="Brake Repair">
                                        Brake Repair
                                    </option>

                                    <option value="AC Repair">
                                        AC Repair
                                    </option>

                                    <option value="Other">
                                        Other
                                    </option>

                                </select>

                            </div>


                            {/* APPOINTMENT DATE */}

                            <div className="booking-form-group">

                                <label htmlFor="appointmentDate">
                                    Appointment Date & Time *
                                </label>

                                <input
                                    type="datetime-local"
                                    id="appointmentDate"
                                    name="appointmentDate"
                                    min={getLocalDateTime()}
                                    value={formData.appointmentDate}
                                    onChange={handleChange}
                                    required
                                />

                            </div>


                            {/* DESCRIPTION */}

                            <div className="booking-form-group">

                                <label htmlFor="description">
                                    Problem Description
                                </label>

                                <textarea
                                    id="description"
                                    name="description"
                                    placeholder="Describe your vehicle problem or required maintenance..."
                                    value={formData.description}
                                    onChange={handleChange}
                                    rows="4"
                                />

                            </div>

                        </div>


                        {/* FEEDBACK */}

                        {error && (
                            <div className="booking-error" role="alert">
                                {error}
                            </div>
                        )}

                        {success && (
                            <div className="booking-success" role="status">
                                {success}
                            </div>
                        )}


                        {/* SUBMIT */}

                        <button
                            type="submit"
                            className="booking-submit-button"
                            disabled={submitting}
                        >
                            {submitting
                                ? "Booking..."
                                : "Confirm Service Booking"}
                        </button>

                    </form>

                )}

            </section>


            {/* SERVICE HISTORY */}

            <section className="booking-history">

                <div className="booking-section-heading">

                    <h2>My Service Bookings</h2>

                    <p>
                        Monitor your current and previous bookings.
                    </p>

                </div>


                {services.length === 0 ? (

                    <div className="no-bookings">
                        No service bookings found.
                    </div>

                ) : (

                    <div className="booking-history-grid">

                        {services.map(service => (

                            <div
                                className="booking-history-card"
                                key={service._id}
                            >

                                <div className="booking-history-top">

                                    <div>
                                        <span className="history-label">
                                            SERVICE TYPE
                                        </span>

                                        <h3>{service.serviceType}</h3>
                                    </div>

                                    <span
                                        className={`booking-status ${getStatusClass(service.status)}`}
                                    >
                                        {service.status}
                                    </span>

                                </div>


                                <div className="booking-vehicle-info">

                                    <strong>
                                        {service.vehicle?.brand || "Vehicle"}
                                        {" "}
                                        {service.vehicle?.model || ""}
                                    </strong>

                                    <p>
                                        {service.vehicle?.registrationNumber || ""}
                                    </p>

                                </div>


                                <div className="booking-history-details">

                                    <p>
                                        Appointment:{" "}
                                        <strong>
                                            {formatDate(service.appointmentDate)}
                                        </strong>
                                    </p>

                                    <p>
                                        Cost:{" "}
                                        <strong>
                                            {Number(service.cost || 0) === 0
                                                ? "To be confirmed"
                                                : `₹${Number(service.cost).toLocaleString("en-IN")}`}
                                        </strong>
                                    </p>

                                    <p>
                                        Payment:{" "}
                                        <strong>
                                            {(service.paymentStatus || "unpaid").toUpperCase()}
                                        </strong>
                                    </p>

                                    {service.paymentStatus?.toLowerCase() === "paid" ? (
                                        <p className="booking-payment-confirmed">Payment confirmed. Service work can proceed.</p>
                                    ) : service.status !== "Cancelled" && Number(service.cost || 0) <= 0 ? (
                                        <p className="booking-payment-pending">Payment will be available after the service center confirms your estimate.</p>
                                    ) : null}

                                    {service.status !== "Cancelled" &&
                                        Number(service.cost || 0) > 0 &&
                                        service.paymentStatus?.toLowerCase() !== "paid" && (
                                        <button
                                            type="button"
                                            className="booking-submit-button"
                                            onClick={() => handlePayment(service._id)}
                                            disabled={paymentLoadingId === service._id}
                                        >
                                            Pay ₹{Number(service.cost).toLocaleString("en-IN")} with Stripe
                                        </button>
                                    )}

                                    <Link className="booking-track-link" to={`/services/${service._id}/tracking`}>
                                        Track service progress
                                    </Link>

                                </div>

                            </div>

                        ))}

                    </div>

                )}

            </section>

        </main>
    );
}

export default ServiceBooking;
