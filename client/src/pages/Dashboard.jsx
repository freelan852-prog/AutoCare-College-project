import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";
import "./Dashboard.css";

function Dashboard() {
    const navigate = useNavigate();

    const [user, setUser] = useState(null);
    const [vehicles, setVehicles] = useState([]);
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [paymentLoadingId, setPaymentLoadingId] = useState("");

    useEffect(() => {
        try {
            const savedUser = sessionStorage.getItem("autocare_user");

            if (!savedUser) {
                navigate("/login", { replace: true });
                return;
            }

            setUser(JSON.parse(savedUser));
        } catch {
            sessionStorage.clear();
            navigate("/login", { replace: true });
        }

        const fetchDashboard = async () => {
            const results = await Promise.allSettled([
                api.get("/vehicles"),
                api.get("/services")
            ]);

            const [vehicleResult, serviceResult] = results;

            const unauthorized = [vehicleResult, serviceResult].some(
                result =>
                    result.status === "rejected" &&
                    result.reason?.response?.status === 401
            );

            if (unauthorized) {
                sessionStorage.clear();
                navigate("/login", { replace: true });
                return;
            }

            if (vehicleResult.status === "fulfilled") {
                const data = vehicleResult.value.data;

                setVehicles(
                    Array.isArray(data) ? data : data.vehicles || []
                );
            }

            if (serviceResult.status === "fulfilled") {
                const data = serviceResult.value.data;

                setServices(
                    Array.isArray(data) ? data : data.services || []
                );
            }

            if (
                vehicleResult.status === "rejected" ||
                serviceResult.status === "rejected"
            ) {
                setError("Some dashboard information could not be loaded.");
            }

            setLoading(false);
        };

        fetchDashboard();
    }, [navigate]);

    const activeServices = services.filter(service =>
        ["pending", "confirmed", "in progress"].includes(
            service.status?.toLowerCase()
        )
    );

    const completedServices = services.filter(
        service => service.status === "Completed"
    );

    const payForService = async (serviceId) => {
        setError("");
        setPaymentLoadingId(serviceId);
        try {
            const response = await api.post("/payments/create-checkout-session", { serviceId });
            if (response.data?.url) window.location.assign(response.data.url);
            else if (response.data?.paid) window.location.reload();
            else throw new Error("Secure checkout could not be started.");
        } catch (requestError) {
            setError(requestError.response?.data?.message || requestError.message || "Could not start payment.");
        } finally {
            setPaymentLoadingId("");
        }
    };

    const formatDate = (date) => {
        if (!date) return "Not scheduled";

        return new Date(date).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    };

    if (loading) {
        return <div className="dashboard-loading">Loading AutoCare...</div>;
    }

    return (
        <div className="dashboard-layout">
            <main className="dashboard-main">

                <header className="dashboard-header">
                    <div className="dashboard-page-title">
                        <span className="dashboard-page-eyebrow">OWNER PORTAL</span>
                        <h1>Dashboard</h1>
                        <p>Your garage and service activity at a glance.</p>
                    </div>
                </header>

                <section className="dashboard-welcome-card" aria-labelledby="dashboard-welcome-heading">
                    <div className="dashboard-welcome-copy">
                        <span className="dashboard-welcome-eyebrow">YOUR AUTOCARE GARAGE</span>
                        <h2 id="dashboard-welcome-heading">Welcome back, {user?.name?.split(" ")[0] || "there"}</h2>
                        <p>Keep your vehicles in great shape. Book service or manage your garage anytime.</p>
                    </div>
                    <div className="dashboard-actions">
                        <Link to="/book-service"><span aria-hidden="true">+</span> Book a service</Link>
                        <Link to="/vehicles"><span aria-hidden="true">+</span> Add a vehicle</Link>
                    </div>
                    <div className="dashboard-welcome-orbit" aria-hidden="true" />
                </section>

                {error && (
                    <div className="dashboard-error">{error}</div>
                )}

                {/* OVERVIEW */}
                <section id="overview">

                    <div className="section-heading">
                        <span className="section-kicker">AT A GLANCE</span>
                        <h2>Your overview</h2>
                        <p>A quick summary of your vehicles and service bookings.</p>
                    </div>

                    <div className="stats-grid">

                        <div className="stat-card">
                            <div className="stat-card-heading">
                                <span>Total vehicles</span>
                                <span className="stat-icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none"><path d="M4 14.5 5.5 9h13l1.5 5.5v4h-2v-2H6.5v2h-2v-4Z" /><path d="m7 9 1.2-3h7.6L17 9M6 13h2m8 0h2" /></svg>
                                </span>
                            </div>
                            <strong className="stat-card-value">{vehicles.length}</strong>
                            <p>Registered vehicles</p>
                        </div>

                        <div className="stat-card">
                            <div className="stat-card-heading">
                                <span>Active services</span>
                                <span className="stat-icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none"><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12m0-12.72-2.12 2.12m-8.48 8.48-2.12 2.12" /><circle cx="12" cy="12" r="5" /></svg>
                                </span>
                            </div>
                            <strong className="stat-card-value">{activeServices.length}</strong>
                            <p>Ongoing bookings</p>
                        </div>

                        <div className="stat-card">
                            <div className="stat-card-heading">
                                <span>Completed services</span>
                                <span className="stat-icon" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12 2.3 2.3 4.8-5" /></svg>
                                </span>
                            </div>
                            <strong className="stat-card-value">{completedServices.length}</strong>
                            <p>Successfully completed</p>
                        </div>

                    </div>

                </section>

                {/* VEHICLES */}
                <section id="vehicles" className="dashboard-section">

                    <div className="section-heading section-heading-row">
                        <div>
                            <span className="section-kicker">YOUR GARAGE</span>
                            <h2>My vehicles</h2>
                            <p>Your registered vehicles and details.</p>
                        </div>
                        <Link className="section-link" to="/vehicles">Manage vehicles <span aria-hidden="true">→</span></Link>
                    </div>

                    <div className="vehicle-grid">

                        {vehicles.length > 0 ? (
                            vehicles.map(vehicle => (
                                <div className="vehicle-card" key={vehicle._id}>

                                    <div className="vehicle-icon">🚘</div>

                                    <h3>{vehicle.brand} {vehicle.model}</h3>

                                    <div className="vehicle-registration">
                                        <span>Registration number</span>
                                        <strong>{vehicle.registrationNumber || "Unavailable"}</strong>
                                    </div>

                                    <div className="vehicle-details">
                                        <span className="vehicle-fuel-tag">{vehicle.fuelType || "Fuel unavailable"}</span>
                                        <span className="vehicle-year"><small>Model year</small><strong>{vehicle.manufacturingYear || "—"}</strong></span>
                                    </div>

                                </div>
                            ))
                        ) : (
                            <p className="empty-state">
                                No vehicles registered yet.
                            </p>
                        )}

                    </div>

                </section>

                {/* SERVICES */}
                <section id="services" className="dashboard-section">

                    <div className="section-heading section-heading-row">
                        <div>
                            <span className="section-kicker">MAINTENANCE</span>
                            <h2>Recent services</h2>
                            <p>Your latest service bookings and progress.</p>
                        </div>
                        <Link className="section-link" to="/service-history">View service history <span aria-hidden="true">→</span></Link>
                    </div>

                    <div className="service-table-wrapper">

                        <table className="service-table">

                            <thead>
                                <tr>
                                    <th scope="col">Vehicle</th>
                                    <th scope="col">Service</th>
                                    <th scope="col">Date</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Cost</th>
                                    <th scope="col">Payment</th>
                                    <th scope="col">Tracking</th>
                                </tr>
                            </thead>

                            <tbody>

                                {services.length > 0 ? (
                                    services.map(service => (
                                        <tr key={service._id}>

                                            <td>
                                                {service.vehicle?.brand || "Vehicle"}
                                                {" "}
                                                {service.vehicle?.model || ""}
                                            </td>

                                            <td>{service.serviceType}</td>

                                            <td>
                                                {formatDate(
                                                    service.appointmentDate ||
                                                    service.serviceDate
                                                )}
                                            </td>

                                            <td>
                                                <span className={`status-badge ${service.status?.toLowerCase().replaceAll(" ", "-")}`}>
                                                    {service.status}
                                                </span>
                                            </td>

                                            <td>
                                                ₹{Number(service.cost ?? service.estimatedCost ?? 0).toLocaleString("en-IN")}
                                            </td>

                                            <td>
                                                <strong>{(service.paymentStatus || "unpaid").toUpperCase()}</strong>
                                                {service.payment?.paidAt && <small>Paid {formatDate(service.payment.paidAt)}</small>}
                                                {service.paymentStatus?.toLowerCase() !== "paid" && service.status !== "Cancelled" && Number(service.cost || 0) > 0 && (
                                                    <button type="button" onClick={() => payForService(service._id)} disabled={paymentLoadingId === service._id}>
                                                        {paymentLoadingId === service._id ? "Opening checkout…" : "Pay now"}
                                                    </button>
                                                )}
                                            </td>

                                            <td>
                                                <Link className="dashboard-track-link" to={`/services/${service._id}/tracking`}>
                                                    Track progress <span aria-hidden="true">→</span>
                                                </Link>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan="7">
                                            No service records available.
                                        </td>
                                    </tr>
                                )}

                            </tbody>

                        </table>

                    </div>

                </section>

            </main>

        </div>
    );
}

export default Dashboard;
