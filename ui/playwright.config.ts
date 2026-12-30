import { defineConfig, devices } from '@playwright/test';

const PORT = 1430;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Safari'],
    // The engine that macOS uses for the app
    browserName: 'webkit',
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1300, height: 760 },
    trace: 'retain-on-failure',
  },
  webServer: {
    // A build does not conflict with `yarn tauri dev`, which can stay open
    command: `vite build --outDir dist-test && vite preview --outDir dist-test --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
