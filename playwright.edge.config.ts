import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const webServers = Array.isArray(base.webServer)
  ? base.webServer
  : [base.webServer];

export default defineConfig({
  ...base,
  projects: [
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge' } },
  ],
  webServer: webServers
    .filter((server) => server !== undefined)
    .map((server) => ({ ...server, reuseExistingServer: !process.env.CI })),
});
