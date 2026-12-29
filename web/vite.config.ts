import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// BASE_PATH is set by the GitHub Pages workflow (e.g. /auto-job-apply/).
export default defineConfig({
  base: process.env.BASE_PATH ?? "./",
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
});
