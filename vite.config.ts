/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        d20: resolve(__dirname, 'dice/d20/index.html'),
        '2d6': resolve(__dirname, 'dice/2d6/index.html'),
        '4d6': resolve(__dirname, 'dice/4d6-drop-lowest/index.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
