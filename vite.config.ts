/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/ — options adaptées à Tauri (https://v2.tauri.app/start/frontend/vite/)
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],
  // Ne pas masquer les erreurs Rust.
  clearScreen: false,
  server: {
    // Tauri attend un port fixe.
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    // WebView2 est basé sur Chromium récent.
    target: "chrome120",
    sourcemap: false,
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "node",
  },
}));
