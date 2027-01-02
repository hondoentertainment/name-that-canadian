const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4310',
    serviceWorkers: 'block',
    // Set CHROME_PATH to use an installed Chrome instead of Playwright's download.
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /solo\.spec\.js/ }
  ],
  webServer: [
    { command: 'npx serve -L -l 4310 .', port: 4310, reuseExistingServer: !process.env.CI },
    // Stands in for PeerJS's public introduction server.
    { command: 'npx peerjs --port 4311 --host 127.0.0.1', port: 4311, reuseExistingServer: !process.env.CI }
  ]
});
