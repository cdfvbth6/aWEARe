/// <reference types="vitest/config" />
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dev:phone` serves HTTPS on the local network (self-signed certificate): camera and mic only
// work over HTTPS, and the phone reaches the api through the same proxy.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'phone' ? [react(), basicSsl()] : [react()],
  server: {
    // The api runs on :8000 during development (MOCK=1 uvicorn main:app --port 8000).
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    environment: 'node',
    passWithNoTests: true,
  },
}));
