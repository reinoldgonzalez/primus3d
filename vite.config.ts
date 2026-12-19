import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/primus3d/' : '/',
  build: { chunkSizeWarningLimit: 1500, target: 'es2020' },
  plugins: [VitePWA({
    includeManifestIcons: false,
    registerType: 'autoUpdate',
    manifest: {
      name: 'Primus 3D', short_name: 'Primus 3D', description: 'Design rooms, homes and yards to exact size and show customers in 3D.', categories: ['productivity', 'business'], lang: 'en-US',
      theme_color: '#1f2933', background_color: '#1f2933', display: 'standalone', display_override: ['standalone', 'minimal-ui'], orientation: 'any', id: './', start_url: './', scope: './', launch_handler: { client_mode: 'focus-existing' },
      screenshots: [{ src: 'screenshots/wide-plan.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: 'Draw the plan to exact size on a big screen' }, { src: 'screenshots/wide-3d.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: 'Walk customers through it in 3D' }, { src: 'screenshots/narrow-plan.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: 'Works on your phone too' }],
      icons: [{ src: 'pwa-192.png', sizes: '192x192', type: 'image/png' }, { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' }, { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
      shortcuts: [{ name: 'New project', short_name: 'New', url: './#new', icons: [{ src: 'pwa-192.png', sizes: '192x192' }] }, { name: 'My projects', short_name: 'Projects', url: './#projects', icons: [{ src: 'pwa-192.png', sizes: '192x192' }] }],
    },
    workbox: { globPatterns: ['**/*.{js,css,html,png,svg,mjs,woff2}'], globIgnores: ['splash/**', '**/heic2any*.js', 'tesseract/**', 'ort/**', 'ppocr/**', 'pbr/**', 'mv/**', '**/*.wasm', '**/pdf.worker*', '**/pdf-*.js', '**/html2canvas*'],
      runtimeCaching: [{ urlPattern: /\/assets\/(pdf\.worker|pdf-|jspdf|html2canvas)[^/]*\.m?js$/, handler: 'CacheFirst', options: { cacheName: 'heavy-js', expiration: { maxEntries: 12 } } }, { urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/(tesseract|@tesseract)/, handler: 'CacheFirst', options: { cacheName: 'ocr', expiration: { maxEntries: 20 } } }, { urlPattern: /\/(tesseract|ppocr|ort)\//, handler: 'CacheFirst', options: { cacheName: 'ocr-local', expiration: { maxEntries: 40 } } }, { urlPattern: /\/(pbr|mv)\//, handler: 'CacheFirst', options: { cacheName: 'pbr', expiration: { maxEntries: 60 } } }, { urlPattern: /\/splash\/.*\.png$/, handler: 'CacheFirst', options: { cacheName: 'splash' } }], maximumFileSizeToCacheInBytes: 6 * 1024 * 1024, navigateFallback: 'index.html' },
  })],
  server: { host: '0.0.0.0', port: 5180 }, preview: { host: '0.0.0.0', port: 5181 },
});
