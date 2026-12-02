import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages: https://<user>.github.io/<repo>/ → VITE_BASE=/<repo>/
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE ?? './',
  test: { environment: 'node' },
} as any);
