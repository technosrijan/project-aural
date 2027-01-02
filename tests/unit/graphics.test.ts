import { describe, expect, it } from 'vitest';
import { carryRender, defaultTuning, mergeKnown } from '../../src/config/tuning';
import { drawnAs, firstPick, LEVELS, levelOf, lookOf, pickFor, QUALITY, qualityOf } from '../../src/game/graphics';

const R = defaultTuning().render;
const from = (render: object) => { const o = { render: structuredClone(render) }, t = defaultTuning(); carryRender(o); mergeKnown(t, o); return t.render; };

describe('graphics picks', () => {
  it('a pick is drawn as it is: the resolution never moves, on any quality', () => {
    for (const q of Object.values(QUALITY)) { const g = lookOf({ ...R, ...q }, false); expect([g.dynamicResolution, g.renderScale, g.maxDpr, g.msaa, g.sharpen]).toEqual([false, 1, q.maxDpr, q.msaa, q.sharpen]); }
    // High is painted in full; without anti-aliasing the lighter way, as on a slower phone
    expect(lookOf(R, false)).toMatchObject({ light: false, smooth: false });
    expect(lookOf({ ...R, msaa: false }, false)).toMatchObject({ light: true, smooth: true });
    expect(lookOf(R, true)).toMatchObject({ dynamicResolution: true, minScale: 0.85, renderScale: 1, msaa: true });
  });
  it('names and steps', () => {
    for (const [k, q] of Object.entries(QUALITY)) expect(qualityOf({ ...R, ...q })).toBe(k);
    expect(qualityOf({ ...R, msaa: false })).toBe('high'); expect(qualityOf({ ...R, sharpen: 0.8 })).toBeNull();
    expect(LEVELS.map((_, l) => levelOf(pickFor(l)))).toEqual([0, 1, 2, 3]); expect(levelOf(QUALITY.ultra)).toBe(-1);
  });
  it('anti-aliasing: on with WebGPU, off with WebGL until the player switches it on, and off stays off', () => {
    expect(drawnAs(R, true).msaa).toBe(true); expect(drawnAs(R, false).msaa).toBe(false); expect(R.msaa).toBe(true);
    expect(levelOf(drawnAs(R, false))).toBe(1); expect(qualityOf(drawnAs(R, false))).toBe('high');
    expect(drawnAs({ ...R, msaaGl: true }, false).msaa).toBe(true);
    for (const gpu of [true, false]) expect(drawnAs({ ...R, msaa: false }, gpu).msaa).toBe(false);
    // saves from before: High as it came says nothing; on Medium somebody switched it on
    const had = { ...R, picked: true, msaaGl: undefined }; delete (had as { msaaGl?: boolean }).msaaGl;
    expect(from(had)).toMatchObject({ msaa: true, msaaGl: false }); expect(from({ ...had, maxDpr: 1.75, sharpen: 0.5 })).toMatchObject({ msaa: true, msaaGl: true });
  });
  it('old saves: a pick made by hand stays, High at 60 with it', () => {
    const old = { auto: false, fps: 60, dynamicResolution: true, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 };
    expect(from(old)).toEqual({ ...R, picked: true, fps: 60 });
    expect(from({ ...old, maxDpr: 3, minScale: 0.9, sharpen: 0.35 })).toMatchObject({ picked: true, maxDpr: 3, dynamicResolution: false });
    expect(qualityOf(from({ ...old, msaa: false, sharpen: 0.5, minScale: 0.5 }))).toBe('medium');
    expect(from({ ...old, sharpen: 0.8 })).toMatchObject({ picked: true, sharpen: 0.8 });
    // before 25 Dec there was no Auto: anything but the numbers the game came with was somebody's choice
    expect(from({ dynamicResolution: false, renderScale: 0.8, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 })).toMatchObject({ picked: true, renderScale: 0.8 });
    expect(from({ dynamicResolution: true, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 }).picked).toBe(false);
  });
  it('old saves on Auto: the game picks once, and a frame rate picked by hand is kept', () => {
    expect(from({ auto: true, fps: 30, dynamicResolution: true, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 })).toEqual({ ...R, fps: 30 });
  });
  it('a save of today goes through untouched', () => {
    const now = { ...R, adjust: true, picked: true, fps: 30, dynamicResolution: true, minScale: 0.6 }; expect(from(now)).toEqual(now);
  });
});

describe('the first pick on a new phone', () => {
  const pick = (rates: number[], guess: number, costs: number[]) => firstPick(rates, guess, async (l) => costs[l]);
  it('an iPhone 15 (5 ms a picture) is High at 60 after one look, and so is a phone at half its speed', async () => {
    let looks = 0; expect(await firstPick([60, 30], 0, async () => { looks++; return 5.1; })).toEqual({ level: 0, fps: 60 }); expect(looks).toBe(1);
    expect(await pick([60, 30], 0, [10.4])).toEqual({ level: 0, fps: 60 });
  });
  it('a slower one gets lighter graphics at 60 before fewer frames', async () => {
    expect(await pick([120, 60, 40, 30], 1, [21, 16, 11, 9])).toEqual({ level: 2, fps: 60 });
    expect(await pick([120, 60, 40, 30], 1, [21, 18, 16, 14])).toEqual({ level: 1, fps: 40 });
    expect(await pick([60, 30], 3, [90, 80, 70, 60])).toEqual({ level: 3, fps: 30 });
    expect(await pick([90, 45, 30], 1, [20, 16, 9, 8])).toEqual({ level: 1, fps: 45 });
  });
});
