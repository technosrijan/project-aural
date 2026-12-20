import {
  BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, SRGBColorSpace,
} from 'three';

/**
 * Strings of prayer flags over the lanes, as one mesh with one small canvas texture:
 * one draw call for every flag on the map. Each string sags between its two ends; the
 * flags hang under it in the five colours, blue, white, red, green and yellow, each
 * printed with a simple block motif. Render only: nothing here collides.
 */
type Line = readonly [number, number, number, number, number] | readonly [number, number, number, number, number, number];

const COLOURS = ['#2f6fd0', '#f4f1e8', '#d23a2e', '#2f9a55', '#f2c232'];
const INK = ['#173c78', '#9a8f7a', '#7a1a14', '#145a2e', '#8a6a10'];
const CELL = 64;

function texture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = CELL * 8; cv.height = CELL;
  const g = cv.getContext('2d')!;
  COLOURS.forEach((c, i) => {
    const x = i * CELL;
    g.fillStyle = c; g.fillRect(x, 0, CELL, CELL);
    // a printed block: a wind horse in a ring, and lines of script under it
    g.strokeStyle = INK[i]; g.fillStyle = INK[i]; g.globalAlpha = 0.55; g.lineWidth = 2.5;
    g.beginPath(); g.arc(x + CELL / 2, CELL * 0.34, CELL * 0.16, 0, Math.PI * 2); g.stroke();
    g.fillRect(x + CELL * 0.43, CELL * 0.26, CELL * 0.14, CELL * 0.16);
    for (let k = 0; k < 3; k++) g.fillRect(x + CELL * 0.2, CELL * (0.6 + k * 0.1), CELL * 0.6, 2);
    g.globalAlpha = 1;
    // a frayed hem
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, CELL - 5, CELL, 5);
  });
  // the cord
  g.fillStyle = '#3a2a1e'; g.fillRect(CELL * 5, 0, CELL, CELL);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/** a tiny seeded random, so the flags hang the same every load */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return s / 4294967296; };
}

export function buildFlagGeometry(lines: readonly Line[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const R = rng(4242);
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], u0: number, u1: number) => {
    const base = pos.length / 3;
    for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); }
    uv.push(u0, 1, u1, 1, u1, 0, u0, 0);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const line of lines) {
    const [x0, z0, x1, z1, y] = line, y1 = line[5] ?? y;
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz, y1 - y);
    if (len < 0.5) continue;
    const tx = dx / len, tz = dz / len, nx = -tz, nz = tx;
    const sag = Math.min(1.6, 0.06 * len + 0.25);
    const at = (t: number) => [x0 + dx * t, y + (y1 - y) * t - sag * 4 * t * (1 - t), z0 + dz * t];
    // the cord, as a thin ribbon in a few segments
    const SEG = Math.max(4, Math.round(len / 2));
    for (let k = 0; k < SEG; k++) {
      const p = at(k / SEG), q = at((k + 1) / SEG), h = 0.025;
      quad([p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], [q[0], q[1] - h, q[2]], [p[0], p[1] - h, p[2]], [nx, 0, nz], 5 / 8 + 0.01, 6 / 8 - 0.01);
    }
    // the flags: about 0.45 m apart, colours in order
    const n = Math.floor(len / 0.45);
    for (let k = 1; k < n; k++) {
      const t = k / n, p = at(t), c = k % 5;
      const w = 0.17, hgt = 0.36 + R() * 0.05;
      // a little lift in the wind: the hem swings out sideways
      const swing = (R() - 0.3) * 0.18;
      const a = [p[0] - tx * w, p[1], p[2] - tz * w], b = [p[0] + tx * w, p[1], p[2] + tz * w];
      const cc = [b[0] + nx * swing, p[1] - hgt, b[2] + nz * swing], d = [a[0] + nx * swing, p[1] - hgt, a[2] + nz * swing];
      quad(a, b, cc, d, [nx, 0.1, nz], c / 8 + 0.005, (c + 1) / 8 - 0.005);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function buildFlagMesh(lines: readonly Line[]): Mesh {
  const mat = new MeshLambertMaterial({ map: texture(), side: DoubleSide });
  const m = new Mesh(buildFlagGeometry(lines), mat);
  m.name = 'flags';
  m.matrixAutoUpdate = false;
  return m;
}
