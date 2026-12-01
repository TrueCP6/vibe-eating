import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE_PATH lets the same build serve from a sub-path (e.g. GitHub Pages "/vibe-eating/").
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from src/pwa.ts so the app can reload itself onto new versions.
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Vibe Eating',
        short_name: 'Vibe Eating',
        description: 'Recipes for my diet, costed against Checkers, Pick n Pay and Woolworths prices.',
        theme_color: '#1f7a4d',
        background_color: '#f6f5f1',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // New versions take over open pages immediately (src/pwa.ts then reloads them).
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // Prices change weekly: try the network first, fall back to the cached copy offline.
        runtimeCaching: [
          // The solver's WebAssembly (~3.5 MB) is cached on first use rather than precached.
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'solver-wasm' },
          },
          {
            urlPattern: ({ url }) => url.pathname.endsWith('/data/prices.json') || url.pathname.endsWith('/data/history.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'price-data', networkTimeoutSeconds: 5 },
          },
        ],
      },
    }),
  ],
});
