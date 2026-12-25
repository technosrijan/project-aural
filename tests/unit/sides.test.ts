import { describe, expect, it } from 'vitest';
import { settleSides, sideFor, sideSize, switchSide, type Seat } from '../../src/net/sides';

const room = (n: number, kind: 'tdm' | 'duel' | 'strike'): Seat[] => {
  const p: Seat[] = [{ id: 'host', squad: 0 }];
  for (let i = 1; i <= n; i++) p.push({ id: `f${i}`, squad: sideFor(p, kind) });
  return p;
};
const sides = (p: Seat[]) => p.map((q) => q.squad).join('');

describe('friends and their sides', () => {
  it('friends join the host\'s team until it is full, then the other', () => {
    expect(sides(room(4, 'tdm'))).toBe('00000');
    expect(sides(room(7, 'strike'))).toBe('00000111');
    expect(sides(room(3, 'duel'))).toBe('0011');
  });
  it('Switch moves one person, and never into a full side', () => {
    const p = room(5, 'tdm');
    expect(switchSide(p, 'f2', 'tdm')).toBe(true); expect(sides(p)).toBe('001001');
    expect(switchSide(p, 'f2', 'tdm')).toBe(true); expect(sides(p)).toBe('000001');
    expect(switchSide(p, 'f5', 'tdm')).toBe(false); expect(sides(p)).toBe('000001');
    expect(switchSide(p, 'nobody', 'tdm')).toBe(false);
  });
  it('a mode with smaller sides moves the rest over, and the host stays', () => {
    const p = room(3, 'tdm'); settleSides(p, 'duel'); expect(sides(p)).toBe('0011');
    const q = room(6, 'tdm'); settleSides(q, 'duel'); expect(q[0].squad).toBe(0);
  });
  it('a team bigger than the players a side the host picked still plays whole, against as many', () => {
    expect(sideSize(3, 5, 0, 'tdm')).toBe(5); expect(sideSize(3, 1, 4, 'strike')).toBe(4);
    expect(sideSize(5, 1, 0, 'tdm')).toBe(5); expect(sideSize(1, 2, 0, 'duel')).toBe(2);
  });
});
