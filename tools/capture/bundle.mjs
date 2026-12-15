import { resolve } from 'node:path';
import { build } from 'vite';

const [tree, outDir] = process.argv.slice(2).map((path) => resolve(path));
await build({
  configFile: false,
  root: tree,
  base: './',
  build: {
    outDir,
    target: 'es2022',
    lib: {
      entry: resolve(tree, 'src/js/A.js'),
      formats: ['es'],
      fileName: () => 'aladin.js',
    },
  },
});
