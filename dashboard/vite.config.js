import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: 'https://storage.googleapis.com/etl-dashboard-gen-lang-client-0842380904/',  // Full URL for GCS deployment
  server: {
    port: 3001,
    host: '0.0.0.0',  // Listen on all interfaces
    strictPort: false,
    cors: true
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
})
