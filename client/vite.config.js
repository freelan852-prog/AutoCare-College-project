import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
    if (mode === "production" && !process.env.VITE_API_URL) {
        throw new Error("VITE_API_URL must be set to the deployed API base URL.");
    }

    return {
        plugins: [react()],
        build: {
            // Route-level imports in App.jsx create separate production chunks.
            // Do not ship development source maps to production.
            sourcemap: false,
            cssCodeSplit: true,
            chunkSizeWarningLimit: 500
        }
    };
});
