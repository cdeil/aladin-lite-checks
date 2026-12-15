import { resolve } from 'node:path';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  base: './',
  build: {
    outDir: process.env.ALADIN_CHECKS_BUILD_DIR ?? 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: resolve('index.html'),
        hipsRim: resolve('checks/hips-rim/index.html'),
      },
    },
  },
});
