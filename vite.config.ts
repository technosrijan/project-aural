import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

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
    // the sharp textures' own fingerprint goes in their address, so a phone never keeps an older set
    __SHARP_V__: JSON.stringify(createHash('sha256').update(readFileSync('public/world/hi-albedo.webp')).update(readFileSync('public/world/hi-mask.webp')).digest('hex').slice(0, 10)),
  },
  // the bake worker loads its map like the page does (a dynamic import), so it builds as an ES module
  worker: { format: 'es' },
  build: {
    target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 900,
    rollupOptions: {
      // the connection test is its own small page (no game code)
      input: { main: 'index.html', nettest: 'net-test.html' },
      // each map is its own small chunk under maps/, fetched when it is picked (src/sim/mapList.ts)
      output: { chunkFileNames: (c) => (c.facadeModuleId && /\/src\/sim\/maps\//.test(c.facadeModuleId) ? 'maps/[name]-[hash].js' : 'assets/[name]-[hash].js') },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/riff-180.png'],
      manifest: {
        name: 'Aural',
        short_name: 'Aural',
        description: 'Original tactical shooter prototype for iPhone',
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
        globPatterns: ['**/*.{js,css,html,png,svg,webp,webmanifest,glb,agent,woff2}'],
        // a map's own big files (textures, models) download when the map is first played, then stay for offline play
        // (and the sharp texture set, which the game fetches itself a moment after it starts)
        globIgnores: ['icons/*512*', 'maps/*/**', 'world/hi-*', 'assets/sky-*', 'assets/light-*', 'assets/own-*'],
        runtimeCaching: [
          // each map's sky, baked light and own textures: named by content, so a copy once fetched is good for ever
          { urlPattern: /\/assets\/(?:sky|light|own)-.+\.(?:webp|bin)$/, handler: 'CacheFirst', options: { cacheName: 'aural-light', expiration: { maxEntries: 24 } } },
          { urlPattern: /\/maps\/[^/]+\/.+\.(?:webp|glb|bin|json)$/, handler: 'CacheFirst', options: { cacheName: 'aural-maps', expiration: { maxEntries: 64 } } },
          { urlPattern: /\/world\/hi-[a-z]+\.webp\?v=\w+$/, handler: 'CacheFirst', options: { cacheName: 'aural-sharp-v', expiration: { maxEntries: 4 } } },
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  // whole-match sims run a few seconds here and can pass 5 s on a busy CI runner
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 20000, setupFiles: ['tests/unit/breathe.ts'] },
} as any);
