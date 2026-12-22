/**
 * Material slots for the guns. Every vertex of a gun model names a slot (and a
 * shade that lightens or darkens it a little); the colour, roughness, metalness
 * and glow of each slot come from a small table the gun shader reads. A finish
 * (a skin) only swaps colours in that table, so changing it costs nothing and
 * every finish fits every gun.
 *
 * Slots 0..10 are the paintable ones (FINISH_SLOTS in catalog.ts, same order);
 * the rest are fixed: brass, shells, the gloves and sleeves, and the dark inside of a bore or a tube.
 */
import { CATALOG, FINISH_SLOTS, type Finish, type FinishSlot } from './catalog';

export const SLOT = {
  paintA: 0, paintB: 1, accent: 2, metal: 3, polymer: 4, grip: 5, glow: 6, lens: 7, steel: 8, wood: 9, dot: 10,
  brass: 11, shellRed: 12, glove: 13, glovePad: 14, sleeve: 15, cuff: 16, sleeveGlow: 17, amber: 18, void: 19,
} as const;
export type SlotName = keyof typeof SLOT;
export const SLOT_COUNT = 20;

/** colour, roughness, metalness, glow (0..1) per slot */
export interface SlotLook { color: number; rough: number; metal: number; glow: number; }

/** The defaults every gun starts from, before its finish. */
export const SLOT_DEFAULTS: SlotLook[] = (() => {
  const t: SlotLook[] = [];
  const set = (s: number, color: number, rough: number, metal = 0, glow = 0) => { t[s] = { color, rough, metal, glow }; };
  set(SLOT.paintA, 0x3a434d, 0.48, 0.2);
  set(SLOT.paintB, 0xa98f69, 0.58, 0.0);
  set(SLOT.accent, 0xa08a5c, 0.34, 1);
  set(SLOT.metal, 0x4d535c, 0.4, 1);
  set(SLOT.polymer, 0x2a2e35, 0.6, 0.12);
  set(SLOT.grip, 0x23262b, 0.9, 0);
  set(SLOT.glow, 0x3ff2df, 0.5, 0, 1);
  set(SLOT.lens, 0x0f2e3a, 0.06, 0.7);
  set(SLOT.steel, 0x9aa1aa, 0.28, 1);
  set(SLOT.wood, 0x8a5233, 0.62, 0);
  set(SLOT.dot, 0xff3b3b, 0.5, 0, 1);
  set(SLOT.brass, 0xc39a4e, 0.3, 1);
  set(SLOT.shellRed, 0xb23a2e, 0.55, 0);
  set(SLOT.glove, 0x2b2d33, 0.85, 0);
  set(SLOT.glovePad, 0x4a5562, 0.6, 0.1);
  set(SLOT.sleeve, 0x323b47, 0.95, 0);
  set(SLOT.cuff, 0x21272f, 0.9, 0);
  set(SLOT.sleeveGlow, 0x3ff2df, 0.5, 0, 1);
  set(SLOT.amber, 0xffc85a, 0.5, 0, 1);
  set(SLOT.void, 0x0a0b0d, 1);
  for (let i = 0; i < SLOT_COUNT; i++) t[i] ??= { color: 0xff00ff, rough: 0.5, metal: 0, glow: 0 };
  return t;
})();

/** The full slot table for a gun wearing a finish (finish 0 is the gun's default look). */
export function slotTable(gun: number, finish = 0): SlotLook[] {
  const spec = CATALOG[gun] ?? CATALOG[0];
  const t = SLOT_DEFAULTS.map((s) => ({ ...s }));
  const apply = (f: Finish | undefined) => {
    if (!f) return;
    for (const k of Object.keys(f.colors) as FinishSlot[]) {
      const i = FINISH_SLOTS.indexOf(k);
      if (i >= 0 && f.colors[k] !== undefined) t[i].color = f.colors[k]!;
    }
  };
  apply(spec.finishes[0]);
  if (finish > 0) apply(spec.finishes[finish]);
  return t;
}

/** How much bare metal shows on worn edges for a gun's finish. */
export function finishWear(gun: number, finish = 0): number {
  const spec = CATALOG[gun] ?? CATALOG[0];
  return spec.finishes[finish]?.wear ?? spec.finishes[0]?.wear ?? 0.35;
}
