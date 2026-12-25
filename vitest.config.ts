import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // Never let tests see the real project's credentials.
    env: { VITE_FIREBASE_API_KEY: 'test', VITE_FIREBASE_PROJECT_ID: 'demo-pokemon-dex', VITE_FIREBASE_DATABASE_ID: '' },
  },
});
