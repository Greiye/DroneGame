import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' }, // the ward bake worker (src/world/bake) is a module worker
  server: { host: true },
});
