import { defineConfig } from 'vitest/config';

// Security-rules tests. Kept out of the default `npm test` run because they need
// the Firestore emulator (a Java process) listening on 127.0.0.1:8080.
//   npm run emulators   # terminal 1
//   npm run test:rules  # terminal 2
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/__tests__/rules.test.ts'],
    // Emulator round-trips are slower than unit tests, and the first call
    // includes loading the ruleset.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Rules tests share one emulator, so run them serially.
    fileParallelism: false,
  },
});
