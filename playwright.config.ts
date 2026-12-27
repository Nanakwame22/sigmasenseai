import { defineConfig, devices } from '@playwright/test';

// Browser tests: they build the real app, serve it, and click through it in
// Chromium. The app talks to a fake Supabase (e2e/fakeSupabase.ts) at
// http://supabase.test, so no secrets are needed and production is never hit.
//
//   npm run test:e2e            run them
//   npx playwright test --ui    watch and debug them
const PORT = 4180;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // PW_CHANNEL=chrome uses the installed Google Chrome instead of
    // Playwright's own Chromium download.
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: {
    command: `npx vite build --outDir .e2e-build --emptyOutDir && npx vite preview --outDir .e2e-build --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      VITE_PUBLIC_SUPABASE_URL: 'http://supabase.test',
      VITE_PUBLIC_SUPABASE_ANON_KEY: 'e2e-anon-key',
      VITE_SENTRY_DSN: '',
    },
  },
});
