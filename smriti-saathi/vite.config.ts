import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // The Firebase SDK is one lazy chunk of about 590 kB, loaded on demand
  build: { chunkSizeWarningLimit: 700 },
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Disabled for the claude.ai preview build, where service workers are blocked
      disable: process.env.NO_PWA === '1',
      registerType: 'autoUpdate',
      manifest: {
        name: 'Smriti Saathi',
        short_name: 'Smriti',
        description: 'Kannada-first memory companion for elders',
        start_url: './',
        display: 'standalone',
        background_color: '#fdfaf4',
        theme_color: '#1f6f54',
        // PNG sizes are what Android needs to offer "Install app"
        // inside the safe zone, so the same images serve as maskable icons too
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
})