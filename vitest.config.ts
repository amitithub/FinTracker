import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    // rules.test.ts needs the Firestore emulator (a Java process) and is run
    // separately via vitest.rules.config.ts + `npm run test:rules`.
    exclude: ['**/node_modules/**', '**/dist/**', 'src/__tests__/rules.test.ts'],
  },
});
