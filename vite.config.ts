import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { licences } from './scripts/licences';

function buildId(): string {
  const sha = process.env.GITHUB_SHA?.slice(0, 7)
    ?? (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; } })();
  const t = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return `${sha} ${t}Z`;
}

// GitHub Pages serves the site under /project-aural/.
const base = process.env.AURAL_BASE ?? '/project-aural/';

export default defineConfig({
  base,
  define: {
    __BUILD_ID__: JSON.stringify(buildId()),
    // the tests reach into the game (window.__aural); what goes live has no such handle
    __TESTING__: JSON.stringify(!!process.env.AURAL_TEST_PAGE || !process.argv.includes('build')),
    // the sharp textures' own fingerprint goes in their address, so a phone never keeps an older set
    __SHARP_V__: JSON.stringify(createHash('sha256').update(readFileSync('public/world/hi-albedo.webp')).update(readFileSync('public/world/hi-mask.webp')).digest('hex').slice(0, 10)),
  },
  // the bake worker loads its map like the page does (a dynamic import), so it builds as an ES module
  worker: { format: 'es' },
  build: {
    target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 900,
    rollupOptions: {
      // the connection test is its own small page, for the browser tests alone: what goes live is built without it
      input: { main: 'index.html', ...(process.env.AURAL_TEST_PAGE ? { nettest: 'net-test.html' } : {}) },
      // each map is its own small chunk under maps/, fetched when it is picked (src/sim/mapList.ts)
      output: { chunkFileNames: (c) => (c.facadeModuleId && /\/src\/sim\/maps\//.test(c.facadeModuleId) ? 'maps/[name]-[hash].js' : 'assets/[name]-[hash].js') },
    },
  },
  plugins: [
    { name: 'licences', apply: 'build', generateBundle() { (this as any).emitFile({ type: 'asset', fileName: 'licences.txt', source: licences() }); } },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // src/platform/offline.ts does it
      includeAssets: ['icons/riff-180.png'],
      manifest: {
        name: 'Aural',
        short_name: 'Aural',
        description: 'A tactical shooter that plays right in your browser, with friends or offline against bots',
        display: 'standalone',
        // Android leaves its status bar out; iPhones don't read this line and go by the one above
        display_override: ['fullscreen', 'standalone'],
        orientation: 'landscape',
        background_color: '#07060f',
        theme_color: '#0b0e14',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/riff-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/riff-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/riff-mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The whole game, every map included, is saved in one go, so with no internet all of it plays or (on a phone
        // that never finished saving) none of it does. A file missing here is a game that can't start offline:
        // tests/e2e/offline.spec.ts goes through the build and names it.
        globPatterns: ['**/*.{js,css,html,png,svg,webp,webmanifest,glb,agent,woff2,bin}', 'licences.txt'],
        // Beware 'maps/*/**' here: it also leaves out maps/<name>.js, and without its map the game stops while loading.
        globIgnores: ['icons/*512*'],
        // the sharp textures are asked for with their fingerprint (?v=)
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        // names that carry their content's own hash never need fetching twice
        dontCacheBustURLsMatching: /^(?:assets|maps)\/.+-[\w-]{8}\.\w+$/,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  // whole-match sims run a few seconds here and can pass 5 s on a busy CI runner
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 20000, setupFiles: ['tests/unit/breathe.ts'] },
} as any);
