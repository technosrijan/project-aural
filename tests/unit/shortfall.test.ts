import { describe, expect, it } from 'vitest';
import { RunRecorder } from '../../src/debug/frameStats';
import { moments, shortfall, verdict } from '../../src/debug/shortfall';
import { PlayLog } from '../../src/game/playLog';
import { ResolutionController } from '../../src/render/resolution';

const T = 1000 / 60;
/** callbacks that wobble by a few ms round an even beat and carry whole ms, as an iPhone's do; `lose`: frames after which a refresh is lost, a few ms at a time */
function phone(n: number, hz: number, lose: number[] = []): number[] {
  const out: number[] = []; let slid = 0, last = 0;
  for (let i = 1, at = 0; i <= n; i++) {
    at += 1000 / hz;
    if (lose.some((k) => i > k && i <= k + 5)) slid += 1000 / hz / 5;
    const seen = Math.round(at + slid + 2 * Math.sin(i * 2.3)); out.push(seen - last); last = seen;
  }
  return out;
}
const flat = (n: number, v: number) => new Array<number>(n).fill(v);

describe('frames that never came', () => {
  it('a clean minute has none, on a screen a little faster or slower than 60 too', () => {
    for (const hz of [60, 60.1, 59.94]) expect(shortfall(phone(3600, hz), flat(3600, T)).missed).toBe(0);
  });
  it('finds refreshes lost a few ms at a time, which no single late frame shows', () => {
    const lose = Array.from({ length: 54 }, (_, k) => 20 + k * 66);
    for (const hz of [60, 60.1, 59.94]) {
      const ms = phone(3600, hz, lose), s = shortfall(ms, flat(3600, T));
      expect(ms.filter((x) => x > 25).length).toBe(0); // the old count
      expect(Math.abs(s.missed - 54)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.atS.length - 54)).toBeLessThanOrEqual(2);
      expect(1000 * 3600 / ms.reduce((a, b) => a + b, 0)).toBeCloseTo(hz * 3600 / 3654, 1); // and the average was right all along
    }
  });
  it('a callback that comes late and is made up for at once is not a lost frame', () => {
    const ms = flat(600, T); ms[200] += 13; ms[201] -= 13;
    expect(shortfall(ms, flat(600, T))).toMatchObject({ missed: 0, atS: [] });
  });
  it('counts by what each frame was meant to take: 120 Hz, 40 of 120, a phone saving power, and a change on the way', () => {
    expect(shortfall(phone(7200, 120), flat(7200, 1000 / 120)).missed).toBe(0);
    expect(shortfall(phone(2400, 40), flat(2400, 25)).missed).toBe(0);
    expect(shortfall(phone(1800, 30), flat(1800, 2 * T)).missed).toBe(0);
    expect(shortfall([...phone(1800, 60), ...phone(900, 30)], [...flat(1800, T), ...flat(900, 2 * T)]).missed).toBe(0);
    // half of them lost, and nothing clean to go by
    expect(shortfall(flat(1800, 2 * T), flat(1800, T))).toMatchObject({ missed: 1800, pct: 50 });
  });
  it('tells when the game\'s own code was what ran long', () => {
    const ms = flat(600, T), cpu = flat(600, 3); ms[100] = ms[300] = 2 * T; cpu[99] = 20;
    expect(shortfall(ms, flat(600, T), cpu)).toMatchObject({ missed: 2, fromCode: 1, atS: [1.7, 5.1] });
    expect(moments([1.7, 5.1, 5.1, 5.1, 9])).toBe('1.7 5.1x3 9');
  });
});

describe('the figures', () => {
  it('the benchmark leaves out the wait before its first frame and says what was lost', () => {
    const r = new RunRecorder(); r.reset(); r.push(400, 1, T, 2);
    for (const d of phone(3600, 60, [500, 900, 1300])) r.push(d, 1, T, 2);
    expect(r.summary(25)).toMatchObject({ frames: 3600, missedFrames: 3, lateFrames: 0, missedInSlowCode: 0 });
  });
  it('the last minute of play counts the same way', () => {
    const p = new PlayLog();
    for (const d of phone(3600, 60, [500, 900, 1300])) p.frame(d, T, 2, 0, 1, 0, -1, 0, 0, 0, 1);
    expect(p.summary()).toMatchObject({ frames: 3600, missedFrames: 3, lateFrames: 0, sharpness: 1 });
  });
  it('steady is only said of a run that was', () => {
    const r = { avgFps: 60, aimFps: 60, frames: 3600, missedFrames: 0, missedPct: 0, maxMs: 24 };
    expect(verdict(r)).toBe('Held a steady 60 from start to finish.');
    expect(verdict({ ...r, avgFps: 59.1, missedFrames: 54, missedPct: 1.48 })).toBe('Close to 60, not a steady 60: 54 of 3654 frames never came.');
    expect(verdict({ ...r, missedFrames: 9, missedPct: 0.25, maxMs: 165 })).toContain('hitch of 165 ms');
    expect(verdict({ ...r, missedFrames: 600, missedPct: 14.3 })).toContain('Well under 60');
    expect(verdict({ ...r, aimFps: 30 }, true)).toContain('steady 30 from start to finish. Your phone was saving power');
  });
});

describe('dynamic resolution', () => {
  const run = (ms: number[]) => { const d = new ResolutionController(); for (const m of ms) d.update(m, T, 0.7, true, 25); return d.scale; };
  it('answers a phone that slides behind, and leaves a wobbling one alone', () => {
    expect(run(flat(400, 20))).toBeLessThan(0.95);
    expect(run(phone(3600, 60))).toBe(1);
    expect(run(phone(3600, 60, Array.from({ length: 54 }, (_, k) => 20 + k * 66)))).toBe(1);
  });
});
