/**
 * A blind test on your own phone: the same picture drawn in two ways, called 1 and 2, and which is which is drawn by lot
 * once for each phone. Until one is picked the game draws as it always has.
 *
 * The two differ in how the agents' poses reach the graphics chip (posesAsNumbers in render/charMat.ts). The code that
 * goes with a set of figures says which one was on, without giving it away to whoever plays: k as ever, m the new way.
 */
export interface SavedWay { pick: number; swap: boolean }

export class WayTest {
  pick = 0;
  /** the new way is number 1 */
  readonly swap: boolean;
  constructor(saved: Partial<SavedWay> | null = null, lot: () => number = Math.random) {
    const ok = !!saved && typeof saved.swap === 'boolean';
    this.swap = ok ? saved!.swap! : lot() < 0.5;
    if (ok && (saved!.pick === 1 || saved!.pick === 2)) this.pick = saved!.pick;
  }
  save(): SavedWay { return { pick: this.pick, swap: this.swap }; }
  /** is number n the new way (0: nothing picked yet, so no) */
  isNew(n = this.pick): boolean { return n > 0 && (n === 1) === this.swap; }
  get code(): string { return (this.pick || '-') + (this.isNew() ? 'm' : 'k'); }
  /** what 1 and 2 stand for, in that order */
  get order(): string { return this.swap ? 'mk' : 'km'; }
}
