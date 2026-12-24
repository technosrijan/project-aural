import type { LayoutGeom } from '../sim/fromLayout';
import { Mat, type Box } from '../sim/mapTypes';
import { Frame, type Geo } from './geo';

/**
 * Callout signs: each place name from the layout goes on the nearest street-facing
 * wall, above head height (2.75 to 3.3 m), so the names players call out are
 * written on the map itself. Pure TypeScript, so the tests and the town kit can use it.
 */
export interface SignPlate {
  text: string;
  /** a shop's own sign: its colours, picture and shape (none: a callout plate in the map's colours) */
  look?: SignLook;
  /** centre of the plate's face */
  x: number; y: number; z: number;
  /** the way the plate faces (out of its wall) */
  nx: number; nz: number;
  w: number; h: number;
}

/** how a shop sign is painted. icon: one of the pictures in render/signIcons.ts; square: a hanging sign, the picture over the name; poster: a big picture with the name along the foot */
export interface SignLook { text: string; /** the same name in the town's own writing, set before it on a board */ own?: string; icon?: string; bg: number; fg: number; square?: boolean; poster?: boolean; /** widest it is drawn, metres */ w?: number; /** how many shops came before it: neighbours are built differently by it */ turn?: number }

/** how many letters wide a word stands: vowel signs and other marks sit on their letter and take no room of their own */
export const letters = (s: string): number => [...s.replace(/\p{M}/gu, '')].length;
/** width over height of a name board that fits its words */
export const boardAspect = (l: SignLook) => 0.7 + (l.icon ? 0.95 : 0) + [...l.text].length * 0.62 + (l.own ? letters(l.own) * 0.78 + 0.3 : 0);

export const SIGN_H = 0.5;
export const SIGN_Y = 3.02;
/** how far the plate stands off its wall */
export const SIGN_D = 0.2;

const DIRS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** sign width for a text: a fixed margin plus about 0.27 m a character */
export const signWidth = (text: string) => 0.5 + [...text].length * 0.27;

export function placeCallouts(geom: LayoutGeom): SignPlate[] {
  const out: SignPlate[] = [];
  const wallAt = (x: number, z: number) => geom.heightAt(x, z) > SIGN_Y + SIGN_H;
  const open = (x: number, z: number) => geom.heightAt(x, z) === 0;
  for (const c of geom.layout.callouts ?? []) {
    const w = signWidth(c.text);
    let best: SignPlate | null = null, bestD = Infinity;
    for (const [dx, dz] of DIRS) {
      // walk out until a wall
      let d = 0;
      while (d < 9 && !wallAt(c.x + dx * d, c.z + dz * d)) d += 0.1;
      if (d >= 9 || d >= bestD) continue;
      // the face is at the last open point; step back to the exact cell edge
      let fx = c.x + dx * d, fz = c.z + dz * d;
      for (let k = 0; k < 10 && wallAt(fx - dx * 0.01, fz - dz * 0.01); k++) { fx -= dx * 0.01; fz -= dz * 0.01; }
      // the wall must run the plate's whole width, with street in front of it
      const tx = -dz, tz = dx;
      const fits = (s: number) => {
        for (let q = -w / 2 - 0.1; q <= w / 2 + 0.1; q += 0.1) {
          const px = fx + tx * (s + q), pz = fz + tz * (s + q);
          if (!wallAt(px + dx * 0.05, pz + dz * 0.05) || !open(px - dx * 0.25, pz - dz * 0.25)) return false;
        }
        return true;
      };
      let shift: number | null = null;
      for (let s = 0; s <= 4 && shift === null; s += 0.25) {
        if (fits(s)) shift = s; else if (fits(-s)) shift = -s;
      }
      if (shift === null) continue;
      bestD = d;
      best = { text: c.text, x: fx + tx * shift - dx * SIGN_D, y: SIGN_Y, z: fz + tz * shift - dz * SIGN_D, nx: -dx, nz: -dz, w, h: SIGN_H };
    }
    if (best) out.push(best);
  }
  return out;
}

/** The space each plate takes, so the town kit keeps lanterns, doors and signs of its own clear of it. */
export function signBoxes(plates: readonly SignPlate[]): Box[] {
  return plates.map((p) => {
    const alongX = Math.abs(p.nz) > 0.5;
    const sx = alongX ? p.w + 0.6 : 0.6, sz = alongX ? 0.6 : p.w + 0.6;
    return { cx: p.x - p.nx * 0.05, cy: p.y, cz: p.z - p.nz * 0.05, sx, sy: p.h + 0.1, sz, rx: 0, mat: Mat.Sign, collide: false };
  });
}

/** two small iron brackets holding each plate off its wall (drawn with the scenery) */
export function signBrackets(plates: readonly SignPlate[], g: Geo): void {
  for (const p of plates) {
    const f = new Frame([p.x - p.nx * SIGN_D, 0, p.z - p.nz * SIGN_D], [p.nz, 0, -p.nx], [p.nx, 0, p.nz]);
    for (const s of [-p.w / 2 + 0.25, p.w / 2 - 0.25]) {
      f.box(g, s - 0.03, s + 0.03, p.y - 0.05, p.y + 0.05, 0, SIGN_D - 0.04, Mat.Metal, {});
      f.box(g, s - 0.06, s + 0.06, p.y - 0.12, p.y + 0.12, 0, 0.015, Mat.Metal, { skip: 1 });
    }
  }
}
