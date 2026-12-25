import type { ModeId } from '../sim/modes';

/** Who plays on which side of a friends match: the host's team first, up to a full side, then the other. */
export interface Seat { id: string; squad: number }

/** the most people one side holds */
export const sideCap = (kind: ModeId): number => (kind === 'duel' ? 2 : 5);

/** the side someone who has just joined gets */
export function sideFor(players: readonly Seat[], kind: ModeId): 0 | 1 {
  return players.filter((p) => p.squad === 0).length < sideCap(kind) ? 0 : 1;
}

/** moves whoever doesn't fit on their side to the other one while it has room (the mode changed to one with smaller sides) */
export function settleSides(players: Seat[], kind: ModeId): void {
  const cap = sideCap(kind), taken = [0, 0];
  for (const p of players) {
    const s = p.squad ? 1 : 0;
    if (taken[s] >= cap && taken[1 - s] < cap && p.id !== 'host') p.squad = 1 - s;
    taken[p.squad ? 1 : 0]++;
  }
}

/** Switch: to the other side, unless that one is full; the host stays, as the first side is the host's own */
export function switchSide(players: readonly Seat[], id: string, kind: ModeId): boolean {
  const p = players.find((q) => q.id === id);
  if (!p || id === 'host') return false;
  const to = p.squad ? 0 : 1;
  if (players.filter((q) => q.squad === to).length >= sideCap(kind)) return false;
  p.squad = to;
  return true;
}

/** players a side: what the host picked, or as many as the fuller side has people, so nobody plays short of a match */
export const sideSize = (picked: number, a: number, b: number, kind: ModeId): number => Math.min(sideCap(kind), Math.max(picked, a, b));
