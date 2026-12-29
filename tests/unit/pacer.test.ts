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

  it('a callback that comes late on its own, the next one early: the world and the view go on evenly', () => {
    for (const late of [25, 26, 28, 30]) {
      const p = new Pacer(), frames = [...Array(120).fill(T), late, 2 * T - late, ...Array(60).fill(T)];
      let acc = 0, now = 0, was = 0;
      for (const [i, dt] of frames.entries()) {
        const step = p.step(dt, T, true, acc), shown = (now += dt) - p.behind; acc = (acc + step) % T;
        // (it used to be 33 ms on the late one and 14.6 on the next ones, and the view was read 14 ms ahead of time)
        if (i > 60) for (const [what, ms] of [['world', step], ['view', shown - was]] as const) {
          expect(ms, `${what}, ${late} ms, frame ${i - 120}`).toBeGreaterThan(T * 0.89);
          expect(ms, `${what}, ${late} ms, frame ${i - 120}`).toBeLessThan(T * 1.16);
        }
        was = shown;
      }
    }
  });

  it('two real matches of an iPhone 15: late callbacks move nothing, lost refreshes are made up, the clock stays right', () => {
    // 29 Dec 2026, the same map: on High 70 refreshes were lost, a few ms at a time, on Medium 3; single callbacks came late by about 11 ms in both
    const high = [3.5, 4.2, 4.6, 7.1, 11.3, 11.7, 12, 14, 14.6, 14.9, 15.3, 16.1, 22.5, 23.1, 23.5, 25.6, 26.1, 26.7, 27.1, 28, 29.4, 29.8, 31.3, 32.9, 35.2, 36.1, 36.6, 38.3, 40.6, 43.3, 45.6, 46.5, 46.9, 47.5, 48.1, 48.5, 50.6, 51.1, 52.9, 54.9, 55.4, 59.1, 59.5];
    const highLate = [0.87, 7.64, 12.84, 15.69, 19.48, 25.0, 28.42, 29.02, 31.8, 38.8, 40.0, 43.95, 47.2];
    const medium = [56.7, 58.3, 59.7], mediumLate = [1.31, 2.11, 2.99, 5.65, 6.4, 15.45, 16.72, 18.09, 19.91, 20.42, 21.13, 21.83, 23.51, 24.47, 25.29, 27.27, 29.4, 38.46, 39.11, 41.12, 41.57, 45.2, 54.97];
    for (const [name, lost, late] of [['high', high, highLate], ['medium', medium, mediumLate]] as const) {
      const p = new Pacer(); let acc = 0, now = 0, last = 0, slid = 0, li = 0, la = 0, left = 0, game = 0, leaps = 0, drags = 0, was = 0;
      for (let v = 1; v * T < 60000; v++) {
        if (li < lost.length && v * T > lost[li] * 1000 && left === 0) { left = 4; li++; }
        if (left > 0) { slid += T / 4; left--; }
        let at = v * T + slid + 1.5 * Math.abs(Math.sin(v * 2.3));
        if (la < late.length && v * T > late[la] * 1000 && left === 0) { at = v * T + slid + 11; la++; }
        now = Math.round(at); const step = p.step(now - last, T, v > 60, acc); last = now; acc = (acc + step) % T; game += step;
        const shown = now - p.behind;
        if (v > 60) { if (step > T * 1.3 || shown - was > T * 1.3) leaps++; if (step < T * 0.93) drags++; }
        was = shown;
      }
      // it was 12 leaps on High and 23 on Medium, and 60 and 117 frames that dragged
      expect(leaps, name).toBeLessThanOrEqual(name === 'high' ? 3 : 0);
      expect(drags, name).toBeLessThan(5);
      expect(Math.abs(game - now), name).toBeLessThan(1.5 * T);
    }
  });
});
