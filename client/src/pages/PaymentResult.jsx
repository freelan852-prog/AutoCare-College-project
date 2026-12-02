import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../services/api";
import "./PaymentResult.css";

export default function PaymentResult({ cancelled = false }) {
    const [params] = useSearchParams();
    const serviceId = params.get("service_id");
    const sessionId = params.get("session_id");
    const [service, setService] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(Boolean(serviceId));
    const [retryLoading, setRetryLoading] = useState(false);

    const refreshStatus = useCallback(async () => {
        if (!serviceId) {
            setLoading(false);
            return;
        }
        try {
            setLoading(true);
            let confirmationError = "";
            if (!cancelled && sessionId) {
                try {
                    await api.post("/payments/confirm-checkout-session", { serviceId, sessionId });
                } catch (confirmError) {
                    confirmationError = confirmError.response?.data?.message || "Stripe payment confirmation is delayed. Refresh again shortly.";
                }
            }
            const response = await api.get(`/services/${serviceId}`);
            setService(response.data.service);
            setError(confirmationError);
        } catch (err) {
            setError(err.response?.data?.message || "Could not load payment status.");
        } finally {
            setLoading(false);
        }
    }, [cancelled, serviceId, sessionId]);

    const retryPayment = useCallback(async () => {
        if (!serviceId) return;
        try {
            setRetryLoading(true);
            setError("");
            const response = await api.post("/payments/create-checkout-session", { serviceId });
            if (response.data?.paid) {
                await refreshStatus();
                return;
            }
            if (!response.data?.url) throw new Error("Secure checkout could not be started.");
            window.location.assign(response.data.url);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Could not retry payment.");
        } finally {
            setRetryLoading(false);
        }
    }, [serviceId, refreshStatus]);

    useEffect(() => { refreshStatus(); }, [refreshStatus]);

    useEffect(() => {
        if (cancelled) return;
        if (!serviceId || service?.paymentStatus?.toLowerCase() === "paid") return;
        let attempts = 0;
        const interval = window.setInterval(async () => {
            attempts += 1;
            await refreshStatus();
            if (attempts >= 15) window.clearInterval(interval);
        }, 2000);
        return () => window.clearInterval(interval);
    }, [cancelled, refreshStatus, serviceId, service?.paymentStatus]);

    useEffect(() => {
        if (!cancelled || !serviceId || !sessionId) return;
        api.post("/payments/cancel-checkout-session", { serviceId, sessionId }).catch(() => {});
    }, [cancelled, serviceId, sessionId]);

    return (
        <main className="payment-result-page">
            <section className="payment-result-card">
                <div className={`payment-result-icon ${cancelled ? "cancel-icon" : "success-icon"}`} aria-hidden="true">
                    {cancelled ? "×" : "✓"}
                </div>
                <h1>{cancelled ? "Checkout cancelled" : "Payment status"}</h1>
                {cancelled ? (
                    <>
                        <p>Payment was not completed.</p>
                        {service && (
                            <>
                                <p>Service ID: <strong>{service._id}</strong></p>
                                <p>Payment status: <strong>Cancelled</strong></p>
                            </>
                        )}
                        {error && <p className="payment-note" role="alert">{error}</p>}
                        <button className="payment-result-button" type="button" onClick={retryPayment} disabled={retryLoading}>
                            {retryLoading ? "Opening checkout..." : "Retry Payment"}
                        </button>
                    </>
                ) : (
                    <>
                        <p>
                            {loading ? "Verifying your payment..." :
                                service?.paymentStatus?.toLowerCase() === "paid"
                                    ? "Payment confirmed. Thank you!"
                                    : "Verifying your payment..."}
                        </p>
                        {service && (
                            <>
                                <p>Service ID: <strong>{service._id}</strong></p>
                                <p>Payment amount: <strong>{Number(service.cost || 0) > 0 ? `₹${Number(service.cost).toLocaleString("en-IN")}` : "Unavailable"}</strong></p>
                                <p>Payment status: <strong>{service.paymentStatus || "pending"}</strong></p>
                            </>
                        )}
                        {error && <p className="payment-note" role="alert">{error}</p>}
                        {!error && !loading && service?.paymentStatus?.toLowerCase() !== "paid" && (
                            <p className="payment-note">
                                Stripe will update this status after it confirms your payment.
                            </p>
                        )}
                        <button
                            className="payment-result-button"
                            type="button"
                            onClick={refreshStatus}
                            disabled={loading}
                        >
                            {loading ? "Refreshing..." : "Refresh payment status"}
                        </button>
                    </>
                )}
                <Link className="payment-back-link" to={cancelled ? "/dashboard" : "/service-history"}>
                    {cancelled ? "Back to Dashboard" : "Back to service history"}
                </Link>
            </section>
        </main>
    );
}
