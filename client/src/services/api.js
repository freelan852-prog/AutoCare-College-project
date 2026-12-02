import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
    timeout: 15000
});

// Automatically attach JWT
api.interceptors.request.use((config) => {
    const token = sessionStorage.getItem("autocare_token");

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

export default api;