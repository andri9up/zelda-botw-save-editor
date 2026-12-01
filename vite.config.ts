/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site from /<repo>/.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/zelda-botw-save-editor/',
  plugins: [react()],
  // The editor chunk holds the game-data tables and item descriptions (~150 KB gzipped); expected.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 30000,
  },
})
