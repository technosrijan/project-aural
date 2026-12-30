import { describe, expect, it } from 'vitest';
import type { FrameProbe } from '../../src/debug/frameProbe';
import { PlayLog } from '../../src/game/playLog';
import { ROUNDS, type Way, WAYS, WaysTest } from '../../src/game/waysTest';

const T = 1000 / 60;
/** a phone that loses frames only while drawing the ways named, `every` so many frames, and one that is worse in its third round */
function play(bad: Record<string, number>, leaveAt = -1) {
  let way: Way = WAYS[0], out: any[] = [], again = 0, twice = 0; const order: string[] = [], rounds: number[] = [];
  const gfx = { apart: false, msaaSamples: 4, renderer: { getContext: () => ({ flush() {} }) } } as any;
  const t = new WaysTest({ gfx, look: async (w) => { way = w; order.push(w.id); }, place: (r) => { rounds.push(r); } }, 5, { drawn() {} } as unknown as FrameProbe);
  t.start((r, s) => { out = r; again = s; });
  for (let i = 0; t.running && i < 200000; i++) {
    expect(gfx.apart).toBe(!!way.apart);
    t.drawn(() => { twice++; });
    const every = i < 400 ? 3 : bad[way.id]; // (a rough start)
    t.frame(T + (every && i % every === 0 ? T : 0), T, 2);
    if (i === leaveAt) t.interrupted();
  }
  // the first way listed is drawn for a while first, and counts for nothing
  expect(order.shift()).toBe('aa'); expect(rounds.shift()).toBe(0);
  return { by: Object.fromEntries(out.map((o) => [o.id, o])), again, order, rounds, twice, gfx };
}

describe('the anti-aliasing test', () => {
  it('finds the way that loses frames, and only that one', () => {
    const { by, order, rounds, twice, gfx } = play({ aaTwoGo: 60, aa: 300 });
    expect(by.aaTwoGo.lostPerMinute).toBeGreaterThan(50); expect(by.aaTwoGo.lostPerMinute).toBeLessThan(65);
    expect(by.aa.lostPerMinute).toBeGreaterThan(8); expect(by.aa.lostPerMinute).toBeLessThan(16);
    for (const id of ['aa2', 'off', 'offLight', 'aaSooner', 'aaNoHud', 'aaTwice']) expect(by[id].lost, id).toBe(0);
    // every way once a round, mixed, at the same place on the map as the others of its round
    expect(order.length).toBe(WAYS.length * ROUNDS);
    for (let r = 0; r < ROUNDS; r++) expect(new Set(order.slice(r * WAYS.length, (r + 1) * WAYS.length)).size).toBe(WAYS.length);
    expect(order.slice(0, 8)).not.toEqual(order.slice(8, 16)); order.forEach((o, i) => { if (i) expect(o).not.toBe(order[i - 1]); });
    expect(rounds).toEqual(order.map((_, i) => Math.floor(i / WAYS.length)));
    expect(by.aa.byRound.split(' ').length).toBe(ROUNDS); expect(by.aa.seconds).toBeGreaterThan(24);
    expect(twice).toBeGreaterThan(1500); expect(gfx.apart).toBe(false);
  });
  it('a stretch that was interrupted starts again', () => {
    const { by, again, order } = play({}, 500);
    expect(again).toBe(1); expect(order.length).toBe(WAYS.length * ROUNDS + 1);
    for (const w of WAYS) expect(by[w.id].seconds).toBeLessThan(5 * ROUNDS + 1);
  });
});

describe('leaving the game in the middle of the record of play', () => {
  it('is said, and the moments around it are not counted as lost frames', () => {
    // his match of 30 Dec: 49 and 60 ms frames on the way out, 60 and more on the way back
    const p = new PlayLog(), f = (ms: number, age = 8) => p.frame(ms, T, 2, 0, 1, 1, age, 0, 0, 0, 1);
    for (let i = 0; i < 1000; i++) f(T);
    f(49); f(60); p.away(20_000); p.back(30_465); f(T, 10_465); f(60); f(45); for (let i = 0; i < 57; i++) f(T);
    for (let i = 0; i < 1000; i++) f(T);
    const s = p.summary() as any;
    expect(s.missedFrames).toBe(0); expect(s.leftTheGame).toBe('16.2s for 10s'); expect(s.gyro.stopped).toBe('');
    expect(s.frames).toBe(1000 + 2 - 30 + 1000);
    for (let i = 0; i < 4000; i++) f(T);
    expect((p.summary() as any).frames).toBe(3600); expect((p.summary() as any).leftTheGame).toBeUndefined();
  });
});
