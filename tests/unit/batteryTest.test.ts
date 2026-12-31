import { describe, expect, it } from 'vitest';
import { BatteryTest, decide, type Half, type System } from '../../src/game/batteryTest';

const T = 1000 / 60, half = (drawnWith: System, from: number, to: number, minutes = 15) => ({ drawnWith, from, to, minutes, percentPerHour: 0 }) as Half;

describe('battery test', () => {
  it('plays both halves the same, waits for each level however late it comes, and counts by the clock', async () => {
    let clock = 0; const did: string[] = [], levels = [80, 76, 73]; let answer: ((v: number) => void) | null = null;
    const b = new BatteryTest({ use: async (s) => { did.push(s); return true; }, place: (m) => { did.push(`minute ${m}`); }, level: (n) => { did.push(`level ${n}`); return n === 0 ? Promise.resolve(levels[0]) : new Promise((r) => { answer = r; }); } }, 3, () => clock);
    const done = b.run(), rest = () => new Promise((r) => setTimeout(r, 0)); await rest();
    const play = (minutes: number) => { for (let i = 0; i < minutes * 3600; i++) { clock += T; b.frame(T, T, 2); } };
    play(3.01); await rest(); expect(did).toEqual(['WebGPU', 'level 0', 'minute 0', 'minute 1', 'minute 2', 'minute 3', 'level 1']);
    play(1.99); b.away(); clock += 120_000; b.back(); answer!(levels[1]); await rest(); // two minutes late, and away for two more
    play(3.01); await rest(); answer!(levels[2]);
    const r = (await done)!;
    expect(r.map((x) => [x.drawnWith, x.from, x.to])).toEqual([['WebGPU', 80, 76], ['WebGL', 76, 73]]);
    expect(r[0].minutes).toBeCloseTo(5, 1); expect(r[1].minutes).toBeCloseTo(3, 1); expect(r[0].percentPerHour).toBeCloseTo(48, 0);
    expect([r[0].leftTheGame, r[1].leftTheGame, r[0].lostPerMinute, r[0].codeMs]).toEqual([1, 0, 0, 2]); expect(b.running).toBe(false);
  });
  it('is called off when WebGPU can’t be used, or when the player says so', async () => {
    const h = { place: () => {}, level: async () => null };
    expect(await new BatteryTest({ ...h, use: async () => false }, 3).run()).toBe(null);
    expect(await new BatteryTest({ ...h, use: async () => true }, 3).run()).toBe(null);
  });
  it('names one only when they are further apart than whole percents can be wrong', () => {
    expect(decide([half('WebGPU', 80, 74), half('WebGL', 74, 71)]).answer).toBe('more on WebGPU');
    expect(decide([half('WebGPU', 80, 77), half('WebGL', 77, 71)]).answer).toBe('more on WebGL');
    expect(decide([half('WebGPU', 80, 75), half('WebGL', 75, 71)]).answer).toBe('too close to tell');
    // a level typed in ten minutes late
    expect(decide([half('WebGPU', 80, 75), half('WebGL', 75, 67, 24)]).answer).toBe('too close to tell');
  });
});
