/**
 * What the game needs to know about a gun's model besides its triangles. The numbers are
 * written by the workshop (scripts/guns) into guns.gen.json, one entry per gun.
 */
export type V3 = [number, number, number];

/** How the action moves when the gun fires. */
export const enum Action { Carrier = 0, Slide = 1, Pump = 2, Bolt = 3, Cylinder = 4 }
