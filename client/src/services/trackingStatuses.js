export const TRACKING_STAGES = [
    { status: "BOOKING_CONFIRMED", title: "Booking Confirmed", description: "Your service booking has been confirmed." },
    { status: "VEHICLE_RECEIVED", title: "Vehicle Received", description: "Your vehicle has been checked in at the service center." },
    { status: "INSPECTION_COMPLETED", title: "Inspection Completed", description: "The inspection is complete and the required work has been assessed." },
    { status: "REPAIR_IN_PROGRESS", title: "Repair In Progress", description: "Work on your vehicle is underway." },
    { status: "QUALITY_CHECK", title: "Quality Check", description: "The completed work is being checked." },
    { status: "READY_FOR_PICKUP", title: "Ready for Pickup", description: "Your vehicle is ready for collection." },
    { status: "COMPLETED", title: "Service Completed", description: "Your service has been completed." }
];

export const TRACKING_STATUS_TITLES = Object.fromEntries(
    [...TRACKING_STAGES, { status: "CANCELLED", title: "Service Cancelled" }]
        .map(({ status, title }) => [status, title])
);
