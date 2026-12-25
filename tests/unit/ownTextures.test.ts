import { describe, expect, it } from 'vitest';
import { HI_LAYERS } from '../../src/world/atlas';
import { ownSet, ownSharp, sharpIndex } from '../../src/world/ownTextures';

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
});
