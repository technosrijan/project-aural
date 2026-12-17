import { Mat, type Box } from '../sim/map';

/**
 * Visual-only dressing generated from the collision map: wall caps and skirting,
 * pilasters, stone lintels over doorways, wall lamps, and a skyline of buildings
 * outside the arena. None of it collides, so it never changes how the map plays;
 * everything sits above head height, outside the walls, or a few centimetres
 * proud of a wall face (well inside the player's collision radius).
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

export function buildDecor(boxes: readonly Box[]): { decor: Box[]; lamps: Lamp[] } {
  const decor: Box[] = [];
  const lamps: Lamp[] = [];
  const walls = boxes.filter((b) => b.mat === Mat.Wall && b.collide && b.sy >= 5 && b.rx === 0);

  for (const b of walls) {
    const top = b.cy + b.sy / 2, bottom = b.cy - b.sy / 2;
    const alongX = b.sx >= b.sz;
    const len = alongX ? b.sx : b.sz;
    // cap and a thin band under it
    decor.push(mk(b.cx, top + 0.14, b.cz, b.sx + 0.32, 0.28, b.sz + 0.32, Mat.Stone));
    decor.push(mk(b.cx, top - 0.55, b.cz, b.sx + (alongX ? 0 : 0.12), 0.16, b.sz + (alongX ? 0.12 : 0), Mat.Accent));
    // skirting
    decor.push(mk(b.cx, bottom + 0.2, b.cz, b.sx + (alongX ? 0 : 0.1), 0.4, b.sz + (alongX ? 0.1 : 0), Mat.Stone));
    // pilasters every ~6 m on long runs
    if (len >= 9) {
      const n = Math.floor(len / 6);
      const step = len / (n + 1);
      for (let i = 1; i <= n; i++) {
        const o = -len / 2 + step * i;
        const x = alongX ? b.cx + o : b.cx, z = alongX ? b.cz : b.cz + o;
        decor.push(mk(x, b.cy, z, alongX ? 0.7 : b.sx + 0.2, b.sy, alongX ? b.sz + 0.2 : 0.7, Mat.Stone));
      }
    }
  }

  // doorways: collinear wall pieces with a 2..12 m gap get a lintel and two lamps per side
  for (let i = 0; i < walls.length; i++) {
    for (let j = 0; j < walls.length; j++) {
      if (i === j) continue;
      const a = walls[i], c = walls[j];
      const alongX = a.sx >= a.sz;
      if ((c.sx >= c.sz) !== alongX) continue;
      if (alongX) {
        if (Math.abs(a.cz - c.cz) > 0.01 || Math.abs(a.sz - c.sz) > 0.01) continue;
        const gap0 = a.cx + a.sx / 2, gap1 = c.cx - c.sx / 2, gap = gap1 - gap0;
        if (gap < 2 || gap > 12.5) continue;
        if (walls.some((w) => w !== a && w !== c && Math.abs(w.cz - a.cz) < 0.01 && w.cx > gap0 && w.cx < gap1)) continue;
        const top = Math.min(a.cy + a.sy / 2, c.cy + c.sy / 2), h = gap > 8 ? 1.1 : 1.6;
        decor.push(mk((gap0 + gap1) / 2, top - h / 2, a.cz, gap + 0.6, h, a.sz + 0.2, Mat.Stone));
        decor.push(mk((gap0 + gap1) / 2, top - h - 0.08, a.cz, gap, 0.16, a.sz + 0.26, Mat.Accent));
        for (const side of [-1, 1]) {
          const fz = a.cz + side * (a.sz / 2 + 0.08);
          lamps.push({ x: gap0 - 0.6, y: 3.2, z: fz, nx: 0, nz: side });
          lamps.push({ x: gap1 + 0.6, y: 3.2, z: fz, nx: 0, nz: side });
        }
      } else {
        if (Math.abs(a.cx - c.cx) > 0.01 || Math.abs(a.sx - c.sx) > 0.01) continue;
        const gap0 = a.cz + a.sz / 2, gap1 = c.cz - c.sz / 2, gap = gap1 - gap0;
        if (gap < 2 || gap > 12.5) continue;
        if (walls.some((w) => w !== a && w !== c && Math.abs(w.cx - a.cx) < 0.01 && w.cz > gap0 && w.cz < gap1)) continue;
        const top = Math.min(a.cy + a.sy / 2, c.cy + c.sy / 2), h = 1.6;
        decor.push(mk(a.cx, top - h / 2, (gap0 + gap1) / 2, a.sx + 0.2, h, gap + 0.6, Mat.Stone));
        decor.push(mk(a.cx, top - h - 0.08, (gap0 + gap1) / 2, a.sx + 0.26, 0.16, gap, Mat.Accent));
        for (const side of [-1, 1]) {
          const fx = a.cx + side * (a.sx / 2 + 0.08);
          lamps.push({ x: fx, y: 3.2, z: gap0 - 0.6, nx: side, nz: 0 });
          lamps.push({ x: fx, y: 3.2, z: gap1 + 0.6, nx: side, nz: 0 });
        }
      }
    }
  }
  for (const l of lamps) {
    decor.push(mk(l.x - l.nx * 0.02, l.y, l.z - l.nz * 0.02, l.nx ? 0.16 : 0.34, 0.5, l.nz ? 0.16 : 0.34, Mat.Metal));
    decor.push(mk(l.x + l.nx * 0.08, l.y - 0.02, l.z + l.nz * 0.08, l.nx ? 0.06 : 0.22, 0.32, l.nz ? 0.06 : 0.22, Mat.Lamp));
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
