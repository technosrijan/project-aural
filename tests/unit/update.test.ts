import { afterAll, describe, expect, it } from 'vitest';
import { sane, sizeSaid } from '../../src/platform/update';

const from = (m: string): Promise<any> => import(/* @vite-ignore */ m);
const { createHash } = await from('node:crypto'), { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = await from('node:fs'), { tmpdir } = await from('node:os'), { join } = await from('node:path');
const { versionOf } = await from(new URL('../../scripts/version.ts', import.meta.url).pathname);

describe('the list of a version', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aural-version-')); afterAll(() => rmSync(dir, { recursive: true }));
  for (const d of ['assets', 'brand']) mkdirSync(join(dir, d));
  const put = (f: string, s: string) => writeFileSync(join(dir, f), s);
  put('index.html', '<p>'.repeat(500)); put('assets/a-12345678.js', 'let a = 1;'); put('assets/a-12345678.js.map', '{}'); put('brand/launch-1x1.jpg', 'x'); put('sw.js', 'x'); put('version.json', '{}');
  const v = versionOf(dir, 5, 'five');
  it('has every file a phone needs, under what is in it, and nothing else', () => {
    expect(Object.keys(v.files)).toEqual(['assets/a-12345678.js', 'index.html']);
    expect(v.files['assets/a-12345678.js'][0]).toBe(createHash('sha256').update('let a = 1;').digest('hex').slice(0, 32));
    expect(v.files['index.html'][1]).toBeLessThan(200); // what travels is packed
  });
  it('is taken only as a whole', () => {
    expect(sane(JSON.parse(JSON.stringify(v)))).toBe(true);
    for (const bad of [null, 'x', [], {}, { at: '5', files: v.files }, { at: 5, files: {} }, { at: 5, files: { ...v.files, x: ['nope', 1] } }, { at: 5, files: { ...v.files, x: null } }]) expect(sane(bad)).toBe(false);
  });
  it('says a size a player can use', () => {
    expect([0, 999_999, 1_200_000, 14_600_000].map(sizeSaid)).toEqual(['less than 1 MB', 'less than 1 MB', 'about 1 MB', 'about 15 MB']);
  });
});

describe('what a home screen app is made from', () => {
  it('keeps the name, the address and the icons it was installed with', () => {
    const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
    expect([m.name, m.start_url, m.scope, m.display, m.orientation]).toEqual(['Aural', '.', '.', 'standalone', 'landscape']);
    for (const i of m.icons) expect(readFileSync(join('public', i.src)).length).toBeGreaterThan(1000);
  });
});
