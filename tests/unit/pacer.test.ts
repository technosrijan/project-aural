import { describe, expect, it } from 'vitest';
import { Pacer } from '../../src/game/pacer';

const T = Pacer.TICK_MS;

/** Runs the pacer over frame times and reports ticks per frame and where in a tick each frame was drawn. */
function play(frames: number[], interval: number) {
  const p = new Pacer();
  let acc = 0;
  const ticks: number[] = [], phase: number[] = [];
  for (const dt of frames) {
    acc += p.step(dt, interval, true, acc);
    let n = 0;
    while (acc >= T) { acc -= T; n++; }
    ticks.push(n); phase.push(acc / T);
  }
  return { ticks, phase };
}

describe('frame pacing', () => {
  it('gives every frame one tick at 60 Hz although the timestamps wobble, drawn near the newest tick', () => {
    let seed = 5;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const frames: number[] = [];
    let late = 0;
    for (let i = 0; i < 3000; i++) { const l = rand() * 5; frames.push(T + l - late); late = l; }
    const r = play(frames, T);
    expect(r.ticks.slice(120).every((n) => n === 1)).toBe(true);
    expect(Math.min(...r.phase.slice(120))).toBeGreaterThan(0.8);
  });

  it('catches up after a dropped frame, so the match clock stays right', () => {
    const frames = Array.from({ length: 1200 }, (_, i) => (i % 100 === 50 ? 2 * T : T));
    const total = play(frames, T).ticks.reduce((a, b) => a + b, 0);
    expect(Math.abs(total - frames.reduce((a, b) => a + b, 0) / T)).toBeLessThanOrEqual(2);
  });

  it('gives two ticks a frame at 30 Hz, and keeps real time at 120 and 90 Hz', () => {
    expect(play(Array(600).fill(2 * T), 2 * T).ticks.slice(60).every((n) => n === 2)).toBe(true);
    for (const hz of [90, 120]) {
      const total = play(Array(hz * 10).fill(1000 / hz), 1000 / hz).ticks.reduce((a, b) => a + b, 0);
      expect(Math.abs(total - 600)).toBeLessThanOrEqual(2);
    }
  });

  it('when a missed refresh shows as callbacks sliding late, nothing leaps: it is made up a little a frame', () => {
    // the slide of a real iPhone: late by a quarter of a refresh for four frames, then on time again
    const frames = Array.from({ length: 600 }, (_, i) => (i % 60 >= 30 && i % 60 < 34 ? T * 1.25 : T));
    const p = new Pacer(); let acc = 0, now = 0, was = 0, most = 0, late = 0, total = 0;
    for (const [i, dt] of frames.entries()) {
      const step = p.step(dt, T, true, acc); acc = (acc + step) % T; now += dt; total += step;
      const shown = now - p.behind;
      if (i > 5) { most = Math.max(most, shown - was, step); late = Math.max(late, p.behind); }
      was = shown;
    }
    expect(most).toBeLessThan(T * 1.2);
    expect(late).toBeLessThan(T);
    expect(Math.abs(total - now)).toBeLessThan(T);
  });

  it('a slow phone on a 120 Hz screen (16.7 and 25 ms frames mixed): the clock keeps time and never runs back', () => {
    // the Galaxy S20 FE's own figures, 25 Dec 2026: 108 frames of 16.7 ms and 167 of 25 ms in six seconds, fed the
    // median of the last frames as the frame loop does. The clock ran up to 3 s ahead, then jumped back
    for (const share of [0.3, 0.45, 0.5, 0.61]) for (const off of [-0.05, 0, 0.05, 0.1]) {
      let seed = 5, iv = T, acc = 0, now = 0, game = 0, last = -1, back = 0, far = 0;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, p = new Pacer(), all: number[] = [];
      for (let f = 0; f < 3000; f++) {
        const dt = (rand() < share ? 25 : T) + off;
        all.push(dt); now += dt;
        if (f % 30 === 29) { const m = all.slice(-61).sort((a, b) => a - b); iv = m[m.length >> 1]; }
        const st = p.step(dt, iv, f > 60, acc);
        game += st; acc = (acc + st) % T;
        const shown = now - p.behind;
        if (last >= 0) back = Math.max(back, last - shown);
        last = shown; far = Math.max(far, Math.abs(p.behind));
      }
      expect(Math.abs(game / now - 1), `speed ${share} ${off}`).toBeLessThan(0.006);
      expect(far, `out by ${share} ${off}`).toBeLessThan(28);
      expect(back, `back ${share} ${off}`).toBeLessThan(10);
    }
  });
});
