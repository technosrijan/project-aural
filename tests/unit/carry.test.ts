import { describe, expect, it } from 'vitest';
import { gather, pack, restore, sumUp, unpack } from '../../src/platform/carry';

/** localStorage, with a limit on how much it takes */
function store(init: Record<string, string> = {}, room = Infinity) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { if ([...m].reduce((a, [q, x]) => a + (q === k ? 0 : x.length), v.length) > room) throw new Error('full'); m.set(k, v); },
    all: () => Object.fromEntries(m),
  };
}
const MINE = {
  'aural.profile': JSON.stringify({ agent: 5, xp: 9120, matches: 41, daily: { day: '2026-12-24', list: [{ id: 'heads', prog: 3 }] } }),
  'aural.tuning.v2': JSON.stringify({ gyro: { mode: 'always', sensitivity: 2.5 }, hud: { fireLeft: { x: 0.1 } }, saved: ['meu layout ✓'] }),
  'aural.finishes': '{"3":2}', 'aural.lobbyGun': 'kestrel', 'aural.name': 'শ্রী 🎸', 'aural.map': 'hanabi', 'aural.setup': '1',
};

describe('moving to a new icon', () => {
  it('carries everything the game remembers across, and nothing of another page', () => {
    const old = store({ ...MINE, 'other.site': 'x' }), fresh = store({ 'aural.setup': '1', 'aural.playTurned': '1', 'other.site': 'y' });
    restore(fresh, unpack(pack(gather(old))));
    expect(fresh.all()).toEqual({ ...MINE, 'other.site': 'y' });
    expect(sumUp(gather(fresh))).toEqual({ xp: 9120, matches: 41, name: 'শ্রী 🎸' });
  });
  it('reads a copy that a notes app broke into lines or that has words around it', () => {
    const t = pack(MINE);
    expect(unpack('  my copy:\n' + t.replace(/(.{60})/g, '$1\n') + '\n')).toEqual(MINE);
  });
  it('refuses a bad paste', () => {
    const t = pack(MINE);
    for (const bad of ['', 'hello', '{"gyro":{}}', t.slice(0, -40), t.slice(0, 200) + 'A' + t.slice(201), t.replace('AURAL-COPY-1', 'AURAL-COPY-9'),
      pack({}), pack({ 'evil.key': '1' }), pack({ 'aural.profile': 'not json' }), pack({ 'aural.profile': '[]' }), pack({ 'aural.name': 7 as unknown as string })]) expect(() => unpack(bad)).toThrow();
  });
  it('puts everything back when the phone won’t store the copy', () => {
    const here = { 'aural.name': 'here', 'aural.profile': '{"xp":5}', 'aural.map': 'kora' }, s = store(here, 120);
    expect(() => restore(s, MINE)).toThrow(/Nothing was changed/);
    expect(s.all()).toEqual(here);
  });
});
