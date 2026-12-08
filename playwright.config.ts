import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run start --workspace=server',
    url: 'http://localhost:4000/api/v1/health',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
