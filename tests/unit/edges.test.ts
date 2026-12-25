import { describe, expect, it } from 'vitest';
import { mendEdges } from '../../src/world/atlas';

const S = 16;
/** two layers of one colour, each with the outer pixels gone another hue and a little lighter */
function layers(): Uint8Array {
  const d = new Uint8Array(S * S * 4 * 2);
  for (let i = 0; i < S * S * 2; i++) {
    const x = i % S, y = Math.floor(i / S) % S, edge = Math.min(x, y, S - 1 - x, S - 1 - y) < 2;
    d.set(edge ? [130, 120, 110, 9] : [140, 100, 60, 9], i * 4);
  }
  return d;
}
const px = (d: Uint8Array, l: number, x: number, y: number) => [...d.slice(((l * S + y) * S + x) * 4, ((l * S + y) * S + x) * 4 + 4)];

describe('mending the edges of a repeating texture', () => {
  it('takes the borrowed colour out of an open texture, and leaves one with joints as it was painted', () => {
    const d = layers();
    mendEdges(d, S, [7, 1]); // earth, brick
    for (const [x, y] of [[0, 8], [15, 8], [8, 0], [8, 15], [0, 0]]) {
      expect(px(d, 0, x, y)).toEqual([140, 100, 60, 9]);
      expect(px(d, 1, x, y)).toEqual([130, 120, 110, 9]);
    }
  });
});
