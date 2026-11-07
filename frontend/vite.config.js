import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server proxies /api to the Spring Boot backend, so the browser only ever talks to one origin.
// That keeps the HttpOnly auth cookies and the XSRF-TOKEN cookie first-party and avoids CORS in development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174, // 5173 is left free for other local projects
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:8085', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: false,
    // Form tests type character by character; on a busy machine a few of them pass 5 s without anything being wrong.
    testTimeout: 20000,
  },
})
