import { describe, it, expect } from 'vitest';
import { ResolutionController } from '../../src/render/gameRenderer';

function run(drs: ResolutionController, intervalMs: number, seconds: number, dropEveryMs: number | null, burst = 1) {
  let t = 0, nextDrop = dropEveryMs ?? Infinity;
  while (t < seconds * 1000) {
    let d = intervalMs;
    if (t >= nextDrop) { d = intervalMs * 2; burst--; if (burst <= 0) { nextDrop += dropEveryMs!; burst = 1; } }
    drs.update(d, intervalMs, 0.55, true);
    t += d;
  }
  return drs.scale;
}

describe('ResolutionController', () => {
  it('holds full resolution at a steady 30 Hz', () => {
    const drs = new ResolutionController();
    expect(run(drs, 33.33, 60, null)).toBe(1);
  });
  it('ignores a lone hitch every 2 s (vsync jitter)', () => {
    const drs = new ResolutionController();
    expect(run(drs, 33.33, 60, 2000)).toBe(1);
    const drs60 = new ResolutionController();
    expect(run(drs60, 16.67, 60, 2000)).toBe(1);
  });
  it('steps down under sustained drops', () => {
    const drs = new ResolutionController();
    // a drop every 100 ms is real overload
    expect(run(drs, 16.67, 5, 100)).toBeLessThan(0.8);
  });
  it('does not judge frames before the refresh rate is known', () => {
    const drs = new ResolutionController();
    for (let i = 0; i < 60; i++) drs.update(33.3, 16.67, 0.55, false);
    expect(drs.scale).toBe(1);
  });
});
