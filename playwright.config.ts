import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:4322', trace: 'retain-on-failure' },
  projects: ['chromium', 'firefox', 'webkit'].map((browserName) => ({
    name: browserName,
    use: { browserName: browserName as 'chromium' | 'firefox' | 'webkit' },
  })),
  webServer: [
    {
      command: 'node scripts/e2e-server.mjs fixture',
      url: 'http://127.0.0.1:4322',
      timeout: 120000,
    },
    {
      command: 'node scripts/e2e-server.mjs production',
      url: 'http://127.0.0.1:4321',
      timeout: 120000,
    },
  ],
});
