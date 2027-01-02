import { defineConfig, transformWithEsbuild } from 'vite';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { licences } from './scripts/licences';
import { versionOf } from './scripts/version';

/** when this version was built: the later one is the newer one, so going back to an older state of the code is an update too */
const AT = Date.now();
function buildId(): string {
  const sha = process.env.GITHUB_SHA?.slice(0, 7)
    ?? (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; } })();
  const t = new Date(AT).toISOString().slice(0, 16).replace('T', ' ');
  return `${sha} ${t}Z`;
}

const BUILD_ID = buildId();

// GitHub Pages serves the site under /project-aural/.
const base = process.env.AURAL_BASE ?? '/project-aural/';

export default defineConfig({
  base,
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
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
    {
      // The page says which version it is, and holds the code that looks for a newer one; version.json lists the newest and
      // all its files. In `npm run dev` there is neither.
      name: 'versions',
      transformIndexHtml: { order: 'pre', async handler(html) {
        if (!process.argv.includes('build')) return html.replace('<!-- update -->', '');
        const { code } = await transformWithEsbuild(readFileSync('src/platform/update.ts', 'utf8'), 'update.ts', { format: 'iife', minify: true, target: 'es2020' });
        return html.replace('<!-- update -->', () => `<script>window.__build={at:${AT}};${code}</script>`);
      } },
      closeBundle() { if (existsSync('dist/index.html')) writeFileSync('dist/version.json', JSON.stringify(versionOf('dist', AT, BUILD_ID))); },
    },
  ],
  // whole-match sims run a few seconds here and can pass 5 s on a busy CI runner
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 20000, setupFiles: ['tests/unit/breathe.ts'] },
} as any);
