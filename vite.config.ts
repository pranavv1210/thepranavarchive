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
      includeAssets: [
        'brand-mark.svg', 'brand-mark-light.svg', 'favicon.svg', 'pwa-maskable.svg', 'favicon.ico',
        'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png',
        'pwa-192.png', 'pwa-512.png', 'pwa-maskable-512.png', 'images/*.webp',
      ],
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
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,webp,woff2}'],
        globIgnores: [
          '**/vendor/litert/**',
          '**/assets/recognition.worker-*.js',
          '**/assets/ort-wasm-*.wasm',
        ],
        runtimeCaching: [{
          urlPattern: /\.wasm$/,
          handler: 'CacheFirst',
          options: {
            cacheName: 'archive-local-model-runtime',
            cacheableResponse: { statuses: [0, 200] },
            expiration: { maxEntries: 1, maxAgeSeconds: 2_592_000 },
          },
        }],
      },
    }),
  ],
  define: { __VERCEL_BUILD__: JSON.stringify(process.env.VERCEL === '1') },
})
