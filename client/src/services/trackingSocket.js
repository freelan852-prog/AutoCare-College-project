import { io } from "socket.io-client";

let trackingSocket;

function getSocketOrigin() {
    const configuredSocketUrl = import.meta.env.VITE_SOCKET_URL;
    if (configuredSocketUrl) return configuredSocketUrl;

    const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
    return new URL(apiUrl, window.location.origin).origin;
}

export function getTrackingSocket() {
    if (!trackingSocket) {
        trackingSocket = io(getSocketOrigin(), {
            autoConnect: false,
            auth: (callback) => callback({ token: sessionStorage.getItem("autocare_token") || "" })
        });
    }
    return trackingSocket;
}
