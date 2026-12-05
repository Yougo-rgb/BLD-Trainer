import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { serviceWorkerPlugin } from "./scripts/serviceWorker.mjs";

export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorkerPlugin()],
  worker: { format: "es" },
  build: { target: "es2022" },
  optimizeDeps: { exclude: ["cubing"] },
});
