import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [],
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
});
