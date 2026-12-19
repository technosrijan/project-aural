/**
 * A hash of everything a baked gun depends on (the models, the kit and the bake
 * step), so a test can tell when public/guns is older than the models. Pure (no
 * node APIs) so the test can feed it the same files through Vite.
 * files: [path from the repo root, text][]
 */
export function hashSources(files: [string, string][]): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const [path, text] of [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const s = path + '\n' + text.replace(/\r\n/g, '\n');
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    }
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** The files that go into the hash, as globs from the repo root. */
export const HASHED = ['src/arsenal/models/*.ts', 'src/arsenal/kit.ts', 'scripts/gunBake.ts'];
