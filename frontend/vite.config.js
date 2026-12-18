import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The proxy means no CORS setup is needed: the browser only talks to :5173.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/media': 'http://127.0.0.1:8000',
    },
  },
})
