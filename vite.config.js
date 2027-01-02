import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aboutData, homeHtml, howPage } from './src/about.js';

// Unique id per build. The app compares it with /version.json to spot a newer deploy while open.
const BUILD_ID = Date.now().toString(36);

const versionFile = () => ({
  name: 'splitbox-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
  },
});

// What search engines read without running the app (src/about.js)
const words = (login) => ({
  name: 'splitbox-words',
  transformIndexHtml: (html) => html
    .replace('<div id="root">', () => `<div id="root">${homeHtml()}`)
    .replace('</head>', () => `  <script type="application/ld+json">${aboutData(html.match(/name="description" content="([^"]+)"/)[1])}</script>\n  </head>`),
  // /how-it-works is the same app, but search engines get its own page (firebase.json)
  writeBundle({ dir }) { writeFileSync(join(dir, 'how-it-works.html'), howPage(readFileSync(join(dir, 'index.html'), 'utf8'), login)); },
});

// The test site: easy to tell from the real one, and not in search engines
const testSite = () => ({
  name: 'splitbox-test-site',
  transformIndexHtml: (html) => html.replace('<title>', '<title>TEST: ')
    .replace('</head>', '<meta name="robots" content="noindex, nofollow" />\n  </head>'),
});

export default defineConfig(({ mode }) => ({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { assetsInlineLimit: 0 }, // the CSP blocks fonts embedded in the CSS as data: URLs
  plugins: [
    react(),
    versionFile(),
    words(Boolean(loadEnv(mode, process.cwd()).VITE_GOOGLE_CLIENT_ID)),
    mode === 'staging' && testSite(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectRegister: false, // registered in src/components/Pwa.jsx
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      includeManifestIcons: false, // the big ones are only for installing; don't download them for everyone
      manifest: {
        id: '/',
        name: mode === 'staging' ? 'Splitbox Test' : 'Splitbox — split trip expenses',
        short_name: mode === 'staging' ? 'Split Test' : 'Splitbox',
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
        globPatterns: ['**/*.{js,css,svg,png,webp,webmanifest,woff2}'],
        globIgnores: ['sw.js', 'version.json', 'icons/*-512.png', '**/thing-{cloud,coin,hotel_lit,hub,jet,moon,sun}-*.webp'], // the last ones are only for the small world (computers)
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
}));
