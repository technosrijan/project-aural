import { describe, expect, it } from 'vitest';
import { BACKED, gather, readSave, restore, saveFile, sum, sumUp, unpack } from '../../src/platform/save';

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

const AT = Date.UTC(2026, 11, 24, 2, 17);
/** a text copy as Aural made them for a day, before there were save files */
function pack(b: Record<string, string>): string {
  const body = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(b))));
  return `AURAL-COPY-1:${body}:${sum(body)}`;
}

describe('save files', () => {
  it('bring everything the game remembers back, and nothing of another page', () => {
    const old = store({ ...MINE, [BACKED]: '5', 'other.site': 'x' }), fresh = store({ 'aural.setup': '1', 'aural.playTurned': '1', 'other.site': 'y' });
    const got = readSave(saveFile(gather(old), AT));
    expect([got.sure, got.at]).toEqual([true, AT]);
    restore(fresh, got.data);
    const now: Record<string, string> = fresh.all();
    expect(Object.keys(now).sort()).toEqual([...Object.keys(MINE), 'other.site'].sort());
    for (const [k, v] of Object.entries(MINE)) expect(now[k]).toBe(v);
  });
  it('say what is in them before anything is replaced', () => {
    const p = { ...MINE, 'aural.profile': JSON.stringify({ xp: 9120, matches: 41, wins: 20, kills: 300, recent: [{ at: 1000 }, { at: 3000 }, null, { at: 'x' }] }) };
    expect(sumUp(p)).toEqual({ name: 'শ্রী 🎸', xp: 9120, matches: 41, wins: 20, kills: 300, last: 3000 });
    expect(sumUp({})).toEqual({ name: '', xp: 0, matches: 0, wins: 0, kills: 0, last: 0 });
  });
  it('are refused when damaged, foreign or from a newer game', () => {
    const t = saveFile(MINE, AT), f = JSON.parse(t);
    for (const bad of [t.slice(0, -40), t.slice(0, 200), JSON.stringify({ ...f, data: {} }), JSON.stringify({ ...f, data: { ...MINE, 'evil.key': '1' } }), JSON.stringify({ ...f, data: { ...MINE, 'aural.profile': '[]' } })]) expect(() => readSave(bad)).toThrow(/damaged/);
    for (const bad of ['', 'hello', '[]', 'null', '{"gyro":{}}']) expect(() => readSave(bad)).toThrow(/isn’t an Aural save/);
    expect(() => readSave(JSON.stringify({ ...f, version: 2 }))).toThrow(/newer Aural/);
  });
  it('still open when a letter changed but all of it reads, and say so', () => {
    expect(readSave(saveFile(MINE, AT).replace('kestrel', 'kestrol')).sure).toBe(false);
  });
});

describe('text copies from before save files', () => {
  it('are read as iOS gave them back, the start in small letters, also from inside a file', () => {
    const t = pack(MINE);
    for (const x of [t, t.replace('AURAL-COPY-1', 'aural-copy-1'), t.replace('AURAL-COPY-1:', 'aural\u2013copy\u20141: '), t.slice(13)]) {
      expect(unpack(x)).toEqual({ data: MINE, sure: true });
      expect(readSave(x)).toEqual({ data: MINE, sure: true });
    }
  });
  it('reads a copy that a notes app broke into lines or that has words around it', () => {
    const t = pack(MINE);
    expect(unpack('  my copy:\n' + t.replace(/(.{60})/g, '$1\n\u200b') + '\n')).toEqual({ data: MINE, sure: true });
    expect(unpack('“' + t + '”').data).toEqual(MINE);
  });
  it('takes a whole copy whose closing check is lost or wrong, and says it isn’t sure', () => {
    const t = pack(MINE);
    expect(unpack(t.slice(0, t.lastIndexOf(':')))).toEqual({ data: MINE, sure: false });
    expect(unpack(t.slice(0, -2) + 'zz')).toEqual({ data: MINE, sure: false });
  });
  it('refuses a bad paste', () => {
    const t = pack(MINE);
    for (const bad of ['', 'hello', 'https://example.com/a', '{"gyro":{}}', t.slice(0, -40), t.slice(0, 300), t.slice(0, 60) + t.slice(200),
      pack({}), pack({ 'evil.key': '1' }), pack({ 'aural.profile': 'not json' }), pack({ 'aural.profile': '[]' }), pack({ 'aural.name': 7 as unknown as string })]) expect(() => unpack(bad)).toThrow();
    expect(() => unpack('https://example.com/a')).toThrow(/web link/);
    expect(() => unpack('hello there')).toThrow(/begins with “hello there”/);
  });
  it('puts everything back when the phone won’t store the save', () => {
    const here = { 'aural.name': 'here', 'aural.profile': '{"xp":5}', 'aural.map': 'kora' }, s = store(here, 120);
    expect(() => restore(s, MINE)).toThrow(/Nothing was changed/);
    expect(s.all()).toEqual(here);
  });
});
