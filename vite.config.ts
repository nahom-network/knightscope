import path from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Local dev/preview uses a combined Worker+assets config; production builds use the API-only wrangler.jsonc.
const useLocalWorker = process.env.KNIGHTSCOPE_LOCAL === '1';

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(useLocalWorker ? [cloudflare({ configPath: 'wrangler.local.jsonc' })] : [])],
  build: {
    // Production build is a completely static SPA for Cloudflare Pages.
    // The API Worker is bundled and deployed separately by Wrangler from wrangler.jsonc.
    outDir: 'dist/client',
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  },
  preview: {
    port: 4173,
    host: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  },
});
