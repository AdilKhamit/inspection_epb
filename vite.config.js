import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiPort = process.env.EXECUTOR_PLATFORM_PORT || 8787;
const apiTarget = `http://127.0.0.1:${apiPort}`;
const apiProxy = {
  "/api": apiTarget,
  "/uploads": apiTarget
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5174,
    proxy: apiProxy
  },
  preview: {
    host: "127.0.0.1",
    port: 4174,
    proxy: apiProxy
  }
});
