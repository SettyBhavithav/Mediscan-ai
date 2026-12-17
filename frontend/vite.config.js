import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// /api is forwarded to the FastAPI backend, so the browser never needs CORS locally.
export default defineConfig({
  plugins: [
    react(),
    {
      // link previews need absolute image URLs: set VITE_SITE_URL=https://your-domain when building
      name: 'absolute-og-urls',
      transformIndexHtml(html) {
        // VITE_SITE_URL if set, otherwise Vercel's own production address (a system variable available at build time)
        const auto = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : ''
        const site = (process.env.VITE_SITE_URL || auto).replace(/\/$/, '')
        if (!site) return html
        return html
          .replaceAll('content="/og-image.png"', `content="${site}/og-image.png"`)
          .replace('<meta property="og:type"', `<meta property="og:url" content="${site}/" />\n    <meta property="og:type"`)
      },
    },
  ],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } },
  },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // cache-friendly vendor chunks: three.js only loads with the 3D scene
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/[\\/](three|@react-three)[\\/]/.test(id)) return 'three'
          if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler|zustand|use-sync-external-store)[\\/]/.test(id)) return 'react'
          if (/[\\/](framer-motion|motion-dom|motion-utils|lenis)[\\/]/.test(id)) return 'motion'
        },
      },
    },
  },
})
