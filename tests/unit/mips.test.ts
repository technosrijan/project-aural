import { describe, expect, it } from 'vitest';
import { mipLevels } from '../../src/world/mips';

describe('smaller sizes of the wall and floor pictures', () => {
  it('go down to one pixel, layer by layer, and keep a flat colour as it is', () => {
    const size = 8, base = new Uint8Array(size * size * 4 * 2);
    for (let i = 0; i < size * size; i++) { base.set([200, 100, 3, 255], i * 4); base.set([10, 20, 30, 40], (size * size + i) * 4); }
    const l = mipLevels(base, size, 2);
    expect(l.map((m) => m.length)).toEqual([512, 128, 32, 8]);
    for (const m of l) { expect([...m.slice(0, 4)]).toEqual([200, 100, 3, 255]); expect([...m.slice(-4)]).toEqual([10, 20, 30, 40]); }
  });
  it('average colour as light and alpha as it is', () => {
    const [, one] = mipLevels(new Uint8Array([0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 255]), 2, 1);
    expect([...one]).toEqual([188, 188, 188, 128]);
  });
});
