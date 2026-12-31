import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['archive-mark.svg', 'images/*.webp'],
      manifest: {
        name: 'The Pranav Archive',
        short_name: 'Pranav Archive',
        description: 'A private visual wardrobe archive.',
        theme_color: '#F7F5F0',
        background_color: '#F7F5F0',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/archive-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,webp,woff2}'],
        runtimeCaching: [{
          urlPattern: /\.wasm$/,
          handler: 'CacheFirst',
          options: {
            cacheName: 'archive-local-model-runtime',
            cacheableResponse: { statuses: [0, 200] },
            expiration: { maxEntries: 4, maxAgeSeconds: 31_536_000 },
          },
        }],
      },
    }),
  ],
  define: { __VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === '1') },
})
