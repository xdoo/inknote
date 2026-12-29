import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.INKNOTE_E2E_PORT ?? 18801);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || [8801, 9229].includes(port)) {
  throw new Error('INKNOTE_E2E_PORT muss ein freier Testport zwischen 1024 und 65535 sein (außer 8801 und 9229).');
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'ipad', use: devices['iPad Pro 11'] },
  ],
  webServer: {
    command: `node e2e/server.mjs ${port}`,
    url: baseURL + '/api/config',
    reuseExistingServer: false,
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
