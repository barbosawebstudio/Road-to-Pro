import { defineConfig } from '@playwright/test';
const port = 4317;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: 'client/tests', testMatch: '**/*.pw.ts', workers: 1, reporter: 'list',
  use: { baseURL, headless: true, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 960 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } },
  ],
  webServer: [port, port + 1].map(testPort => ({
    command: testPort === port ? 'node dist-server/index.mjs' : 'node --import tsx --import ./server/tests/fixtures/preload-coach.ts dist-server/index.mjs',
    url: `http://127.0.0.1:${testPort}/api/config`, reuseExistingServer: false,
    env: { PORT: String(testPort), NODE_ENV: 'test', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '',
      SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '', OPENAI_API_KEY: testPort === port ? '' : 'playwright-fixture' } })),
});
