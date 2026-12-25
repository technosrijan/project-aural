import { Mat, type Box } from '../sim/map';

/**
 * The skyline of buildings outside the arena and the ground under it. Visual only.
 * (The town inside is dressed by src/world/townKit.ts.)
 */

const ARENA = { x0: -41, x1: 41, z0: -72.5, z1: 81 };

function mk(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: Mat): Box {
  return { cx, cy, cz, sx, sy, sz, rx: 0, mat, collide: false };
}

/** seeded, so the skyline is the same every load */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Lamp { x: number; y: number; z: number; nx: number; nz: number; }

export function buildDecor(backdrop: 'town' | 'peaks' | 'sea' | 'garden' = 'town'): { decor: Box[]; lamps: Lamp[] } {
  const decor: Box[] = [];
  const lamps: Lamp[] = [];
  // a cliff-top arena (the cliffs, cloud sea and peaks are dressing: src/world/landmarks.ts)
  if (backdrop !== 'town' && backdrop !== 'garden') return { decor, lamps };
  // skyline: blocks of buildings around the outside, taller further out
  const r = rng(20261217), low = backdrop === 'garden' ? 0.5 : 1; // nothing by the garden stands taller than its gate
  const ring = (fixed: number, from: number, to: number, alongX: boolean, out: number) => {
    let p = from;
    while (p < to) {
      const w = 6 + r() * 9;
      const depth = 7 + r() * 8;
      const h = (9 + r() * 12 + (r() < 0.15 ? 10 : 0)) * low;
      const gapOut = 2 + r() * 6;
      const c = fixed + out * (gapOut + depth / 2);
      const mid = p + w / 2;
      if (alongX) decor.push(mk(mid, h / 2, c, w, h, depth, Mat.Facade));
      else decor.push(mk(c, h / 2, mid, depth, h, w, Mat.Facade));
      // a roof cap and sometimes a small tower on top
      if (alongX) decor.push(mk(mid, h + 0.2, c, w + 0.4, 0.4, depth + 0.4, Mat.Roof));
      else decor.push(mk(c, h + 0.2, mid, depth + 0.4, 0.4, w + 0.4, Mat.Roof));
      if (r() < 0.3 && low === 1) {
        const tw = 2 + r() * 2, th = 3 + r() * 5;
        if (alongX) decor.push(mk(mid + (r() - 0.5) * 2, h + th / 2, c, tw, th, tw, Mat.Facade));
        else decor.push(mk(c, h + th / 2, mid + (r() - 0.5) * 2, tw, th, tw, Mat.Facade));
      }
      p += w + 0.5 + r() * 3;
    }
  };
  // (a landmark's garden lies open to the north)
  if (backdrop === 'town') ring(ARENA.z0, ARENA.x0 - 20, ARENA.x1 + 20, true, -1);
  ring(ARENA.z1, ARENA.x0 - 20, ARENA.x1 + 20, true, 1);
  ring(ARENA.x0, ARENA.z0 - 4, ARENA.z1 + 4, false, -1);
  ring(ARENA.x1, ARENA.z0 - 4, ARENA.z1 + 4, false, 1);
  // ground outside so the skyline doesn't float
  decor.push(mk(0, -0.55, 4, 200, 1, 260, Mat.Floor));
  return { decor, lamps };
}

export function insideArena(x: number, z: number): boolean {
  return x > ARENA.x0 && x < ARENA.x1 && z > ARENA.z0 && z < ARENA.z1;
}
