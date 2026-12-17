import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@tfc/core': fileURLToPath(new URL('../../packages/core/src', import.meta.url)),
    },
  },
  build: {
    chunkSizeWarningLimit: 1400,
  },
});
