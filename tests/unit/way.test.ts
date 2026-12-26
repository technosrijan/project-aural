import { describe, it, expect } from 'vitest';
import { WayTest } from '../../src/game/way';

describe('the blind test of two ways to draw', () => {
  it('draws as ever until one is picked, whichever number is which', () => {
    for (const lot of [0.1, 0.9]) { const w = new WayTest(null, () => lot); expect([w.pick, w.isNew(), w.code]).toEqual([0, false, '-k']); }
  });
  it('one of the two is the new way, by lot, and it stays that one on this phone', () => {
    const a = new WayTest(null, () => 0.1), b = new WayTest(null, () => 0.9);
    expect([a.isNew(1), a.isNew(2), a.order]).toEqual([true, false, 'mk']);
    expect([b.isNew(1), b.isNew(2), b.order]).toEqual([false, true, 'km']);
    a.pick = 1;
    const again = new WayTest(JSON.parse(JSON.stringify(a.save())), () => 0.9);
    expect([again.pick, again.isNew(), again.code]).toEqual([1, true, '1m']);
  });
  it('takes nothing from a broken save', () => {
    const w = new WayTest({ pick: 7, swap: true }, () => 0.9); expect([w.pick, w.swap]).toEqual([0, true]);
    expect(new WayTest({ pick: 2 } as never, () => 0.9).pick).toBe(0);
  });
});
