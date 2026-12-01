import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run the interface in a browser against the mocked core
// (src/core/mock.ts); the real core is tested in Rust.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  projects: [
    // The installed Google Chrome, so no browser download is needed.
    // WebKit (the desktop web view's engine) can be added once Playwright's
    // WebKit build is installed: `pnpm exec playwright install webkit`.
    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } },
    },
  ],
  // Vite allows one dev server per project, so reuse a running `pnpm dev`
  // (outside CI) or start one on the same port.
  webServer: {
    command: "pnpm exec vite --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
  },
});
