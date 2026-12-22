import { Mat, type Box } from '../sim/mapTypes';
import type { LayoutGeom } from '../sim/fromLayout';
import { KINDS, type Kind, type Town } from './fronts';

/**
 * The solid blocks of a map are up to 14 m on a side; nobody builds houses like that. Here each block is
 * parted into a few houses standing side by side, each with its own paint, its own kind of front and its
 * own height (the extra height is only drawn: what stops players and bullets stays the block).
 */
export interface Unit { box: Box; x0: number; x1: number; z0: number; z1: number; /** the block's top, and what this house adds to it */ h: number; lift: number; tone: number; kind: Kind; house: boolean }
/** how a block is parted: the cuts along x and z (its own edges included), and the paint of each part [ix][iz] */
export interface Parts { xs: number[]; zs: number[]; tone: number[][] }
export interface Rows { units: Unit[]; parts: Map<Box, Parts> }

const h2 = (a: number, b: number, s: number) => { let h = Math.imul(Math.round(a * 4) ^ 0x9e37, 374761393) + Math.imul(Math.round(b * 4) + s * 131, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function cuts(a: number, b: number, r: number): number[] {
  const len = b - a, n = len >= 17 ? Math.round(len / 7.4) : len >= 9.6 ? 2 : 1, out = [a];
  for (let k = 1; k < n; k++) out.push(a + (len * (k + (((r * 37 * k) % 1) - 0.5) * 0.24)) / n);
  out.push(b);
  return out;
}

export function buildRows(boxes: readonly Box[], geom: LayoutGeom, town: Town): Rows {
  const units: Unit[] = [], parts = new Map<Box, Parts>(), kinds = KINDS[town];
  const part = (box: Box, tone: number, house: boolean) => {
    const x0 = box.cx - box.sx / 2, x1 = box.cx + box.sx / 2, z0 = box.cz - box.sz / 2, z1 = box.cz + box.sz / 2, h = box.cy + box.sy / 2, r = h2(x0, z0, 3);
    const xs = cuts(x0, x1, r), zs = cuts(z0, z1, h2(x0, z0, 5)), tones: number[][] = [];
    const lifts = [0, 0.95, 0.42, 1.35], n0 = Math.floor(r * 4);
    let k = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      tones.push([]);
      for (let j = 0; j < zs.length - 1; j++, k++) {
        // the first keeps the block's own paint; the next ones differ in paint and in kind from those beside them
        let t = tone;
        if (k) { const near = [tones[i - 1]?.[j], tones[i][j - 1]].filter((v) => v !== undefined); t = (tone + 3 * k + Math.floor(r * 5)) % 8; for (let q = 0; q < 8 && near.some((v) => v === t || kinds[v] === kinds[t]); q++) t = (t + 3) % 8; }
        tones[i].push(t);
        units.push({ box, x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1], h, lift: lifts[(n0 + i + j * 2) % 4], tone: t, kind: kinds[t], house });
      }
    }
    parts.set(box, { xs, zs, tone: tones });
  };
  const houses = new Set<Box>();
  for (const h of geom.buildings) {
    const box = boxes.find((b) => b.mat === Mat.Wall && Math.abs(b.cx - (h.x0 + h.x1) / 2) < 0.01 && Math.abs(b.cz - (h.z0 + h.z1) / 2) < 0.01 && Math.abs(b.sy - h.h) < 0.01);
    if (box) { houses.add(box); part(box, h.tone, true); }
  }
  // the outer walls and the spawn's back wall: long plain faces that look onto the play area
  for (const box of boxes) {
    if (box.mat !== Mat.Wall || !box.collide || houses.has(box)) continue;
    if (box.sy >= 5 && Math.max(box.sx, box.sz) >= 12) { part(box, Math.floor(h2(box.cx, box.cz, 9) * 8), false); continue; }
    // the bits of wall round a window take the paint of the house they belong to
    const x0 = box.cx - box.sx / 2, x1 = box.cx + box.sx / 2, z0 = box.cz - box.sz / 2, z1 = box.cz + box.sz / 2;
    const u = units.find((v) => v.house && v.x0 <= x1 + 0.05 && v.x1 >= x0 - 0.05 && v.z0 <= z1 + 0.05 && v.z1 >= z0 - 0.05 && v.h >= box.cy + box.sy / 2 - 0.05);
    if (u) parts.set(box, { xs: [x0, x1], zs: [z0, z1], tone: [[u.tone]] });
  }
  return { units, parts };
}
