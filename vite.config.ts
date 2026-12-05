import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { serviceWorkerPlugin } from "./scripts/serviceWorker.mjs";

export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorkerPlugin()],
  worker: {
    format: "es",
  },
  build: {
    target: "es2022",
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/cubing")) {
            return "cubing-vendor";
          }
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ["cubing"],
  },
});
