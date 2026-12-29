/**
 * A gun loaded a shell at a time (the Bulwark): when each one goes in, shared by the simulation, which counts it
 * then (sim/weapons.ts), and by the hands that put it there (reloads.ts). Milliseconds.
 */
export interface ShellTimes {
  /** from the start until the hand has the first shell on its way up */
  first: number;
  /** more before that when the gun is empty: the pump is drawn back first, and stays back */
  open: number;
  /** a shell, from below the picture to the next one */
  each: number;
  /** how far into that it is in the gun, and counts */
  home: number;
  /** from empty: the hand back on the pump and the pump slammed shut; only then can it fire */
  close: number;
  /** the gun comes back up */
  end: number;
  /** rounds left and the trigger pulled: how long until the shot */
  stop: number;
}
export const BULWARK_SHELLS: ShellTimes = { first: 300, open: 230, each: 440, home: 320, close: 290, end: 230, stop: 130 };

/** how long it takes to put n shells in */
export const shellsMs = (s: ShellTimes, n: number, empty: boolean): number => s.first + n * s.each + (empty ? s.open + s.close : 0) + s.end;
/** when shell i (from 0) is in, from the start of the reload */
export const shellInMs = (s: ShellTimes, i: number, empty: boolean): number => s.first + (empty ? s.open : 0) + i * s.each + s.home;
