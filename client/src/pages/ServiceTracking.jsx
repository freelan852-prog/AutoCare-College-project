import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../services/api";
import { getTrackingSocket } from "../services/trackingSocket";
import ServiceTrackingTimeline from "../components/ServiceTrackingTimeline";
import "./ServiceTracking.css";

function formatDate(value) {
    if (!value) return "Not set";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
}

function ServiceTracking() {
    const { serviceId } = useParams();
    const navigate = useNavigate();
    const [tracking, setTracking] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [connection, setConnection] = useState("connecting");

    useEffect(() => {
        let mounted = true;
        const fetchTracking = async () => {
            try {
                const response = await api.get(`/services/${serviceId}/tracking`);
                if (mounted) {
                    setTracking(response.data.tracking);
                    setError("");
                }
            } catch (requestError) {
                if (!mounted) return;
                if (requestError.response?.status === 401) {
                    sessionStorage.clear();
                    navigate("/login", { replace: true });
                    return;
                }
                setError(requestError.response?.data?.message || "Unable to load service tracking.");
            } finally {
                if (mounted) setLoading(false);
            }
        };

        const socket = getTrackingSocket();
        const onConnect = () => {
            socket.timeout(10_000).emit("subscribeBookingTracking", { bookingId: serviceId }, (timeoutError, response) => {
                if (!mounted) return;
                if (timeoutError || !response?.success) {
                    setConnection("unavailable");
                    return;
                }
                setConnection("connected");
                fetchTracking();
            });
        };
        const onConnectError = () => {
            if (mounted) setConnection("unavailable");
        };
        const onDisconnect = () => {
            if (mounted) setConnection("reconnecting");
        };
        const onStatusUpdated = (update) => {
            if (!mounted || update?.bookingId !== serviceId) return;
            setTracking((previous) => previous ? {
                ...previous,
                serviceStatus: update.serviceStatus,
                statusHistory: update.statusHistory || previous.statusHistory,
                estimatedCompletionAt: update.estimatedCompletionAt,
                updatedAt: update.updatedAt
            } : previous);
        };

        fetchTracking();
        socket.on("connect", onConnect);
        socket.on("connect_error", onConnectError);
        socket.on("disconnect", onDisconnect);
        socket.on("serviceStatusUpdated", onStatusUpdated);
        if (socket.connected) onConnect();
        else socket.connect();

        return () => {
            mounted = false;
            socket.emit("unsubscribeBookingTracking", { bookingId: serviceId });
            socket.off("connect", onConnect);
            socket.off("connect_error", onConnectError);
            socket.off("disconnect", onDisconnect);
            socket.off("serviceStatusUpdated", onStatusUpdated);
            socket.disconnect();
        };
    }, [serviceId, navigate]);

    const retry = () => {
        setLoading(true);
        setError("");
        api.get(`/services/${serviceId}/tracking`)
            .then((response) => setTracking(response.data.tracking))
            .catch((requestError) => setError(requestError.response?.data?.message || "Unable to load service tracking."))
            .finally(() => setLoading(false));
    };

    const connectionMessage = {
        connected: "Live update",
        connecting: "Connecting to live service tracking…",
        reconnecting: "Connection interrupted. Reconnecting to live service tracking…",
        unavailable: "Live updates are temporarily unavailable. The latest saved progress is displayed."
    }[connection];

    if (loading) return <div className="tracking-page-state" role="status">Loading live service tracking…</div>;

    return (
        <div className="service-tracking-page">
            <header className="tracking-page-header">
                <div className="tracking-page-header-inner">
                    <Link to="/book-service" className="tracking-back-link">← My bookings</Link>
                    <p className="tracking-eyebrow">AUTOCARE SERVICE TRACKING</p>
                    <h1>Track your service</h1>
                    <p>Follow your vehicle’s progress through each service stage.</p>
                </div>
            </header>

            <main className="tracking-page-main">
                {error ? (
                    <section className="tracking-error-card" role="alert">
                        <h2>Tracking could not be loaded</h2>
                        <p>{error}</p>
                        <button type="button" onClick={retry}>Try again</button>
                    </section>
                ) : tracking && (
                    <>
                        <section className="tracking-vehicle-card">
                            <div>
                                <span className="tracking-eyebrow">VEHICLE</span>
                                <h2>{tracking.vehicle?.brand || "Vehicle"} {tracking.vehicle?.model || ""}</h2>
                                <p>Registration: <strong>{tracking.vehicle?.registrationNumber || "Unavailable"}</strong></p>
                            </div>
                            <div className="tracking-booking-meta">
                                <span>Booking ID</span>
                                <strong>{tracking.bookingId}</strong>
                                <small>{tracking.serviceType}</small>
                            </div>
                        </section>

                        <section className="tracking-status-overview">
                            <div>
                                <span className="tracking-eyebrow">CURRENT SERVICE STATUS</span>
                                <h2>{tracking.serviceStatus?.replaceAll("_", " ") || "Awaiting confirmation"}</h2>
                            </div>
                            <div className="tracking-eta">
                                <span>Estimated completion</span>
                                <strong>{formatDate(tracking.estimatedCompletionAt)}</strong>
                            </div>
                            <span className={`tracking-connection ${connection}`} role="status" aria-live="polite">
                                {connectionMessage}
                            </span>
                        </section>

                        <section className="tracking-content-card">
                            <div className="tracking-section-heading">
                                <div>
                                    <h2>Service progress</h2>
                                    <p>
                                        Status changes appear here automatically.
                                        {tracking.demoMode && " Demo mode: simulated stages advance after payment."}
                                    </p>
                                </div>
                                <button type="button" className="tracking-refresh-button" onClick={retry}>Refresh</button>
                            </div>
                            <ServiceTrackingTimeline tracking={tracking} />
                        </section>

                        <section className="tracking-content-card">
                            <div className="tracking-section-heading"><div><h2>Service history</h2><p>Every recorded update for this booking.</p></div></div>
                            {tracking.statusHistory?.length ? (
                                <ol className="tracking-history-list">
                                    {[...tracking.statusHistory].reverse().map((entry, index) => (
                                        <li key={`${entry.status}-${entry.updatedAt || index}`}>
                                            <div><strong>{entry.status.replaceAll("_", " ")}</strong><time>{formatDate(entry.updatedAt)}</time></div>
                                            <p>{entry.message}</p>
                                            {entry.updatedBy?.name && <small>Updated by {entry.updatedBy.name}</small>}
                                        </li>
                                    ))}
                                </ol>
                            ) : <p className="tracking-empty-history">No service progress has been recorded yet.</p>}
                        </section>
                    </>
                )}
            </main>
        </div>
    );
}

export default ServiceTracking;
