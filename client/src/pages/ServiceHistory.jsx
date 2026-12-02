import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./ServiceHistory.css";

function ServiceHistory() {
    const navigate = useNavigate();
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [paymentError, setPaymentError] = useState("");
    const [paymentLoadingId, setPaymentLoadingId] = useState("");

    const loadServices = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await api.get("/services");
            const data = response.data;
            setServices(Array.isArray(data) ? data : data?.services || []);
        } catch (requestError) {
            if (requestError.response?.status === 401) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
                return;
            }
            setError(requestError.response?.data?.message || "We couldn't load your service history. Please try again.");
        } finally {
            setLoading(false);
        }
    }, [navigate]);

    useEffect(() => {
        loadServices();
    }, [loadServices]);

    const handlePayment = async (serviceId) => {
        setPaymentError("");
        setPaymentLoadingId(serviceId);
        try {
            const response = await api.post("/payments/create-checkout-session", { serviceId });
            if (response.data?.paid) {
                await loadServices();
                return;
            }
            if (!response.data?.url) throw new Error("Secure checkout could not be started.");
            window.location.assign(response.data.url);
        } catch (requestError) {
            if (requestError.response?.status === 401) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
                return;
            }
            setPaymentError(requestError.response?.data?.message || requestError.message || "Could not start payment. Please try again.");
        } finally {
            setPaymentLoadingId("");
        }
    };

    const formatDate = (date) => {
        if (!date) return "Not scheduled";
        const value = new Date(date);
        if (Number.isNaN(value.getTime())) return "Date unavailable";
        return value.toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const getStatusClass = (status) => status?.toLowerCase().replaceAll(" ", "-") || "pending";

    return (
        <main className="service-history-page">
            <header className="service-history-header">
                <div>
                    <span className="service-history-eyebrow">YOUR AUTOCARE GARAGE</span>
                    <h1>Service history</h1>
                    <p>Review your bookings, service progress, and payment details.</p>
                </div>
                <div className="service-history-actions">
                    <Link className="history-back-button" to="/dashboard">Back to dashboard</Link>
                    <Link className="history-book-button" to="/book-service">Book a service</Link>
                </div>
            </header>

            <section className="service-history-content" aria-labelledby="history-heading">
                <div className="service-history-section-heading">
                    <div>
                        <span className="service-history-eyebrow">MAINTENANCE RECORDS</span>
                        <h2 id="history-heading">All service bookings</h2>
                    </div>
                    <button className="history-refresh-button" type="button" onClick={loadServices} disabled={loading}>
                        {loading ? "Refreshing…" : "Refresh"}
                    </button>
                </div>

                {error && (
                    <div className="history-error" role="alert">
                        <span>{error}</span>
                        <button type="button" onClick={loadServices} disabled={loading}>Try again</button>
                    </div>
                )}

                {paymentError && <div className="history-error" role="alert">{paymentError}</div>}

                {loading ? (
                    <div className="history-state" role="status">Loading your service history…</div>
                ) : error ? null : services.length === 0 ? (
                    <div className="history-empty">
                        <span className="history-empty-icon" aria-hidden="true">✓</span>
                        <h3>No service bookings yet</h3>
                        <p>Your future and completed services will appear here.</p>
                        <Link className="history-book-button" to="/book-service">Book your first service</Link>
                    </div>
                ) : (
                    <div className="service-history-list">
                        {services.map((service) => {
                            const cost = Number(service.cost ?? service.estimatedCost ?? 0);
                            const vehicleName = [service.vehicle?.brand, service.vehicle?.model].filter(Boolean).join(" ") || "Vehicle";

                            return (
                                <article className="service-history-card" key={service._id}>
                                    <div className="history-card-top">
                                        <div>
                                            <span className="history-card-label">{vehicleName}</span>
                                            <h3>{service.serviceType || "Vehicle service"}</h3>
                                        </div>
                                        <span className={`history-status ${getStatusClass(service.status)}`}>
                                            {service.status || "Pending"}
                                        </span>
                                    </div>

                                    <div className="history-card-details">
                                        <div>
                                            <span>Appointment</span>
                                            <strong>{formatDate(service.appointmentDate || service.serviceDate)}</strong>
                                        </div>
                                        <div>
                                            <span>Registration</span>
                                            <strong>{service.vehicle?.registrationNumber || "Unavailable"}</strong>
                                        </div>
                                        <div>
                                            <span>Service cost</span>
                                            <strong>{cost > 0 ? `₹${cost.toLocaleString("en-IN")}` : "To be confirmed"}</strong>
                                        </div>
                                        <div>
                                            <span>Payment</span>
                                            <strong>{(service.paymentStatus || "unpaid").toUpperCase()}</strong>
                                        </div>
                                        {service.payment?.paidAt && (
                                            <div>
                                                <span>Payment date</span>
                                                <strong>{formatDate(service.payment.paidAt)}</strong>
                                            </div>
                                        )}
                                    </div>

                                    {service.description && <p className="history-description">{service.description}</p>}

                                    <div className="history-card-footer">
                                        <span>Booking reference: {service._id}</span>
                                        <div className="history-card-actions">
                                            {service.paymentStatus?.toLowerCase() === "paid" ? (
                                                <span className="history-payment-confirmed">Payment confirmed</span>
                                            ) : service.status !== "Cancelled" && cost > 0 ? (
                                                <button
                                                    className="history-pay-button"
                                                    type="button"
                                                    onClick={() => handlePayment(service._id)}
                                                    disabled={paymentLoadingId === service._id}
                                                >
                                                    {paymentLoadingId === service._id
                                                        ? "Opening checkout..."
                                                        : `${service.paymentStatus?.toLowerCase() === "pending" ? "Continue payment" : "Pay now"} · ₹${cost.toLocaleString("en-IN")}`}
                                                </button>
                                            ) : service.status !== "Cancelled" ? (
                                                <span className="history-payment-pending">Awaiting service estimate</span>
                                            ) : null}
                                            <Link to={`/services/${service._id}/tracking`}>View service progress <span aria-hidden="true">→</span></Link>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </main>
    );
}

export default ServiceHistory;
