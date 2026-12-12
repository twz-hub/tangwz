import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  timeout: 60000,
  // Include server startup and teardown in the suite budget; individual tests
  // retain their own deadlines and both projects still run without retries.
  globalTimeout: 20 * 60 * 1000,
  workers: 1,
  retries: 0,
  outputDir: 'output/browser',
  reporter: [['list'], ['json', { outputFile: 'output/browser-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    actionTimeout: 15000,
    navigationTimeout: 30000,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', viewport: { width: 375, height: 812 } } },
  ],
  webServer: [
    { command: 'npm run dev:api', url: 'http://127.0.0.1:8787/api/status', reuseExistingServer: !process.env.CI, timeout: 60000 },
    {
      command: 'npm run dev', url: 'http://127.0.0.1:5173',
      // Do not inherit a production .env API URL during local reproduction.
      env: { VITE_API_BASE: 'http://127.0.0.1:8787' },
      reuseExistingServer: !process.env.CI, timeout: 60000,
    },
  ],
})
