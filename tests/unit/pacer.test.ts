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
});
