import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { TRACKING_STAGES, TRACKING_STATUS_TITLES } from "../services/trackingStatuses";
import "./AdminDashboard.css";

function AdminDashboard() {

    const navigate = useNavigate();

    const [user, setUser] = useState(null);
    const [vehicles, setVehicles] = useState([]);
    const [services, setServices] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [updatingId, setUpdatingId] = useState(null);

    const [statusEdits, setStatusEdits] = useState({});
    const [costEdits, setCostEdits] = useState({});
    const [trackingStatusEdits, setTrackingStatusEdits] = useState({});
    const [trackingMessageEdits, setTrackingMessageEdits] = useState({});
    const [trackingEtaEdits, setTrackingEtaEdits] = useState({});
    const [success, setSuccess] = useState("");

    const bookingStatusesFor = (service) => {
        if (service.status === "Pending") return ["Pending", "Confirmed", "Cancelled"];
        if (service.status === "Confirmed") return ["Confirmed", "Cancelled"];
        if (service.status === "In Progress") return ["In Progress", "Cancelled"];
        return [service.status];
    };

    // Fetch dashboard data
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
                navigate("/admin/login", { replace: true });
            } else {
                setError("Unable to load admin dashboard.");
            }

        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {

        try {
            const savedUser = JSON.parse(
                sessionStorage.getItem("autocare_user")
            );

            if (!savedUser || savedUser.role !== "admin") {
                navigate("/dashboard", { replace: true });
                return;
            }

            setUser(savedUser);
            fetchData();

        } catch {
            sessionStorage.clear();
            navigate("/login", { replace: true });
        }

    }, [navigate]);

    // Update service status and cost
    const handleUpdate = async (service) => {

        const status =
            statusEdits[service._id] ?? service.status;

        const cost = Number(
            costEdits[service._id] ?? service.cost ?? 0
        );

        if (
            !bookingStatusesFor(service).includes(status) ||
            !Number.isFinite(cost) ||
            cost < 0
        ) {
            setError("Please enter a valid status and cost.");
            return;
        }

        if (status !== service.status && !window.confirm(`Change booking status from ${service.status} to ${status}?`)) {
            return;
        }

        try {

            setUpdatingId(service._id);
            setError("");
            setSuccess("");

            const response = await api.patch(
                `/services/${service._id}/status`,
                {
                    status,
                    cost
                }
            );

            const updatedService = response.data.service;

            setServices(previous =>
                previous.map(item =>
                    item._id === service._id
                        ? updatedService
                        : item
                )
            );
            setSuccess("Booking information updated successfully.");

            setStatusEdits(previous => {
                const updated = { ...previous };
                delete updated[service._id];
                return updated;
            });

            setCostEdits(previous => {
                const updated = { ...previous };
                delete updated[service._id];
                return updated;
            });

        } catch (error) {

            if (error.response?.status === 401) {
                sessionStorage.clear();
                navigate("/admin/login", { replace: true });
            } else {
                setError(
                    error.response?.data?.message ||
                    "Unable to update service."
                );
            }

        } finally {
            setUpdatingId(null);
        }
    };

    // Logout
    const handleLogout = () => {
        sessionStorage.clear();
        navigate("/login", { replace: true });
    };

    const pendingServices = services.filter(
        item => item.status === "Pending"
    );

    const activeServices = services.filter(
        item => ["Confirmed", "In Progress"].includes(item.status)
    );

    const completedServices = services.filter(
        item => item.status === "Completed"
    );

    const formatDate = (date) => {
        if (!date) return "N/A";

        return new Date(date).toLocaleDateString("en-IN");
    };

    const formatDateTime = (date) => {
        if (!date) return "Not set";
        const parsed = new Date(date);
        return Number.isNaN(parsed.getTime()) ? "Not set" : parsed.toLocaleString("en-IN", {
            day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
        });
    };

    const availableTrackingStatuses = (service) => {
        if (["COMPLETED", "CANCELLED"].includes(service.serviceStatus)) return [];
        const currentIndex = TRACKING_STAGES.findIndex((stage) => stage.status === service.serviceStatus);
        const next = currentIndex >= 0 ? TRACKING_STAGES[currentIndex + 1]?.status : null;
        if (!service.serviceStatus && service.status !== "Pending") return [];
        return [...(next ? [next] : []), "CANCELLED"];
    };

    const handleTrackingUpdate = async (service) => {
        const nextStatus = trackingStatusEdits[service._id];
        const message = (trackingMessageEdits[service._id] || "").trim();
        if (!nextStatus || !availableTrackingStatuses(service).includes(nextStatus)) {
            setError("Choose the next valid tracking stage.");
            return;
        }
        if (!message || message.length > 500) {
            setError("Enter a progress message between 1 and 500 characters.");
            return;
        }

        const title = TRACKING_STATUS_TITLES[nextStatus];
        if (!window.confirm(`Change ${service.vehicle?.registrationNumber || "this vehicle"} to ${title}?`)) return;

        try {
            setUpdatingId(service._id);
            setError("");
            setSuccess("");
            const etaValue = trackingEtaEdits[service._id];
            const response = await api.patch(`/services/${service._id}/tracking`, {
                serviceStatus: nextStatus,
                message,
                ...(etaValue ? { estimatedCompletionAt: new Date(etaValue).toISOString() } : {})
            });
            const updatedService = response.data.service;
            setServices((previous) => previous.map((item) => item._id === service._id ? updatedService : item));
            setTrackingStatusEdits((previous) => ({ ...previous, [service._id]: "" }));
            setTrackingMessageEdits((previous) => ({ ...previous, [service._id]: "" }));
            setTrackingEtaEdits((previous) => ({ ...previous, [service._id]: "" }));
            setSuccess(`${title} saved for ${service.vehicle?.registrationNumber || "the vehicle"}.`);
        } catch (requestError) {
            if (requestError.response?.status === 401) {
                sessionStorage.clear();
                navigate("/admin/login", { replace: true });
            } else {
                setError(requestError.response?.data?.message || "Unable to update live service tracking.");
            }
        } finally {
            setUpdatingId(null);
        }
    };

    if (loading) {
        return <div className="admin-loading">Loading Admin Dashboard...</div>;
    }

    return (

        <div className="admin-layout">

            {/* SIDEBAR */}

            <aside className="admin-sidebar">

                <div className="admin-brand">
                    <div className="admin-logo">A</div>
                    <h2>AutoCare</h2>
                </div>

                <p className="admin-menu-label">ADMIN PANEL</p>

                <nav className="admin-navigation">
                    <a href="#overview">Overview</a>
                    <a href="#bookings">Service Management</a>
                </nav>

                <button
                    className="admin-logout"
                    onClick={handleLogout}
                >
                    Logout
                </button>

            </aside>


            {/* MAIN CONTENT */}

            <main className="admin-main">

                <header className="admin-header">

                    <div>
                        <h1>Admin Dashboard</h1>
                        <p>Manage AutoCare operations and services.</p>
                    </div>

                    <div className="admin-profile">
                        <div className="admin-avatar">
                            {user?.name?.charAt(0).toUpperCase()}
                        </div>

                        <div>
                            <h4>{user?.name}</h4>
                            <span>Administrator</span>
                        </div>
                    </div>

                </header>


                {error && (
                    <div className="admin-error" role="alert">
                        {error}
                    </div>
                )}

                {success && <div className="admin-success" role="status">{success}</div>}


                {/* STATISTICS */}

                <section id="overview">

                    <div className="admin-section-heading">
                        <h2>Overview</h2>
                        <p>AutoCare performance summary</p>
                    </div>

                    <div className="admin-stats">

                        <div className="admin-stat-card">
                            <span>Total Vehicles</span>
                            <h2>{vehicles.length}</h2>
                        </div>

                        <div className="admin-stat-card">
                            <span>Total Bookings</span>
                            <h2>{services.length}</h2>
                        </div>

                        <div className="admin-stat-card">
                            <span>Pending Requests</span>
                            <h2>{pendingServices.length}</h2>
                        </div>

                        <div className="admin-stat-card">
                            <span>Active Repairs</span>
                            <h2>{activeServices.length}</h2>
                        </div>

                        <div className="admin-stat-card">
                            <span>Completed Repairs</span>
                            <h2>{completedServices.length}</h2>
                        </div>

                    </div>

                </section>


                {/* SERVICE MANAGEMENT */}

                <section id="bookings" className="admin-bookings">

                    <div className="admin-section-heading">
                        <h2>Service Management</h2>
                        <p>Set the service estimate first. Customers must pay before you confirm the booking or advance repair progress.</p>
                    </div>


                    <div className="admin-table-wrapper">

                        <table className="admin-table">

                            <thead>
                                <tr>
                                    <th>Customer</th>
                                    <th>Vehicle</th>
                                    <th>Service</th>
                                    <th>Date</th>
                                    <th>Status</th>
                                    <th>Payment</th>
                                    <th>Payment date</th>
                                    <th>Cost (₹)</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>

                                {services.length > 0 ? (

                                    services.map(service => (

                                        <tr key={service._id}>

                                            <td>
                                                <strong>
                                                    {service.customer?.name || "Customer"}
                                                </strong>
                                                <small>
                                                    {service.customer?.email || ""}
                                                </small>
                                            </td>

                                            <td>
                                                {service.vehicle?.brand || ""}
                                                {" "}
                                                {service.vehicle?.model || ""}
                                                <small>
                                                    {service.vehicle?.registrationNumber || ""}
                                                </small>
                                            </td>

                                            <td>{service.serviceType}</td>

                                            <td>
                                                {formatDate(service.appointmentDate)}
                                            </td>

                                            <td>
                                                <select
                                                    aria-label={`Booking status for ${service.vehicle?.registrationNumber || service._id}`}
                                                    value={
                                                        statusEdits[service._id]
                                                        ?? service.status
                                                    }
                                                    onChange={e =>
                                                        setStatusEdits(previous => ({
                                                            ...previous,
                                                            [service._id]: e.target.value
                                                        }))
                                                    }
                                                >

                                                    {bookingStatusesFor(service).map(status => (
                                                        <option
                                                            key={status}
                                                            value={status}
                                                        >
                                                            {status}
                                                        </option>
                                                    ))}

                                                </select>
                                            </td>

                                            <td>
                                                <strong>
                                                    {(service.paymentStatus || "unpaid").toUpperCase()}
                                                </strong>
                                            </td>

                                            <td>
                                                {service.payment?.paidAt
                                                    ? formatDateTime(service.payment.paidAt)
                                                    : "Not paid"}
                                            </td>

                                            <td>
                                                <input
                                                    aria-label={`Estimated service cost for ${service.vehicle?.registrationNumber || service._id}`}
                                                    className="admin-cost-input"
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={
                                                        costEdits[service._id]
                                                        ?? service.cost ?? 0
                                                    }
                                                    onChange={e =>
                                                        setCostEdits(previous => ({
                                                            ...previous,
                                                            [service._id]: e.target.value
                                                        }))
                                                    }
                                                />
                                            </td>

                                            <td>
                                                <button
                                                    className="admin-update-button"
                                                    disabled={updatingId === service._id}
                                                    onClick={() => handleUpdate(service)}
                                                >
                                                    {updatingId === service._id
                                                        ? "Saving..."
                                                        : "Update"}
                                                </button>
                                            </td>

                                        </tr>

                                    ))

                                ) : (

                                    <tr>
                                        <td colSpan="9">
                                            No service bookings found.
                                        </td>
                                    </tr>

                                )}

                            </tbody>

                        </table>

                    </div>

                </section>

                <section className="admin-live-tracking">
                    <div className="admin-section-heading">
                        <h2>Live service tracking</h2>
                        <p>Advance service stages in order. Customers subscribed to a booking receive saved updates in real time.</p>
                    </div>

                    {services.length ? (
                        <div className="admin-tracking-grid">
                            {services.map((service) => {
                                const nextStatuses = availableTrackingStatuses(service);
                                return (
                                    <article className="admin-tracking-card" key={`tracking-${service._id}`}>
                                        <div className="admin-tracking-card-heading">
                                            <div>
                                                <span className="admin-menu-label">{service.serviceType}</span>
                                                <h3>{service.vehicle?.brand || "Vehicle"} {service.vehicle?.model || ""}</h3>
                                                <p>{service.vehicle?.registrationNumber || "Registration unavailable"} · {service.customer?.name || "Customer"}</p>
                                            </div>
                                            <span className={`admin-tracking-badge ${service.serviceStatus ? "has-stage" : "awaiting"}`}>
                                                {TRACKING_STATUS_TITLES[service.serviceStatus] || (service.status === "Pending" ? "Awaiting confirmation" : "Tracking not started")}
                                            </span>
                                        </div>

                                        <div className="admin-tracking-meta">
                                            <span>Estimated completion <strong>{formatDateTime(service.estimatedCompletionAt)}</strong></span>
                                            <span>Booking <strong>{service._id}</strong></span>
                                        </div>

                                        <details className="admin-tracking-history">
                                            <summary>Progress history ({service.statusHistory?.length || 0})</summary>
                                            {service.statusHistory?.length ? (
                                                <ol>
                                                    {[...service.statusHistory].reverse().map((entry, index) => (
                                                        <li key={`${entry.status}-${entry.updatedAt || index}`}>
                                                            <strong>{TRACKING_STATUS_TITLES[entry.status] || entry.status}</strong>
                                                            <time>{formatDateTime(entry.updatedAt)}</time>
                                                            <p>{entry.message}</p>
                                                            {entry.updatedBy?.name && <small>Updated by {entry.updatedBy.name}</small>}
                                                        </li>
                                                    ))}
                                                </ol>
                                            ) : <p className="admin-no-tracking-history">No progress updates have been recorded.</p>}
                                        </details>

                                        {nextStatuses.length ? (
                                            <div className="admin-tracking-form">
                                                <label>
                                                    Next stage
                                                    <select
                                                        value={trackingStatusEdits[service._id] || ""}
                                                        onChange={(event) => setTrackingStatusEdits((previous) => ({ ...previous, [service._id]: event.target.value }))}
                                                    >
                                                        <option value="">Choose a stage</option>
                                                        {nextStatuses.map((status) => <option value={status} key={status}>{TRACKING_STATUS_TITLES[status]}</option>)}
                                                    </select>
                                                </label>
                                                <label>
                                                    Progress message
                                                    <textarea
                                                        maxLength={500}
                                                        rows={2}
                                                        placeholder="Add a note for the customer"
                                                        value={trackingMessageEdits[service._id] || ""}
                                                        onChange={(event) => setTrackingMessageEdits((previous) => ({ ...previous, [service._id]: event.target.value }))}
                                                    />
                                                </label>
                                                <label>
                                                    Estimated completion (optional)
                                                    <input
                                                        type="datetime-local"
                                                        value={trackingEtaEdits[service._id] || ""}
                                                        onChange={(event) => setTrackingEtaEdits((previous) => ({ ...previous, [service._id]: event.target.value }))}
                                                    />
                                                </label>
                                                <button
                                                    className="admin-update-button"
                                                    disabled={updatingId === service._id || !trackingStatusEdits[service._id]}
                                                    onClick={() => handleTrackingUpdate(service)}
                                                >
                                                    {updatingId === service._id ? "Saving…" : "Save tracking update"}
                                                </button>
                                            </div>
                                        ) : (
                                            <p className="admin-tracking-terminal">{service.serviceStatus === "COMPLETED" ? "Tracking complete." : service.serviceStatus === "CANCELLED" ? "This booking is cancelled." : "Confirm the booking with the status control above to start tracking."}</p>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    ) : <p className="admin-no-tracking-history">No bookings are available to track.</p>}
                </section>

            </main>

        </div>
    );
}

export default AdminDashboard;
