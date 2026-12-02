import { TRACKING_STAGES } from "../services/trackingStatuses";

function formatDate(value) {
    if (!value) return "History unavailable";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "History unavailable";
    return date.toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
}

function ServiceTrackingTimeline({ tracking }) {
    const history = tracking?.statusHistory || [];
    const currentStatus = tracking?.serviceStatus || null;
    const stageForDisplay = currentStatus === "CANCELLED"
        ? [...history].reverse().find((entry) => entry.status !== "CANCELLED")?.status || null
        : currentStatus;
    const currentIndex = TRACKING_STAGES.findIndex((stage) => stage.status === stageForDisplay);
    const historyByStatus = new Map(history.map((entry) => [entry.status, entry]));

    return (
        <div className="tracking-timeline" aria-label="Service progress timeline">
            {currentStatus === "CANCELLED" && (
                <div className="tracking-cancelled-banner">
                    <strong>Service cancelled</strong>
                    <span>{historyByStatus.get("CANCELLED")?.message || "This booking has been cancelled."}</span>
                </div>
            )}
            {TRACKING_STAGES.map((stage, index) => {
                const entry = historyByStatus.get(stage.status);
                const completed = currentIndex >= 0 && index < currentIndex || stage.status === "COMPLETED" && currentStatus === "COMPLETED";
                const active = stageForDisplay === stage.status && !["COMPLETED", "CANCELLED"].includes(currentStatus);
                const interrupted = currentStatus === "CANCELLED" && stageForDisplay === stage.status;
                const state = completed ? "complete" : interrupted ? "interrupted" : active ? "active" : "pending";
                const title = entry?.message || stage.description;

                return (
                    <div className={`tracking-timeline-step ${state}`} key={stage.status}>
                        <div className="tracking-step-marker" aria-hidden="true">{completed ? "✓" : index + 1}</div>
                        <div className="tracking-step-content">
                            <div className="tracking-step-heading">
                                <h4>{stage.title}</h4>
                                {active && <span className="tracking-active-label">Current stage</span>}
                                {interrupted && <span className="tracking-interrupted-label">Stopped here</span>}
                            </div>
                            <p>{title}</p>
                            <time>{entry ? formatDate(entry.updatedAt) : completed ? "Earlier stage; timestamp not recorded" : "Not started"}</time>
                        </div>
                    </div>
                );
            })}
            {!currentStatus && (
                <p className="tracking-awaiting-confirmation">Awaiting administrator confirmation. Live service tracking will begin when the booking is confirmed.</p>
            )}
        </div>
    );
}

export default ServiceTrackingTimeline;
