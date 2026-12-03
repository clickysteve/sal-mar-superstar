// Vite, as in the other Slop Factory applications. The app lives in web/; the build is a
// static folder (dist/) with relative paths, so it runs from any directory or host.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  base: './',
  publicDir: false,
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { port: 5244, strictPort: false },
  preview: { port: 5245 },
});
