import { describe, expect, it, vi } from 'vitest';

// Node's own modules, loaded without their types: the game itself never uses them
const node = (m: string): Promise<any> => import(/* @vite-ignore */ `node:${m}`);

/** Every map ships its light worked out ahead (scripts/bakeLight.ts) and a painted sky; both must belong to the map as it is now. */
describe('map light files', () => {
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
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
      // no two surfaces in one plane: they flicker against each other as you move
      const { applySettle, coplanar, settle } = await import('../../src/world/coplanar');
      const W = { pos: g.world.position, idx: g.world.index, mat: g.world.mat }, P = { pos: Float32Array.from(g.props.pos), idx: g.props.idx, mat: g.props.mat };
      expect([...l.settle], `run: node scripts/bakeLight.ts ${id} 96`).toEqual(settle(W, P).flat());
      applySettle(l.settle, W.pos, g.world.normal, 3, W.idx, 0);
      applySettle(l.settle, P.pos, g.props.nor, 3, P.idx, g.world.vertexCount);
      expect(coplanar([W, P], 0.0015, 0.01).map((o) => o.at)).toEqual([]);
      let dark = 0;
      for (const a of [l.world, l.props]) for (let v = 0; v < a.length; v += 4) if (a[v] + a[v + 1] + a[v + 2] < 60) dark++;
      expect(dark).toBe(0);
      expect(existsSync(`src/world/sky/sky-${id}.webp`)).toBe(true);
    }, 30000);
  }
});
