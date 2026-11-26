import { defineConfig } from 'vitest/config';

// GitHub Pages serves the app from /<repo>/. The workflow passes BASE_PATH;
// local dev and preview use the site root (AGENTS.md section 11).
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
