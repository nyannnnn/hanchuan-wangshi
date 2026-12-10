import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const THEME = '#1a1a2e'; // near-black blue from STYLE.md section 7

export default defineConfig({
  base: './',
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) }, // shown next to 检查更新 in 设置 // relative paths: works from any subpath (GitHub Pages, Cloudflare Pages)
  build: {
    outDir: 'dist',
    target: 'es2022',
    assetsInlineLimit: 0, // never inline art as data URIs; keep real files for the cache
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      workbox: {
        // precache every build output (code, art, audio, fonts)
        globPatterns: ['**/*.{js,css,html,png,jpg,webp,svg,ico,json,webmanifest,mp3,m4a,ogg,woff,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      manifest: {
        id: './',
        name: '寒川往事',
        short_name: '寒川往事',
        lang: 'zh-CN',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: THEME,
        background_color: THEME,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
