import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { buildProvenancePlugin } from './scripts/lib/buildProvenance.mjs'

// https://vitejs.dev/config/
export default defineConfig({
  // Relative asset paths so the build works when served from a sub-path
  // (e.g. Catalyst serves the web client under /app/).
  base: './',
  plugins: [react(), buildProvenancePlugin(fileURLToPath(new URL('.', import.meta.url)))],
  server: {
    // Honor the port assigned by the preview harness (PORT env); fall back to Vite's default.
    port: Number(process.env.PORT) || 5173,
  },
})
