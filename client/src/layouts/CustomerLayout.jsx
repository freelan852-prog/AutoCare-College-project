import { useMemo } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import "./CustomerLayout.css";

function getStoredUser() {
    try {
        return JSON.parse(sessionStorage.getItem("autocare_user") || "null");
    } catch {
        return null;
    }
}

export default function CustomerLayout() {
    const navigate = useNavigate();
    const user = useMemo(getStoredUser, []);
    const firstName = user?.name?.trim()?.split(/\s+/)[0] || "Account";
    const initial = firstName.charAt(0).toUpperCase() || "A";

    const handleLogout = () => {
        sessionStorage.removeItem("autocare_token");
        sessionStorage.removeItem("autocare_user");
        navigate("/login", { replace: true });
    };

    return (
        <div className="customer-shell">
            <a className="skip-link" href="#main-content">Skip to content</a>

            <header className="customer-topbar">
                <NavLink className="customer-brand" to="/dashboard" aria-label="AutoCare home">
                    <span className="customer-brand-mark" aria-hidden="true">A</span>
                    <span className="customer-brand-name">AutoCare</span>
                </NavLink>

                <nav className="customer-navigation" aria-label="Primary navigation">
                    <NavLink to="/dashboard" end>Overview</NavLink>
                    <NavLink to="/vehicles">My vehicles</NavLink>
                    <NavLink to="/book-service">Book service</NavLink>
                    <NavLink to="/service-history">Service history</NavLink>
                </nav>

                <div className="customer-account">
                    <span className="customer-avatar" aria-hidden="true">{initial}</span>
                    <span className="customer-account-name">{firstName}</span>
                    <button type="button" className="customer-logout" onClick={handleLogout}>
                        Sign out
                    </button>
                </div>
            </header>

            <div className="customer-shell-content" id="main-content">
                <Outlet />
            </div>
        </div>
    );
}
