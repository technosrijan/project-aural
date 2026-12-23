import { describe, expect, it } from 'vitest';
import { GyroResampler } from '../../src/input/gyroResample';
import { Pacer } from '../../src/game/pacer';

/** Sensor at ~60 Hz with jitter, display at exactly 60 Hz, not in phase. */
function run(rate: (t: number) => number, frames: number, jitterMs = 3) {
  const rs = new GyroResampler();
  const out = { yaw: 0, pitch: 0 };
  const per: number[] = [];
  let naiveAcc = 0, naivePending = 0, lastS = -1;
  const naive: number[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let nextSample = 3;
  let total = 0;
  for (let f = 1; f <= frames; f++) {
    const ft = f * (1000 / 60);
    while (nextSample <= ft) {
      const r = rate(nextSample);
      rs.push(nextSample, r, 0);
      if (lastS >= 0) naivePending += r * (nextSample - lastS) / 1000;
      lastS = nextSample;
      nextSample += 1000 / 60 + (rnd() - 0.5) * 2 * jitterMs;
    }
    rs.take(ft, out);
    per.push(out.yaw); total += out.yaw;
    naive.push(naivePending); naiveAcc += naivePending; naivePending = 0;
  }
  return { per, naive, total, naiveAcc };
}

describe('GyroResampler', () => {
  it('turns a steady sensor rate into steady per-frame steps', () => {
    const { per, naive } = run(() => 120, 240);
    const step = 120 / 60;
    const tail = per.slice(5);
    const worst = Math.max(...tail.map((d) => Math.abs(d - step)));
    expect(worst).toBeLessThan(step * 0.05);
    // the naive way of adding samples as they arrive does judder (0, 1 or 2 samples a frame)
    const naiveWorst = Math.max(...naive.slice(5).map((d) => Math.abs(d - step)));
    expect(naiveWorst).toBeGreaterThan(step * 0.5);
  });

  it('adds up to the true rotation, so the view does not drift', () => {
    const { total } = run((t) => 200 * Math.sin(t / 300), 600);
    // integral of 200 sin(t/300) dt(s) from ~0 to 10 s
    const T = 600 * (1000 / 60);
    const truth = 200 * 0.3 * (1 - Math.cos(T / 300));
    expect(Math.abs(total - truth)).toBeLessThan(1.5);
  });

  it('stops when the sensor stalls instead of running on', () => {
    const rs = new GyroResampler();
    const out = { yaw: 0, pitch: 0 };
    rs.push(0, 100, 0); rs.push(16, 100, 0);
    rs.take(20, out);
    let moved = 0;
    for (let t = 40; t < 500; t += 16) { rs.take(t, out); moved += out.yaw; }
    expect(moved).toBeLessThan(100 * 0.025 + 0.01);
  });

  it('a steady turn moves by the same amount every frame although the frames are called unevenly', () => {
    // as on an iPhone: 60 Hz, each callback 0 to 5 ms behind the screen's beat, times in whole ms, readings on a beat of their own
    const T = 1000 / 60, turn = (beat: boolean) => {
      const rs = new GyroResampler(), p = new Pacer(), out = { yaw: 0, pitch: 0 }, steps: number[] = [];
      let seed = 11, last = 0, acc = 0, sample = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let f = 1; f <= 1200; f++) {
        const now = Math.floor(f * T + rnd() * 5);
        for (; sample < now; sample += T) rs.push(Math.floor(sample), 160, 0);
        acc += p.step(now - last, 17, f > 1, acc); while (acc >= T) acc -= T;
        last = now;
        rs.take(beat ? now - p.behind : now, out); steps.push(out.yaw);
      }
      const s = steps.slice(200);
      return Math.sqrt(s.reduce((a, v) => a + (v - (160 * T) / 1000) ** 2, 0) / s.length);
    };
    expect(turn(true)).toBeLessThan(turn(false) / 5);
    expect(turn(true)).toBeLessThan(0.06);
  });

  it('a frame a little before the newest reading is read off between the last two', () => {
    const rs = new GyroResampler(), out = { yaw: 0, pitch: 0 };
    rs.push(0, 0, 0); rs.push(100 / 6, 100, 0);
    let sum = 0;
    for (const t of [5, 10, 100 / 6]) { rs.take(t, out); sum += out.yaw; expect(sum).toBeCloseTo((t * t * 3) / 1000, 5); }
  });
});
