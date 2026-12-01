/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The desktop app loads this dev server (tauri.conf.json `devUrl`) during
// development; `pnpm build` writes `dist/` for release builds.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    // The web view is a recent WebKit; no legacy transpiling needed.
    target: "safari17",
    sourcemap: true,
  },
  // Web sketches run in a module worker (src/web/sketch-worker.ts) that
  // imports the sketch with a dynamic import().
  worker: {
    format: "es",
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
  },
});
