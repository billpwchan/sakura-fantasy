import { defineConfig } from 'vite';
import { joya } from './src/joya/page.js';
export default defineConfig({
  base: './',
  plugins: [joya()],
  server: { host: '127.0.0.1', port: 5190 },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
});
