/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dev:phone` serves HTTPS on the local network (self-signed certificate): camera and mic only
// work over HTTPS, and the phone reaches the api through the same proxy.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'phone' ? [react(), basicSsl()] : [react()],
  server: {
    // The api runs on :8000 during development (python scripts/dev.py starts both).
    proxy: { '/api': 'http://localhost:8000' },
    // A Cloudflare quick tunnel gives the phone a real HTTPS address for this computer (PHONE.md, way 3).
    allowedHosts: ['.trycloudflare.com'],
  },
  test: {
    environment: 'node',
    passWithNoTests: true,
  },
}));
