import { defineConfig, devices } from '@playwright/test';

// WebKit is the closest engine to iOS Safari that runs in CI. It is not an iPhone:
// it renders with a software GPU, so frame times here are a sanity check only.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173/project-aural/',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173/project-aural/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'webkit-iphone', use: { ...devices['iPhone 15 Pro landscape'] } },
  ],
});
