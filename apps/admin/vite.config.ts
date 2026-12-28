import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Built into the Worker's static files, so the dashboard and the API share one address and need no CORS.
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  build: {
    outDir: '../../services/api/cloudflare/public/admin',
    emptyOutDir: true,
    // The page's Content-Security-Policy allows files from this address only, so nothing may be inlined.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  server: {
    port: 5174,
    // The stickers and Rodo are drawn from the mobile app's shapes.
    fs: { allow: ['..'] },
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8080' },
  },
  test: { environment: 'jsdom' },
});
