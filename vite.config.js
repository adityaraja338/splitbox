import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Unique id per build. The app compares it with /version.json to spot a newer deploy while open.
const BUILD_ID = Date.now().toString(36);

const versionFile = () => ({
  name: 'splitbox-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
  },
});

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { assetsInlineLimit: 0 }, // the CSP blocks fonts embedded in the CSS as data: URLs
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectRegister: false, // registered in src/components/Pwa.jsx
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Splitbox — split trip expenses',
        short_name: 'Splitbox',
        description: 'Split trip expenses with friends. Free, no sign-up — just share the link.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // No `orientation`: the installed app follows the phone's own auto-rotate setting
        background_color: '#0a0c0f',
        // No theme colour: Chrome on Android would paint the phone's navigation bar with it (it was
        // green). The status bar follows <meta name="theme-color"> in index.html, light and dark.
        // Written out, because the plugin adds its own colour when the key is missing
        theme_color: undefined,
        categories: ['finance', 'travel', 'utilities'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        // The HTML page is NOT precached: it's fetched fresh (network-first) by the service worker.
        globPatterns: ['**/*.{js,css,svg,png,webmanifest,woff2}'],
        globIgnores: ['sw.js', 'version.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
