import { describe, expect, it } from 'vitest';
import { DOING, beforeLoss, lossByDoing } from '../../src/debug/lossCause';
import { PlayLog } from '../../src/game/playLog';

const T = 1000 / 60, bit = (d: (typeof DOING)[number]) => 1 << DOING.indexOf(d);

/** a minute of play: firing 1 s in 3, finger always down, turning 1 s in 2, and refreshes lost only while firing */
function minute(p: PlayLog): void {
  for (let i = 0; i < 3600; i++) {
    const firing = i % 180 < 60, turning = i % 120 < 60, losing = firing && i % 180 === 30;
    p.frame(T + (losing ? T : 0), T, 2, 0, 1, 1, 8, turning ? 1.5 : 0, turning ? 90 : 0, 0, 1, 2,
      bit('finger down') | (firing ? bit('you firing') : 0) | (turning ? bit('gyro turning fast') : 0), firing && i % 180 > 22 && i % 180 < 31 ? 4 : 1);
    p.went(i % 180 > 22 && i % 180 < 31 ? 9 : 2);
    if (p.askChip) p.drew(12);
  }
}

describe('what brings lost frames on', () => {
  it('names the thing that was going on, and clears the ones that were not', () => {
    const p = new PlayLog(); minute(p);
    const s = p.summary(), by = s.lostPer1000 as Record<string, string>;
    expect(s.missedFrames).toBe(20);
    expect(by['you firing']).toMatch(/^1[0-9] with, 0 without/);
    const [w, wo] = by['gyro turning fast'].match(/\d+/g)!.map(Number);
    expect(Math.abs(w - wo)).toBeLessThan(9);
    // always on, or never: says nothing
    expect(by['finger down']).toBeUndefined();
    expect(by.reloading).toBeUndefined();
    // what grew in the frames before a loss
    const g = s['msBeforeLoss, otherwise'];
    expect(g.page![0]).toBeGreaterThan(g.page![1] + 4);
    expect(g.code![0]).toBeCloseTo(g.code![1], 1);
  });
  it('says when the world moved unevenly', () => {
    const p = new PlayLog();
    for (let i = 0; i < 600; i++) p.frame(T, T, 2, 0, 1, 1, 8, 0, 0, 0, 1, 0, 0, 0, i % 200 === 100 ? 33 : T);
    expect(p.summary().worldMovedMs).toMatchObject({ leaps: 3 });
  });
  it('gyro readings that stopped are listed with when, once each', () => {
    const p = new PlayLog();
    for (let i = 0; i < 600; i++) p.frame(T, T, 2, 0, 1, 1, i >= 300 && i < 328 ? 8 + (i - 299) * T : 8, 1, 60, 0, 1);
    const g = p.summary().gyro as { stopped: string };
    expect(g.stopped).toMatch(/^5\.\ds 475ms$/);
  });
  it('a loss with nothing before it gives no numbers', () => {
    expect(beforeLoss([], [1, 2, 3])).toBeNull();
    expect(lossByDoing([], new Uint32Array(10))).toEqual({});
  });
});
