import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'check-pages',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/  <!-- check-(header|footer) -->/g, (_, part) =>
          readFileSync(resolve(`assets/check-${part}.html`), 'utf8').trimEnd());
      },
    },
  }],
  build: {
    outDir: process.env.ALADIN_CHECKS_BUILD_DIR ?? 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: resolve('index.html'),
        pixelRays: resolve('checks/pixel-rays/index.html'),
        gridZoom: resolve('checks/grid-zoom/index.html'),
        wcsExport: resolve('checks/wcs-export/index.html'),
        renderCost: resolve('checks/render-cost/index.html'),
        projectionMesh: resolve('checks/projection-mesh/index.html'),
        cubeFrames: resolve('checks/cube-frames/index.html'),
        tileFallback: resolve('checks/tile-fallback/index.html'),
        spectralLabels: resolve('checks/spectral-labels/index.html'),
        trimmedCube: resolve('checks/trimmed-cube/index.html'),
        hipsRim: resolve('checks/hips-rim/index.html'),
      },
    },
  },
});
