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

export function buildDecor(backdrop: 'town' | 'peaks' = 'town'): { decor: Box[]; lamps: Lamp[] } {
  const decor: Box[] = [];
  const lamps: Lamp[] = [];
  if (backdrop === 'peaks') {
    // the arena stands on a cliff top: sheer rock falls away on every side to a sea of cloud
    // far below (the snow peaks beyond it are dressing, src/world/landmarks.ts)
    const d = 60, x0 = ARENA.x0, x1 = ARENA.x1, z0 = ARENA.z0, z1 = 50;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, l = z1 - z0;
    decor.push(mk(cx, -d / 2 - 0.05, cz, w + 2, d, l + 2, Mat.Bark));
    // a ledge of rock steps down and out under the walls, so the edge reads as a cliff, not a cut
    const r = rng(20261220);
    for (let k = 0; k < 26; k++) {
      const side = k % 4, t = r(), dd = 3 + r() * 6, hh = 4 + r() * 10, ww = 6 + r() * 10;
      const y = -2 - r() * 8 - hh / 2;
      if (side === 0) decor.push(mk(x0 + t * w, y, z0 - dd / 2, ww, hh, dd, Mat.Bark));
      else if (side === 1) decor.push(mk(x0 + t * w, y, z1 + dd / 2, ww, hh, dd, Mat.Bark));
      else if (side === 2) decor.push(mk(x0 - dd / 2, y, z0 + t * l, dd, hh, ww, Mat.Bark));
      else decor.push(mk(x1 + dd / 2, y, z0 + t * l, dd, hh, ww, Mat.Bark));
    }
    // the cloud sea
    decor.push(mk(0, -34, cz, 900, 1, 900, Mat.Stone));
    return { decor, lamps };
  }
  // skyline: blocks of buildings around the outside, taller further out
  const r = rng(20261217);
  const ring = (fixed: number, from: number, to: number, alongX: boolean, out: number) => {
    let p = from;
    while (p < to) {
      const w = 6 + r() * 9;
      const depth = 7 + r() * 8;
      const h = 9 + r() * 12 + (r() < 0.15 ? 10 : 0);
      const gapOut = 2 + r() * 6;
      const c = fixed + out * (gapOut + depth / 2);
      const mid = p + w / 2;
      if (alongX) decor.push(mk(mid, h / 2, c, w, h, depth, Mat.Facade));
      else decor.push(mk(c, h / 2, mid, depth, h, w, Mat.Facade));
      // a roof cap and sometimes a small tower on top
      if (alongX) decor.push(mk(mid, h + 0.2, c, w + 0.4, 0.4, depth + 0.4, Mat.Roof));
      else decor.push(mk(c, h + 0.2, mid, depth + 0.4, 0.4, w + 0.4, Mat.Roof));
      if (r() < 0.3) {
        const tw = 2 + r() * 2, th = 3 + r() * 5;
        if (alongX) decor.push(mk(mid + (r() - 0.5) * 2, h + th / 2, c, tw, th, tw, Mat.Facade));
        else decor.push(mk(c, h + th / 2, mid + (r() - 0.5) * 2, tw, th, tw, Mat.Facade));
      }
      p += w + 0.5 + r() * 3;
    }
  };
  ring(ARENA.z0, ARENA.x0 - 20, ARENA.x1 + 20, true, -1);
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
