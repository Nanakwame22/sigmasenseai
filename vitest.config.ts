import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// Unit tests only: no browser, no network, no database. The app's Vite config
// (React plugin, auto-imports) is not needed for these.
export default defineConfig({
  resolve: { alias: { '@': resolve(__dirname, './src') } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
  },
});
