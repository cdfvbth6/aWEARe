/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // The api runs on :8000 during development (MOCK=1 uvicorn main:app --port 8000).
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    environment: 'node',
    passWithNoTests: true,
  },
});
