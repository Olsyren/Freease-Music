import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

// Saat pengembangan, /api & /voice diteruskan ke server Node (npm run dev di folder server).
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': versi baru menunggu sampai aman dipasang (lihat main.tsx), tidak memutus lagu.
      registerType: 'prompt',
      includeAssets: ['logo.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Freease',
        short_name: 'Freease',
        description: 'Musik, video, anime, donghua, dan komik tanpa iklan.',
        lang: 'id',
        theme_color: '#071320',
        background_color: '#071320',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['/sw-alih.js'],
        globIgnores: ['**/node_modules/**/*', 'sw-alih.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/voice\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Huruf isi ikut disimpan di awal; huruf judul tema lain diambil saat temanya dipakai, lalu tersimpan.
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/plus-jakarta-sans-latin-wght-normal-*.woff2', '**/mona-sans-latin-wdth-normal-*.woff2'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: { cacheName: 'huruf', expiration: { maxEntries: 40 } },
          },
          {
            urlPattern: ({ url }) => url.hostname.endsWith('ytimg.com') || url.hostname.endsWith('ggpht.com') || url.hostname.endsWith('googleusercontent.com'),
            handler: 'CacheFirst',
            options: { cacheName: 'artwork', expiration: { maxEntries: 600, maxAgeSeconds: 30 * 86400 } },
          },
          {
            // Freease Stream: sampul anime & gambar komik (lewat proxy server) — cepat saat dibuka lagi.
            urlPattern: ({ url }) => url.pathname === '/api/fs/img' || url.hostname.endsWith('animekompi.sbs'),
            handler: 'CacheFirst',
            options: { cacheName: 'stream-img', expiration: { maxEntries: 1500, maxAgeSeconds: 14 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: { '/api': 'http://localhost:8080', '/voice': 'http://localhost:8080' },
  },
  test: { environment: 'node' },
});
