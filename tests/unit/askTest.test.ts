import { describe, expect, it } from 'vitest';
import { type AskId, ASKS, Asker, AskTest, decide, ROUNDS } from '../../src/game/askTest';

const T = 1000 / 60;
const fake = (log: string[]) => ({ SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, fenceSync: () => { log.push('marker'); return {} as WebGLSync; }, flush: () => { log.push('flush'); }, getSyncParameter: () => { log.push('ask'); return log.filter((x) => x === 'ask').length % 3 ? 0 : 3; }, deleteSync: () => { log.push('gone'); } });

describe('the lost frames check', () => {
  it('goes through every way in every round, never the same twice in a row, and finds the ones that lose frames', () => {
    const log: string[] = [], seen: AskId[] = []; let n = 0, out: any = null; const places: number[] = [];
    const ask = { asks: 0, askMs: 0, awakeMs: 0, done: [] as number[], drawn: (id: AskId) => { if (seen[seen.length - 1] !== id) seen.push(id); }, stop: () => log.push('stop') };
    const t = new AskTest({ gl: () => fake(log) as any, place: (r) => places.push(r) }, 5, ask as unknown as Asker);
    t.start((r) => { out = r; });
    while (t.running && n < 60 * 400) { const w = t.way; t.drawn(0); n++; t.frame(w === 'now' || w === 'marker' ? (n % 45 === 0 ? T * 2 : T) : T, T, 2); }
    expect(t.running).toBe(false); expect(log).toEqual(['stop']); expect(t.seconds).toBeLessThan(200);
    expect(seen).toHaveLength(ASKS.length * ROUNDS); // (the seconds before it run as the first, 'now')
    expect(new Set(places)).toEqual(new Set([0, 1, 2, 3, 4]));
    const lost = Object.fromEntries(out.map((x: any) => [x.id, x.lostPerMinute]));
    expect(lost.now).toBeGreaterThan(60); expect(lost.marker).toBeGreaterThan(60); expect(lost.few).toBe(0); expect(lost.awake).toBe(0);
    expect(decide(out)).toMatchObject({ answer: 'cheap cure', take: 'fifth' });
  });
  it('asks as each way says, and leaves no marker behind', async () => {
    const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
    for (const [id, marks, asked] of [['now', 0, false], ['marker', 1, false], ['few', 1, true], ['always', 1, true], ['awake', 0, false], ['fifth', 1, true]] as const) {
      const log: string[] = [], a = new Asker(() => fake(log) as any);
      a.drawn(id, performance.now()); for (let i = 0; i < 40 && !(asked ? a.done.length : id !== 'awake' || a.awakeMs); i++) await rest(10); a.stop();
      expect(log.filter((x) => x === 'marker'), id).toHaveLength(marks); expect(log.includes('ask'), id).toBe(asked);
      expect(log.filter((x) => x === 'gone'), id).toHaveLength(marks); expect(a.done, id).toHaveLength(asked ? 1 : 0);
      if (id === 'awake') expect(a.awakeMs).toBeGreaterThan(0);
    }
    const left: string[] = [], b = new Asker(() => fake(left) as any); b.drawn('few', performance.now()); b.drawn('marker', performance.now()); await rest(40); b.stop();
    expect(left.includes('ask')).toBe(false);
    const log: string[] = [], a = new Asker(() => fake(log) as any); for (let i = 0; i < 10; i++) a.drawn('fifth', performance.now()); a.stop();
    expect(log.filter((x) => x === 'marker')).toHaveLength(2);
  });
  it('says beforehand what each result means', () => {
    const r = (now: number, marker: number, fifth: number, few: number, always: number, awake: number) => decide(Object.entries({ now, marker, fifth, few, always, awake }).map(([id, lostPerMinute]) => ({ id: id as AskId, lostPerMinute })));
    expect(r(90, 80, 70, 12, 0, 60)).toMatchObject({ answer: 'cheap cure', take: 'few' });
    expect(r(90, 10, 0, 0, 0, 60)).toMatchObject({ answer: 'cheap cure', take: 'marker' });
    expect(r(90, 80, 70, 60, 5, 5)).toMatchObject({ answer: 'costly cure', take: 'always' });
    expect(r(90, 80, 70, 60, 50, 5)).toMatchObject({ answer: 'costly cure', take: 'awake' });
    expect(r(90, 80, 70, 60, 50, 40).answer).toBe('no cure'); expect(r(20, 0, 0, 0, 0, 0).answer).toBe('no answer'); expect(r(1100, 700, 700, 700, 0, 0).answer).toBe('no answer');
  });
});
