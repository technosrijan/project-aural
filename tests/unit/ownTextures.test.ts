import { describe, expect, it } from 'vitest';
import { HI_LAYERS } from '../../src/world/atlas';
import { ownSet, ownSharp, ownSheet, putOwn, sharpIndex } from '../../src/world/ownTextures';

describe('a landmark map\'s own textures', () => {
  it('take the places of layers the map never shows, in the small set and the sharp one, and cost no layer of their own', () => {
    for (const id of ['jantar', 'taj']) {
      const at = sharpIndex(id, HI_LAYERS, 24), small = ownSet(id)!.layers, sharp = ownSharp(id)!.layers;
      expect(small.map((l) => at[l])).toEqual([...sharp]);
      // brick, concrete, terracotta and metal cladding give up theirs; every other layer keeps its own
      expect([1, 16, 17, 18].map((l) => at[l])).toEqual([-1, -1, -1, -1]);
      const used = at.filter((i) => i >= 0); expect(new Set(used).size).toBe(used.length); expect(Math.max(...used)).toBeLessThan(HI_LAYERS.length);
    }
    expect(sharpIndex('kora', HI_LAYERS, 24)[1]).toBe(1); expect(ownSharp('kora')).toBeNull();
  });
  it('are cut out of their picture inside their margins', () => {
    const n = 4, W = ownSheet(n), px = new Uint8ClampedArray(W * W * 4).fill(9), out = new Uint8Array(n * n * 4 * 6);
    // each layer's own pixels carry its number
    for (let k = 0; k < 4; k++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px.fill(100 + k, ((((k >> 1) * W) / 2 + 8 + y) * W + ((k % 2) * W) / 2 + 8 + x) * 4, ((((k >> 1) * W) / 2 + 8 + y) * W + ((k % 2) * W) / 2 + 8 + x) * 4 + 3);
    putOwn(out, px, n, [1, 2, 4, 5]);
    [1, 2, 4, 5].forEach((l, k) => { for (let i = 0; i < n * n; i++) expect([...out.subarray((l * n * n + i) * 4, (l * n * n + i) * 4 + 4)]).toEqual([100 + k, 100 + k, 100 + k, 128]); });
    expect([...out.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  });
});
