import { describe, expect, it, vi } from 'vitest';

// Node's own modules, loaded without their types: the game itself never uses them
const node = (m: string): Promise<any> => import(/* @vite-ignore */ `node:${m}`);

/** Every map ships its light worked out ahead (scripts/bakeLight.ts) and a painted sky; both must belong to the map as it is now. */
describe('map light files', () => {
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi']) {
    it(`${id}: the baked light matches the map, and nothing in it is black`, async () => {
      const { existsSync, readFileSync } = await node('fs'), { gunzipSync } = await node('zlib');
      vi.resetModules();
      (globalThis as { name?: string }).name = id;
      const { MAP } = await import('../../src/sim/map');
      expect(MAP.id).toBe(id);
      const { staticGeo } = await import('../../src/render/staticGeo');
      const { unpackLight } = await import('../../src/render/light');
      const g = staticGeo(), l = unpackLight(new Uint8Array(gunzipSync(readFileSync(`src/world/light/light-${id}.bin`))));
      expect([l.nWorld, l.nProps], `run: node scripts/bakeLight.ts ${id} 96`).toEqual([g.world.vertexCount, g.props.mat.length]);
      let dark = 0;
      for (const a of [l.world, l.props]) for (let v = 0; v < a.length; v += 4) if (a[v] + a[v + 1] + a[v + 2] < 60) dark++;
      expect(dark).toBe(0);
      expect(existsSync(`src/world/sky/sky-${id}.webp`)).toBe(true);
    }, 30000);
  }
});
