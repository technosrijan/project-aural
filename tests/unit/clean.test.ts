import { describe, expect, it } from 'vitest';
import { cleanLobby, cleanName, cleanSettings, cleanStart } from '../../src/net/clean';
import { esc } from '../../src/ui/esc';
import { RULES_DEFAULTS } from '../../src/sim/match';
import { levelOf, readProfile } from '../../src/ui/profile';

const lobby = { code: 'ABCD', map: 'kora', kind: 'strike', size: 5, length: 'full', fill: false, difficulty: 'easy', playing: true,
  players: [{ id: 'host', name: 'Riju', squad: 0, agent: 2, gun: 3, finish: 1, in: true }, { id: 'a1b2c3', name: 'Dev', squad: 1, agent: 7, gun: -1, finish: 0, in: false }] };
const list = [{ name: 'Riju', team: 0, squad: 0, remote: false, look: 2 }, { name: 'Dev', team: 1, squad: 4, remote: true, look: -1 }];

describe('what other phones send', () => {
  it('a sound lobby and a sound start come through as they are', () => {
    expect(cleanLobby(JSON.parse(JSON.stringify(lobby)), 'ABCD')).toEqual(lobby);
    const start = { t: 'start', you: 1, kind: 'ffa', rules: { ...RULES_DEFAULTS, killTarget: 25 }, map: 'taj', list };
    expect(cleanStart(JSON.parse(JSON.stringify(start)))).toEqual(start);
  });
  it('a map this version doesn’t have is no lobby and no match', () => {
    for (const map of ['moon', '__proto__', 'constructor', 7, null]) { expect(cleanLobby({ ...lobby, map }, 'ABCD')).toBeNull(); expect(cleanStart({ you: 1, kind: 'ffa', rules: {}, map, list })).toBeNull(); }
  });
  it('rubbish becomes something that can be played, or nothing', () => {
    for (const v of [null, 5, 'x', [], { map: 'kora', players: 'no', size: 'big', kind: {} }]) expect(() => { cleanLobby(v, 'ABCD'); cleanStart(v); cleanSettings(v); }).not.toThrow();
    expect(cleanLobby({ map: 'kora', players: [null, 3, { id: '<img>', name: { a: 1 }, agent: 999, gun: 1e9 }] }, 'ABCD')).toMatchObject({ kind: 'tdm', size: 3, players: [{ id: 'img', name: 'Player', agent: 0, gun: -1 }] });
    expect(cleanStart({ map: 'kora', you: 1, list: [...list, ...Array(30).fill(list[1])] })).toBeNull();
    expect(cleanStart({ map: 'kora', you: 5, list })).toBeNull();
    expect(cleanStart({ map: 'kora', you: 1, list, rules: { roundS: 'long', buyS: -4 } })!.rules).toMatchObject({ roundS: RULES_DEFAULTS.roundS, buyS: 0 });
  });
  it('a name is one short line, and never a piece of the page', () => {
    expect(cleanName('  Riju\n\u202e<b>and a very long rest  ')).toBe('Riju<b>and a ver');
    expect(cleanName(12)).toBe('Player');
    expect(esc('<img src=x onerror="go()">&')).not.toMatch(/[<>"]|&(?!#)/);
  });
});

describe('a damaged profile', () => {
  it('starts what is broken again and keeps the rest', () => {
    const p = readProfile({ agent: 99, xp: 6705, wins: null, kills: 'many', modes: 3, recent: [null, { map: 'taj', kind: 'tdm', won: 1, k: 9, d: 2, at: 5 }], daily: null });
    expect(p).toMatchObject({ agent: 0, xp: 6705, wins: 0, kills: 0, modes: {}, daily: { list: [] } });
    expect(p.recent[1]).toEqual({ map: 'taj', kind: 'tdm', won: 1, k: 9, d: 2, at: 5 });
    for (const v of [null, 7, 'x', { xp: Infinity }, { xp: 1e300, daily: { day: 'x', list: [null, null, null] } }]) expect(levelOf(readProfile(v).xp).level).toBeLessThan(2000);
  });
});
