import { defineConfig } from 'vitest/config';

/** Needs a Firestore emulator at FIRESTORE_EMULATOR_HOST; see README. */
export default defineConfig({
  test: { environment: 'node', include: ['rules-test/**/*.test.ts'], testTimeout: 15000 },
});
