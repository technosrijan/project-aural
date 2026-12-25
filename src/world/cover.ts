import { Mat, type Box } from '../sim/mapTypes';
import { hangRug } from './facade';
import { Frame, type Geo, type V3 } from './geo';
import type { Town } from './fronts';
import type { Planter } from './props';

/**
 * What the free-standing cover is: things that would stand in the street of each town. A hedge in a
 * stone trough, market crates, a wall fountain, a rack of barrels, vending machines, a wall of carved
 * prayer stones. Every one fills its block to the edge, so what you see is what stops a bullet; trims
 * stand out by less than a hand. No shop signs: those hang on shops.
 */
type Kind = 'ashlar' | 'hedge' | 'crates' | 'fountain' | 'barrels' | 'pots' | 'mudbrick' | 'rugs' | 'vending' | 'plant' | 'concrete' | 'mani' | 'wheels' | 'firewood' | 'stall' | 'sake' | 'bamboo' | 'painted' | 'slabs' | 'pier';
const KINDS: Record<Town, readonly Kind[]> = {
  hill: ['hedge', 'ashlar', 'crates', 'fountain', 'barrels', 'hedge'],
  harbour: ['crates', 'pots', 'barrels', 'ashlar', 'hedge'],
  market: ['mudbrick', 'crates', 'rugs', 'fountain', 'crates'],
  transit: ['vending', 'plant', 'concrete', 'plant'],
  monastery: ['mani', 'wheels', 'firewood', 'mani'],
  festival: ['stall', 'sake', 'bamboo', 'stall'],
  agra: ['painted', 'hedge', 'slabs', 'crates', 'painted', 'pots', 'hedge', 'slabs'],
  pinkcity: ['painted', 'crates', 'pots', 'painted', 'fountain', 'hedge', 'rugs'],
};
const hash = (x: number, z: number): number => Math.abs(Math.sin(x * 3.91 + z * 7.77) * 4713.3) % 1;

interface Side { f: Frame; hs: number; long: boolean; R: () => number }

/** picks what a block is by where it stands, and never the same thing as a neighbour */
export function coverKinds(boxes: readonly Box[], town: Town): Kind[] {
  const list = KINDS[town], done: { b: Box; k: Kind }[] = [];
  return boxes.map((b) => {
    const lo = Math.min(b.sx, b.sz), hi = Math.max(b.sx, b.sz);
    if (hi < 1.35 || (lo < 1.3 && b.sy > 2.6)) return 'pier';
    const i0 = Math.floor(hash(b.cx, b.cz) * list.length);
    let best: Kind = list[i0], far = -1;
    for (let j = 0; j < list.length; j++) {
      const k = list[(i0 + j) % list.length];
      // a long wall is a wall; a market stall and a rack need some depth to them
      if (hi > 7 && !['ashlar', 'mudbrick', 'mani', 'plant', 'bamboo', 'hedge', 'concrete', 'painted'].includes(k)) continue;
      const d = Math.min(99, ...done.map((q) => (q.k === k ? Math.hypot(q.b.cx - b.cx, q.b.cz - b.cz) : 99)));
      if (d > far) { far = d; best = k; }
      if (far > 16) break;
    }
    done.push({ b, k: best });
    return best;
  });
}

/** what the block itself is made of, where the dressing leaves it showing (-1: the houses' plaster) */
export const coverBase = (k: Kind): number => (['crates', 'barrels', 'pots', 'sake', 'firewood', 'wheels', 'stall'].includes(k) ? Mat.Bark : k === 'hedge' || k === 'concrete' ? Mat.Hedge : k === 'vending' || k === 'plant' ? Mat.Metal : ['ashlar', 'fountain', 'mani', 'pier'].includes(k) ? Mat.Stone : k === 'bamboo' ? Mat.Batten : k === 'slabs' ? Mat.Frame : -1);

export function dressCover(g: Geo, b: Box, kind: Kind, planters: Planter[], town: Town): void {
  const hx = b.sx / 2, hz = b.sz / 2, top = b.sy, O = 0.065;
  let s0 = Math.floor(hash(b.cx + 3, b.cz) * 1e6) >>> 0;
  const R = (): number => { s0 = (s0 * 1664525 + 1013904223) >>> 0; return s0 / 4294967296; };
  const flat = new Frame([b.cx, 0, b.cz], [1, 0, 0], [0, 0, 1]);
  /** a slab over the whole top, standing out all round by o */
  const lid = (y0: number, y1: number, over: number, mat: number, skip = 0, o = Math.min(over, 0.066)) => flat.box(g, -hx - o, hx + o, y0, y1, -hz - o, hz + o, mat, { skip });
  const sides: Side[] = ([[[0, 0, 1], hx, hz], [[0, 0, -1], hx, hz], [[1, 0, 0], hz, hx], [[-1, 0, 0], hz, hx]] as [V3, number, number][])
    .map(([n, hs, hd]) => ({ f: new Frame([b.cx + n[0] * hd, 0, b.cz + n[2] * hd], [n[2], 0, -n[0]], n), hs, long: hs >= Math.max(hx, hz) - 0.01, R }));
  const each = (fn: (s: Side) => void) => sides.forEach(fn);
  /** a band right round the block */
  const ring = (y0: number, y1: number, over: number, mat: number, low = 1, o = Math.min(over, 0.066)) => each(({ f, hs }) => f.box(g, -hs - o, hs + o, y0, y1, 0, o, mat, { skip: 1 | 16 | 32, aoLow: low }));
  const box = (f: Frame, a: number, e: number, y0: number, y1: number, d0: number, d1: number, mat: number, skip = 1, fit = false) => f.box(g, a, e, y0, y1, d0, d1, mat, { skip, fit });

  /** courses of blocks: each course its own height, the joints never in line */
  const courses = (f: Frame, hs: number, y0: number, y1: number, mat: number, h: number, w: number, d = 0.03, rough = 0) => {
    const n = Math.max(1, Math.round((y1 - y0) / h)), ch = (y1 - y0) / n;
    for (let r = 0; r < n; r++) for (let x = -hs - (r % 2 ? w * 0.5 : 0) - (rough ? R() * w * 0.3 : 0); x < hs;) {
      const bw = w * (rough ? 0.55 + R() * 0.8 : 1), a = Math.max(-hs, x), e = Math.min(hs, x + bw); x += bw;
      if (e - a < 0.05) continue;
      box(f, a + 0.008, e - 0.008, y0 + r * ch + 0.008, y0 + (r + 1) * ch - 0.008, 0, d + (rough ? R() * 0.035 : 0), mat);
    }
  };
  /** a clipped hedge filling the block from y0 up, its corners taken off, with loose leaves along the top */
  const hedge = (y0: number) => {
    each(({ f, hs }) => {
      f.box(g, -hs + 0.03, hs - 0.03, y0, top - 0.1, 0, 0.03, Mat.Hedge, { skip: 1 | 16 | 32, aoLow: 0.55 });
      for (const e of [-1, 1]) f.box(g, e * hs - 0.03, e * hs + 0.03, y0, top - 0.1, -0.02, 0.012, Mat.Hedge, { aoLow: 0.55, skip: 1 });
      g.quad(f.p(-hs, top - 0.1, 0.03), f.p(hs, top - 0.1, 0.03), f.p(hs - 0.09, top + 0.03, -0.08), f.p(-hs + 0.09, top + 0.03, -0.08), f.dir(0, 0.6, 0.6), Mat.Hedge, [[0, 0], [hs, 0], [hs, 0.1], [0, 0.1]]);
    });
    lid(top - 0.02, top + 0.03, -0.09, Mat.Hedge, 4);
    planters.push({ f: new Frame([b.cx, 0, b.cz - hz + 0.1], [1, 0, 0], [0, 0, 1]), s0: -hx + 0.05, s1: hx - 0.05, y: top - 0.2, hedge: true });
    planters.push({ f: new Frame([b.cx, 0, b.cz + hz - 0.1], [-1, 0, 0], [0, 0, -1]), s0: -hx + 0.05, s1: hx - 0.05, y: top - 0.2, hedge: true });
  };
  const trough = (h: number, mat: number) => {
    ring(0, 0.12, 0.06, mat, 0.6); each(({ f, hs }) => {
      f.box(g, -hs - 0.03, hs + 0.03, 0.12, h - 0.1, 0, 0.03, mat, { skip: 1 | 16 | 32 });
      const n = Math.max(1, Math.round((hs * 2) / 1.5)), w = (2 * hs) / n;
      for (let k = 0; k < n; k++) f.box(g, -hs + w * k + 0.14, -hs + w * (k + 1) - 0.14, 0.2, h - 0.18, 0.03, 0.05, mat, { skip: 1 });
    });
    ring(h - 0.1, h, O + 0.02, mat);
  };

  switch (kind) {
    case 'hedge': {
      // stone piers at the corners, and along a long side, with clipped box hedge between them
      trough(0.62, Mat.Stone); hedge(0.62);
      each(({ f, hs }) => {
        const n = Math.max(1, Math.round((2 * hs - 0.4) / 3.4));
        for (let k = 0; k <= n; k++) { const s = -hs + (2 * hs * k) / n, a = Math.max(-hs - 0.05, s - (k ? 0.24 : 0.05)), e = Math.min(hs + 0.05, s + (k < n ? 0.24 : 0.05)); f.box(g, a, e, 0.6, top - 0.02, -0.04, 0.05, Mat.Stone, { skip: 1 | 4 | 8 }); f.box(g, a - 0.016, e + 0.016, top - 0.02, top + 0.02, -0.3, 0.066, Mat.Stone, {}); }
      });
      break;
    }
    case 'concrete': {
      ring(0, 0.08, 0.02, Mat.Metal, 0.6); each(({ f, hs }) => { f.box(g, -hs - 0.04, hs + 0.04, 0.08, 0.78, 0, 0.04, Mat.Trim, { skip: 1 | 16 | 32, aoLow: 0.7 }); f.box(g, -hs, hs, 0.1, 0.13, 0.04, 0.05, Mat.Lamp, { skip: 1 | 16 | 32 }); });
      ring(0.78, 0.86, 0.06, Mat.Plank); hedge(0.86); break;
    }
    case 'ashlar': {
      // an old garden wall: cut stone under a weathered coping
      each(({ f, hs }) => { f.box(g, -hs - 0.05, hs + 0.05, 0, 0.2, 0, 0.05, Mat.Stone, { skip: 1 | 16 | 32, aoLow: 0.6 }); courses(f, hs, 0.2, top - 0.14, Mat.Stone, 0.36, 0.74); });
      lid(top - 0.14, top - 0.08, 0.035, Mat.Stone, 8); lid(top - 0.08, top + 0.03, O + 0.02, Mat.Stone);
      // half of them are raised beds: earth along the top and low bushes in it
      if ((town === 'hill' || town === 'harbour') && Math.min(b.sx, b.sz) > 1.4) for (const [sg, q] of [[1, hz], [-1, hz]] as const) planters.push({ f: new Frame([b.cx, 0, b.cz - sg * q + sg * 0.5], [sg, 0, 0], [0, 0, sg]), s0: -hx + 0.2, s1: hx - 0.2, y: top - 0.12 });
      break;
    }
    case 'mudbrick': {
      // plaster over brick, an open pattern of bricks along the top and a tiled band
      ring(0, 0.3, 0.05, Mat.Stone, 0.6);
      each(({ f, hs }) => {
        const n = Math.max(3, Math.round((2 * hs) / 0.22)), w = (2 * hs) / n, y = top - 0.5;
        for (let k = 0; k < n; k++) g.quad(f.p(-hs + w * k, y - 0.12, 0.012), f.p(-hs + w * (k + 1), y - 0.12, 0.012), f.p(-hs + w * (k + 1), y + 0.06, 0.012), f.p(-hs + w * k, y + 0.06, 0.012), f.dir(0, 0, 1), k % 2 ? Mat.Accent : Mat.Frame, [[0, 0], [0.2, 0], [0.2, 0.15], [0, 0.15]]);
        for (const q of [y - 0.16, y + 0.06]) f.box(g, -hs, hs, q, q + 0.04, 0, 0.03, Mat.Stone, { skip: 1 | 16 | 32 });
        for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) if ((k + r) % 2) box(f, -hs + w * k, -hs + w * (k + 1), y + 0.12 + r * 0.13, y + 0.23 + r * 0.13, 0, 0.03, Mat.Trim);
      });
      lid(top - 0.1, top + 0.03, O, Mat.Stone); break;
    }
    case 'painted': {
      // a rose garden wall with flowers painted in white between its piers
      ring(0, 0.28, 0.05, Mat.Stone, 0.6);
      each(({ f, hs }) => {
        const n = Math.max(1, Math.round((2 * hs) / 1.45)), w = (2 * hs) / n, y0 = 0.36, y1 = top - 0.24;
        for (let k = 0; k < n; k++) { const s = -hs + w * (k + 0.5), q = Math.min(w / 2 - 0.09, (y1 - y0) * 0.62); g.quad(f.p(s - q, y0, 0.02), f.p(s + q, y0, 0.02), f.p(s + q, y1, 0.02), f.p(s - q, y1, 0.02), f.dir(0, 0, 1), Mat.Hazard, [[1, 0], [0, 0], [0, 1], [1, 1]]); }
        for (let k = 0; k <= n; k++) { const s = -hs + w * k, a = Math.max(-hs - 0.045, s - 0.07), e = Math.min(hs + 0.045, s + 0.07); if (w - Math.min(w, (y1 - y0) * 1.24) > 0.12 || k === 0 || k === n) box(f, a, e, 0.28, top - 0.14, 0, 0.045, Mat.Frame, 1 | 4 | 8); }
      });
      ring(top - 0.2, top - 0.14, 0.04, Mat.Frame); lid(top - 0.14, top + 0.03, O + 0.02, Mat.Stone); break;
    }
    case 'slabs': {
      // the inlayers' stock: sawn blocks of white marble laid in courses on timber bearers, a finished panel leaning in
      ring(0, 0.12, 0.02, Mat.Plank, 0.6);
      each(({ f, hs, long }) => {
        courses(f, hs, 0.12, top - 0.16, Mat.Frame, 0.5, 1.7, 0.03, 0.3);
        if (long && hs > 0.8) for (let k = 0, n = Math.max(1, Math.floor(hs / 1.1)); k < n; k++) { const s = -hs + (2 * hs * (k + 0.5)) / n, q = Math.min(0.55, (top - 0.3) / 2); f.box(g, s - q - 0.03, s + q + 0.03, 0.12, 0.18 + 2 * q, 0.02, 0.1, Mat.Trim, { skip: 1 }); g.quad(f.p(s - q, 0.15, 0.105), f.p(s + q, 0.15, 0.105), f.p(s + q, 0.15 + 2 * q, 0.105), f.p(s - q, 0.15 + 2 * q, 0.105), f.dir(0, 0, 1), k % 2 ? Mat.Solar : Mat.Hazard, k % 2 ? [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] : [[1, 0], [0, 0], [0, 1], [1, 1]]); }
      });
      lid(top - 0.16, top + 0.03, 0.05, Mat.Frame); break;
    }
    case 'pier': {
      const m = town === 'transit' ? Mat.Metal : town === 'festival' ? Mat.Plank : Mat.Stone;
      ring(0, 0.4, 0.06, m, 0.6); ring(0.4, 0.46, 0.035, m);
      if (town !== 'transit' && town !== 'festival') each(({ f, hs }) => courses(f, hs, 0.46, top - 0.3, Mat.Stone, 0.4, 0.62));
      else each(({ f, hs }) => { for (const e of [-1, 1]) f.box(g, e * hs - 0.09, e * hs + 0.09, 0.46, top - 0.3, -0.03, 0.03, m, { skip: 1 | 4 | 8 }); });
      // in the souk a band of tiles runs round it under the head
      if (town === 'market') each(({ f, hs }) => {
        const n = Math.max(3, Math.round((2 * hs) / 0.2)), w = (2 * hs) / n, y = top - 0.62;
        for (let k = 0; k < n; k++) box(f, -hs + w * k, -hs + w * (k + 1), y, y + 0.24, 0, 0.045, k % 2 ? Mat.Accent : Mat.Frame);
        for (const q of [y - 0.04, y + 0.24]) f.box(g, -hs - 0.055, hs + 0.055, q, q + 0.04, 0, 0.055, m, { skip: 1 | 16 | 32 });
      });
      ring(top - 0.3, top - 0.24, 0.035, m); lid(top - 0.24, top + 0.03, 0.06, m); break;
    }
    case 'crates': {
      // market crates stacked two and three high, some with goods showing between the slats, roped under a cloth
      each(({ f, hs }) => {
        const nx = Math.max(1, Math.round((2 * hs) / 0.86)), ny = Math.max(2, Math.round((top - 0.14) / 0.56)), w = (2 * hs) / nx, h = (top - 0.14) / ny;
        f.box(g, -hs, hs, 0, 0.1, 0, 0.012, Mat.Plank, { skip: 1 | 16 | 32, aoLow: 0.5 });
        for (let r = 0; r < ny; r++) for (let k = 0; k < nx; k++) {
          const a = -hs + w * k + 0.015, e = -hs + w * (k + 1) - 0.015, y0 = 0.1 + h * r + 0.012, y1 = y0 + h - 0.024, q = R(), fill = q < 0.2 ? Mat.Awning : q < 0.36 ? Mat.RoofTile : q < 0.52 ? Mat.Hedge : Mat.Bark;
          // what's inside, dark at the back; then posts and slats over it
          g.quad(f.p(a, y0, 0.01), f.p(e, y0, 0.01), f.p(e, y1, 0.01), f.p(a, y1, 0.01), f.dir(0, 0, 1), fill, [[a, y0], [e, y0], [e, y1], [a, y1]], fill === Mat.Bark ? 0.3 : 0.55);
          const t = R(), wood = t < 0.16 ? Mat.Door : t < 0.62 ? Mat.Batten : Mat.Plank;
          for (const s of [a, e - 0.07]) box(f, s, s + 0.07, y0, y1, 0.01, 0.058, wood);
          const m = 3, sh = (y1 - y0) / m;
          for (let j = 0; j < m; j++) box(f, a, e, y0 + sh * j + 0.012, y0 + sh * (j + 0.72), 0.01, 0.046, wood, 1 | 16 | 32);
        }
      });
      // a canvas over the top, hanging down a hand's breadth in points
      lid(top - 0.05, top + 0.03, 0.06, Mat.Awning, 4);
      each(({ f, hs }) => { const n = Math.max(3, Math.round((2 * hs) / 0.5)), w = (2 * hs + 0.12) / n; for (let k = 0; k < n; k++) { const a = -hs - 0.06 + w * k; g.quad(f.p(a, top - 0.05, 0.062), f.p(a + w, top - 0.05, 0.062), f.p(a + w * 0.8, top - 0.24, 0.066), f.p(a + w * 0.2, top - 0.24, 0.066), f.dir(0, 0, 1), Mat.Awning, [[a, 0.4], [a + w, 0.4], [a + w * 0.8, 0.1], [a + w * 0.2, 0.1]]); } });
      break;
    }
    case 'barrels':
    case 'sake': {
      // barrels lying in a timber rack, their round ends out; or straw-wrapped sake barrels standing in rows
      const sake = kind === 'sake';
      ring(0, 0.16, 0.05, sake ? Mat.Plank : Mat.Stone, 0.6);
      each(({ f, hs }) => {
        g.quad(f.p(-hs, 0.16, 0.008), f.p(hs, 0.16, 0.008), f.p(hs, top - 0.1, 0.008), f.p(-hs, top - 0.1, 0.008), f.dir(0, 0, 1), Mat.Bark, [[-hs, 0], [hs, 0], [hs, 1], [-hs, 1]], 0.4);
        const ny = Math.max(2, Math.round((top - 0.26) / 0.68)), h = (top - 0.26) / ny, nx = Math.max(1, Math.round((2 * hs - 0.16) / h)), w = (2 * hs - 0.16) / nx;
        for (let r = 0; r <= ny; r++) f.box(g, -hs, hs, 0.16 + h * r - 0.035, 0.16 + h * r + 0.035, 0.008, 0.06, Mat.Plank, { skip: 1 | 16 | 32 });
        for (const e of [-1, 1]) f.box(g, e * hs - 0.08, e * hs + 0.08, 0.16, top - 0.1, -0.05, 0.06, Mat.Plank, { skip: 1 | 4 | 8 });
        for (let r = 0; r < ny; r++) for (let k = 0; k < nx; k++) {
          const c = -hs + 0.08 + w * (k + 0.5), y = 0.16 + h * (r + 0.5), rad = Math.min(w, h) / 2 - 0.045;
          if (sake) {
            // the side of a wrapped barrel: three flats, a rope top and bottom, a painted crest
            const y0 = y - h / 2 + 0.035, y1 = y + h / 2 - 0.09, W = w / 2 - 0.02, i = W * 0.55;
            for (const [x0, x1, d0, d1, ao] of [[-W, -i, 0.012, 0.058, 0.75], [-i, i, 0.058, 0.058, 1], [i, W, 0.058, 0.012, 0.75]] as const) g.quad(f.p(c + x0, y0, d0), f.p(c + x1, y0, d1), f.p(c + x1, y1, d1), f.p(c + x0, y1, d0), f.dir(x0 < -i ? -0.4 : x1 > i ? 0.4 : 0, 0, 0.9), Mat.Batten, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ao);
            for (const q of [y0 + 0.05, y1 - 0.09]) f.box(g, c - i, c + i, q, q + 0.045, 0.058, 0.07, Mat.Plank, { skip: 1 });
            const m = [Mat.Awning, Mat.Shutter, Mat.Door][(r * 2 + k) % 3];
            disc(g, f, c, y - 0.03, Math.min(i, h * 0.26), 0.061, m, 18); disc(g, f, c, y - 0.03, Math.min(i, h * 0.26) * 0.62, 0.064, Mat.Batten, 14); disc(g, f, c, y - 0.03, Math.min(i, h * 0.26) * 0.3, 0.067, m, 12);
          } else {
            disc(g, f, c, y, rad, 0.03, Mat.Metal, 16); disc(g, f, c, y, rad - 0.035, 0.036, (r * 2 + k) % 5 === 0 ? Mat.Door : (r + k) % 2 ? Mat.Batten : Mat.Plank, 16);
            f.box(g, c - rad * 0.8, c + rad * 0.8, y - 0.03, y + 0.03, 0.036, 0.046, Mat.Plank, { skip: 1 }); disc(g, f, c, y - rad * 0.45, 0.035, 0.05, Mat.Bark, 6);
          }
        }
      });
      lid(top - 0.1, top + 0.03, O, sake ? Mat.RoofTile : Mat.Plank); break;
    }
    case 'pots': {
      // lobster pots and floats stacked on the quay
      ring(0, 0.12, 0.05, Mat.Plank, 0.6);
      each(({ f, hs }) => {
        const nx = Math.max(1, Math.round((2 * hs) / 1.05)), ny = Math.max(2, Math.round((top - 0.12) / 0.66)), w = (2 * hs) / nx, h = (top - 0.12) / ny;
        g.quad(f.p(-hs, 0.12, 0.008), f.p(hs, 0.12, 0.008), f.p(hs, top, 0.008), f.p(-hs, top, 0.008), f.dir(0, 0, 1), Mat.Bark, [[-hs, 0], [hs, 0], [hs, 1], [-hs, 1]], 0.38);
        for (let r = 0; r < ny; r++) for (let k = 0; k < nx; k++) {
          const a = -hs + w * k + 0.02, e = a + w - 0.04, y0 = 0.12 + h * r + 0.012, y1 = y0 + h - 0.024, m = (r + k) % 2 ? Mat.Shutter : Mat.Awning;
          for (const [p, q, u, v] of [[a, e, y0, y0 + 0.05], [a, e, y1 - 0.05, y1], [a, a + 0.05, y0, y1], [e - 0.05, e, y0, y1]] as const) box(f, p, q, u, v, 0.008, 0.06, Mat.Plank);
          for (let x = a + 0.16; x < e - 0.08; x += 0.13) box(f, x, x + 0.016, y0 + 0.05, y1 - 0.05, 0.02, 0.034, Mat.Frame, 1 | 4 | 8);
          for (let y = y0 + 0.15; y < y1 - 0.08; y += 0.12) box(f, a + 0.05, e - 0.05, y, y + 0.016, 0.03, 0.04, Mat.Frame, 1 | 16 | 32);
          if (R() < 0.5) { const x = a + 0.2 + R() * (w - 0.44); disc(g, f, x, y1 - 0.2, 0.1, 0.066, m, 10); disc(g, f, x, y1 - 0.2, 0.05, 0.07, Mat.Frame, 8); }
        }
      });
      lid(top - 0.06, top + 0.03, 0.06, Mat.Plank); break;
    }
    case 'fountain': {
      // a wall fountain: a tiled arch, a spout and a basin's lip, in a stone wall
      each(({ f, hs }) => { f.box(g, -hs - 0.05, hs + 0.05, 0, 0.24, 0, 0.05, Mat.Stone, { skip: 1 | 16 | 32, aoLow: 0.6 }); });
      each(({ f, hs, long }) => {
        const n = long && hs > 0.9 ? Math.max(1, Math.round((2 * hs) / 3.2)) : 0, w = n ? (2 * hs) / n : 0, spr = Math.min(1.35, top - 0.95), r = Math.min(0.62, w / 2 - 0.4);
        courses(f, hs, 0.24, top - 0.16, Mat.Stone, 0.4, 0.8, 0.022);
        for (let k = 0; k < n; k++) {
          const c = -hs + w * (k + 0.5), m = 10;
          // the back, laid with tiles in a chequer of two blues round pale ones
          const t = r / 3;
          for (let i = -3; i < 3; i++) for (let j = 0; j < Math.ceil((spr + r - 0.52) / t); j++) { const x0 = c + i * t, y0 = 0.52 + j * t, xm = Math.max(Math.abs(x0 - c), Math.abs(x0 + t - c)), yt = y0 + t - spr; if (yt > 0 && Math.hypot(xm, yt) > r + t * 0.5) continue; g.quad(f.p(x0, y0, 0.03), f.p(x0 + t, y0, 0.03), f.p(x0 + t, y0 + t, 0.03), f.p(x0, y0 + t, 0.03), f.dir(0, 0, 1), (i + j + 60) % 2 ? Mat.Frame : (i * 2 + j + 60) % 3 ? Mat.Accent : Mat.Shutter, [[0.05, 0.05], [0.2, 0.05], [0.2, 0.2], [0.05, 0.2]], 0.9); }
          for (const e of [-1, 1]) box(f, c + e * (r + 0.08) - 0.1, c + e * (r + 0.08) + 0.1, 0.24, spr, 0.022, O, Mat.Stone, 1 | 4);
          for (let i = 0; i < m; i++) { const a0 = (Math.PI * i) / m, a1 = (Math.PI * (i + 1)) / m, P = (a: number, q: number): V3 => f.p(c + Math.cos(a) * q, spr + Math.sin(a) * q, O); g.quad(P(a0, r - 0.02), P(a0, r + 0.18), P(a1, r + 0.18), P(a1, r - 0.02), f.dir(0, 0, 1), Mat.Stone, [[0, 0], [0.1, 0], [0.1, 0.15], [0, 0.15]]); }
          // spout and basin
          disc(g, f, c, spr - 0.28, 0.13, 0.05, Mat.Stone, 12); disc(g, f, c, spr - 0.28, 0.05, 0.07, Mat.Metal, 8);
          box(f, c - r - 0.12, c + r + 0.12, 0.24, 0.52, 0.022, 0.08, Mat.Stone, 1 | 4); box(f, c - r - 0.02, c + r + 0.02, 0.5, 0.535, 0.04, 0.07, Mat.Window, 1);
        }
      });
      lid(top - 0.16, top - 0.1, 0.035, Mat.Stone, 8); lid(top - 0.1, top + 0.03, O + 0.015, Mat.Stone); break;
    }
    case 'rugs': {
      // a plastered wall with the carpet seller's best hung over it to air
      ring(0, 0.3, 0.05, Mat.Stone, 0.6);
      each(({ f, hs }) => { for (let x = -hs + 0.12; x < hs - 0.5;) { const w = Math.min(hs - 0.1 - x, 0.75 + R() * 0.5); if (w < 0.45) break; hangRug(g, f, x + w / 2, top - 0.08, w, Math.min(top - 0.5, 1.2 + R() * 0.45), 0.02, [Mat.Awning, Mat.Door, Mat.Shutter][Math.floor(R() * 2.99)], R); x += w + 0.1 + R() * 0.2; } });
      lid(top - 0.08, top + 0.03, O, Mat.Stone); break;
    }
    case 'vending': {
      // a row of vending machines back to back, lit up, each its own colour
      ring(0, 0.12, 0.02, Mat.Metal, 0.5);
      each(({ f, hs, long }) => {
        const n = Math.max(1, Math.round((2 * hs) / 1.0)), w = (2 * hs) / n;
        for (let k = 0; k < n; k++) {
          const a = -hs + w * k + 0.012, e = a + w - 0.024, body = [Mat.Accent, Mat.Frame, Mat.Shutter, Mat.Door][(k + (long ? 0 : 2) + Math.floor(hash(b.cx, b.cz) * 9)) % 4], y1 = top - 0.12;
          box(f, a, e, 0.12, y1, 0, 0.03, body);
          if (!long && n > 1) { box(f, a + 0.1, e - 0.1, 0.4, 0.9, 0.03, 0.04, Mat.Vent, 1, true); continue; }
          const g0 = a + 0.07, g1 = e - (w > 0.8 ? 0.27 : 0.07), y = 0.78;
          g.pane = 0; g.quad(f.p(g0, y, 0.034), f.p(g1, y, 0.034), f.p(g1, y1 - 0.2, 0.034), f.p(g0, y1 - 0.2, 0.034), f.dir(0, 0, 1), Mat.Window, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.9); g.pane = -1;
          for (const [p, q, u, v] of [[g0 - 0.03, g1 + 0.03, y - 0.03, y], [g0 - 0.03, g1 + 0.03, y1 - 0.2, y1 - 0.17], [g0 - 0.03, g0, y, y1 - 0.2], [g1, g1 + 0.03, y, y1 - 0.2]] as const) box(f, p, q, u, v, 0.03, 0.05, Mat.Metal);
          for (const q of [1.12, 1.46]) if (q < y1 - 0.25) box(f, g0, g1, q, q + 0.02, 0.034, 0.045, Mat.Metal, 1 | 16 | 32);
          box(f, a + 0.05, e - 0.05, y1 - 0.13, y1 - 0.04, 0.03, 0.045, Mat.Lamp);                                  // the lit head
          box(f, a + 0.12, e - 0.12, 0.3, 0.52, 0.03, 0.05, Mat.Metal);                                              // where the can drops
          if (w > 0.8) { box(f, e - 0.2, e - 0.06, 1.2, 1.42, 0.03, 0.05, Mat.Metal); box(f, e - 0.17, e - 0.09, 1.34, 1.39, 0.05, 0.056, Mat.Lamp); box(f, e - 0.16, e - 0.1, 1.24, 1.27, 0.05, 0.058, Mat.Metal); }
        }
      });
      lid(top - 0.12, top + 0.03, 0.04, Mat.Metal); break;
    }
    case 'plant': {
      // the district's plant room: panels, louvres, a pipe run and a strip light
      ring(0, 0.3, 0.05, Mat.Trim, 0.6);
      each(({ f, hs, long }) => {
        const n = Math.max(1, Math.round((2 * hs) / 1.7)), w = (2 * hs) / n;
        for (let k = 0; k < n; k++) {
          const a = -hs + w * k, e = a + w, c = (a + e) / 2;
          box(f, a + 0.02, e - 0.02, 0.32, top - 0.24, 0, 0.022, k % 2 === (long ? 0 : 1) ? Mat.Case : Mat.Metal);
          const hw = Math.min(0.6, w / 2 - 0.16), y1 = top - 0.42, y0 = (k + (long ? 1 : 0)) % 2 ? Math.max(0.6, y1 - 1.1) : y1 - 0.5;
          if (hw < 0.18) continue;
          if (long && k % 2 === 0) {
            // a lit map of the Line behind glass: the stops along it, and a branch that turns off
            const m0 = c - Math.min(0.68, w / 2 - 0.1), m1 = 2 * c - m0, q0 = 0.78, q1 = top - 0.4, ym = q0 + (q1 - q0) * 0.62, xb = m0 + (m1 - m0) * 0.55, yb = q0 + (q1 - q0) * 0.27, at = (u: number) => m0 + (m1 - m0) * u;
            box(f, m0, m1, q0, q1, 0.022, 0.05, Mat.Metal);
            box(f, m0 + 0.05, m1 - 0.05, q0 + 0.05, q1 - 0.05, 0.05, 0.056, Mat.Accent);
            box(f, m0 + 0.05, m1 - 0.05, q1 - 0.17, q1 - 0.05, 0.056, 0.062, Mat.Lamp);
            box(f, at(0.1), at(0.9), ym - 0.02, ym + 0.02, 0.056, 0.064, Mat.Frame);
            box(f, xb - 0.02, xb + 0.02, yb, ym, 0.056, 0.063, Mat.Frame); box(f, xb, at(0.9), yb - 0.02, yb + 0.02, 0.056, 0.063, Mat.Frame);
            for (const [u, y] of [[0.12, ym], [0.33, ym], [0.55, ym], [0.88, ym], [0.88, yb]] as const) { box(f, at(u) - 0.045, at(u) + 0.045, y - 0.045, y + 0.045, 0.056, 0.068, Mat.Frame); box(f, at(u) - 0.02, at(u) + 0.02, y - 0.02, y + 0.02, 0.068, 0.071, Mat.Metal); }
            continue;
          }
          box(f, c - hw, c + hw, y0, y1, 0.022, 0.034, Mat.Metal);
          for (let y = y0 + 0.05; y < y1 - 0.05; y += 0.095) box(f, c - hw + 0.05, c + hw - 0.05, y, y + 0.055, 0.034, 0.062, Mat.Metal, 1 | 16 | 32);
        }
        if (long && hs > 1) { f.box(g, -hs, hs, 0.42, 0.5, 0.022, 0.07, Mat.Accent, { skip: 1 | 16 | 32 }); for (let x = -hs + 0.5; x < hs; x += 1.2) f.box(g, x - 0.03, x + 0.03, 0.39, 0.53, 0.022, 0.078, Mat.Metal, { skip: 1 }); }
        f.box(g, -hs + 0.1, hs - 0.1, top - 0.2, top - 0.165, 0, 0.035, Mat.Lamp, { skip: 1 | 16 | 32 });
      });
      lid(top - 0.14, top + 0.03, O, Mat.Metal); break;
    }
    case 'mani': {
      // a wall of stacked prayer stones, some of them painted, under a course of flat slabs
      each(({ f, hs }) => {
        f.box(g, -hs - 0.05, hs + 0.05, 0, 0.22, 0, 0.05, Mat.Trim, { skip: 1 | 16 | 32, aoLow: 0.55 });
        courses(f, hs, 0.22, top - 0.26, Mat.Trim, 0.2, 0.62, 0.022, 1);
        const n = Math.max(1, Math.round((2 * hs) / 1.5)), w = (2 * hs) / n;
        for (let k = 0; k < n; k++) { const c = -hs + w * (k + 0.5) + (R() - 0.5) * 0.3, q = 0.24 + R() * 0.1, y = 0.75 + R() * (top - 1.7), m = [Mat.Accent, Mat.Door, Mat.Shutter, Mat.Frame][Math.floor(R() * 3.99)]; if (hs < 0.6) continue; box(f, c - q, c + q, y, y + q * 1.5, 0.03, 0.06, Mat.Stone); for (let j = 0; j < 3; j++) box(f, c - q + 0.05, c + q - 0.05 - (j === 2 ? q * 0.5 : 0), y + q * (0.3 + j * 0.4), y + q * (0.3 + j * 0.4) + 0.05, 0.06, 0.066, m); }
      });
      lid(top - 0.26, top - 0.16, 0.05, Mat.Door); lid(top - 0.16, top + 0.03, O + 0.02, Mat.Stone); break;
    }
    case 'wheels': {
      // prayer wheels in a painted timber frame on a stone base
      ring(0, 0.66, 0.05, Mat.Trim, 0.6); ring(0.66, 0.74, O, Mat.Stone);
      each(({ f, hs }) => {
        const n = Math.max(1, Math.round((2 * hs) / 0.56)), w = (2 * hs) / n, y0 = 0.74, y1 = top - 0.34, m0 = y0 + 0.14, m1 = Math.min(y1 - 0.12, m0 + 1.0);
        g.quad(f.p(-hs, y0, 0.006), f.p(hs, y0, 0.006), f.p(hs, y1, 0.006), f.p(-hs, y1, 0.006), f.dir(0, 0, 1), Mat.Bark, [[-hs, 0], [hs, 0], [hs, 1], [-hs, 1]], 0.4);
        for (let k = 0; k <= n; k++) { const x = -hs + w * k; f.box(g, Math.max(-hs - 0.03, x - 0.045), Math.min(hs + 0.03, x + 0.045), y0, y1, -0.02, 0.07, Mat.Door, { skip: 1 | 4 | 8 }); }
        for (let k = 0; k < n; k++) {
          const c = -hs + w * (k + 0.5), W = w / 2 - 0.08, i = W * 0.5;
          for (const [x0, x1, d0, d1, ao] of [[-W, -i, 0.01, 0.055, 0.7], [-i, i, 0.055, 0.055, 1], [i, W, 0.055, 0.01, 0.7]] as const) for (const [u, v, mat] of [[m0, m0 + 0.1, Mat.Awning], [m0 + 0.1, m1 - 0.1, Mat.Lamp], [m1 - 0.1, m1, Mat.Awning]] as const) g.quad(f.p(c + x0, u, d0), f.p(c + x1, u, d1), f.p(c + x1, v, d1), f.p(c + x0, v, d0), f.dir(x1 <= -i ? -0.5 : x0 >= i ? 0.5 : 0, 0, 0.85), mat, [[x0, u], [x1, u], [x1, v], [x0, v]], ao * (mat === Mat.Lamp ? 0.55 : 1));
          for (let q = m0 + 0.2; q < m1 - 0.14; q += 0.16) f.box(g, c - i, c + i, q, q + 0.05, 0.055, 0.062, Mat.Door, { skip: 1 });
          f.box(g, c - 0.02, c + 0.02, m0 - 0.12, m1 + 0.12, 0.02, 0.05, Mat.Metal, { skip: 1 });
        }
      });
      ring(top - 0.34, top - 0.2, 0.045, Mat.Shutter); each(({ f, hs }) => { for (let x = -hs + 0.1; x < hs; x += 0.3) box(f, x, x + 0.12, top - 0.31, top - 0.23, 0.045, 0.08, Mat.Lamp); });
      lid(top - 0.2, top - 0.1, 0.06, Mat.Door, 8); lid(top - 0.1, top + 0.03, O + 0.025, Mat.Plank); break;
    }
    case 'firewood': {
      // the winter's wood, stacked under planks: round ends along the sides
      ring(0, 0.2, 0.05, Mat.Trim, 0.6);
      each(({ f, hs }) => {
        g.quad(f.p(-hs, 0.2, 0.008), f.p(hs, 0.2, 0.008), f.p(hs, top - 0.12, 0.008), f.p(-hs, top - 0.12, 0.008), f.dir(0, 0, 1), Mat.Bark, [[-hs, 0], [hs, 0], [hs, 1], [-hs, 1]], 0.35);
        const r = 0.125, dy = r * 1.72, rows = Math.floor((top - 0.36) / dy);
        for (let j = 0; j < rows; j++) for (let x = -hs + 0.2 + (j % 2 ? r : 0); x < hs - 0.16; x += r * 2) { const q = r * (0.8 + R() * 0.2), d = 0.02 + R() * 0.04; disc(g, f, x, 0.2 + r + dy * j, q, d, Mat.Bark, 7); disc(g, f, x, 0.2 + r + dy * j, q * 0.8, d + 0.004, R() < 0.35 ? Mat.Trim : Mat.Batten, 7); }
        for (const e of [-1, 1]) f.box(g, e * hs - 0.09, e * hs + 0.09, 0.2, top - 0.12, -0.05, 0.065, Mat.Plank, { skip: 1 | 4 | 8 });
      });
      lid(top - 0.12, top + 0.03, O + 0.015, Mat.Plank); break;
    }
    case 'stall': {
      // a festival stall: a planked counter, the lit goods behind it under short curtains, a lantern at each post
      ring(0, 0.1, 0.03, Mat.Stone, 0.6);
      each(({ f, hs, long }) => {
        const y0 = 0.94, y1 = top - 0.16, m = Math.max(3, Math.round((2 * hs) / 0.24)), w = (2 * hs) / m;
        for (let k = 0; k < m; k++) box(f, -hs + w * k + 0.006, -hs + w * (k + 1) - 0.006, 0.1, y0 - 0.06, 0, 0.022, Mat.Plank, 1 | 4 | 8);
        f.box(g, -hs - 0.05, hs + 0.05, y0 - 0.06, y0, 0, 0.075, Mat.Plank, { skip: 1 | 16 | 32 });
        for (const e of [-1, 1]) f.box(g, e * hs - 0.08, e * hs + 0.08, 0, y1, -0.05, 0.05, Mat.Plank, { skip: 1 | 4 | 8 });
        if (long || hs > 0.9) {
          g.pane = R() < 0.5 ? 3 : 0; g.quad(f.p(-hs + 0.08, y0, 0.012), f.p(hs - 0.08, y0, 0.012), f.p(hs - 0.08, y1, 0.012), f.p(-hs + 0.08, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[0, 0], [1, 0], [1, 1], [0, 1]], 0.95); g.pane = -1;
          const n = Math.max(2, Math.round((2 * hs - 0.2) / 0.4)), q = (2 * hs - 0.2) / n, drop = Math.min(0.5, (y1 - y0) * 0.42);
          for (let k = 0; k < n; k++) box(f, -hs + 0.1 + q * k + 0.012, -hs + 0.1 + q * (k + 1) - 0.012, y1 - drop, y1, 0.03 + (k % 2) * 0.01, 0.042 + (k % 2) * 0.01, k % 2 ? Mat.Shutter : Mat.Awning, 0, true);
        } else for (let y = y0 + 0.08; y < y1; y += 0.2) box(f, -hs + 0.08, hs - 0.08, y, y + 0.17, 0, 0.02, Mat.Plank, 1 | 16 | 32);
        f.box(g, -hs, hs, y1 - 0.04, y1 + 0.02, 0, 0.06, Mat.Plank, { skip: 1 | 16 | 32 });
        for (const e of [-1, 1]) { const x = e * (hs - 0.2); box(f, x - 0.06, x + 0.06, y1 - 0.34, y1 - 0.1, 0.05, 0.09, Mat.Lamp, 1); for (const q of [y1 - 0.36, y1 - 0.1]) box(f, x - 0.045, x + 0.045, q, q + 0.02, 0.05, 0.085, Mat.Bark, 1); }
      });
      lid(top - 0.14, top + 0.03, O + 0.02, Mat.RoofTile); break;
    }
    case 'bamboo': {
      // a bamboo fence round a garden's edge, on a stone footing, tied with black cord
      each(({ f, hs }) => { f.box(g, -hs - 0.05, hs + 0.05, 0, 0.3, 0, 0.05, Mat.Stone, { skip: 1 | 16 | 32, aoLow: 0.6 }); });
      each(({ f, hs }) => {
        const n = Math.max(4, Math.round((2 * hs) / 0.1)), w = (2 * hs) / n, y1 = top - 0.12;
        for (let k = 0; k < n; k++) { const x = -hs + w * k, c = x + w / 2; g.quad(f.p(x, 0.3, 0.008), f.p(c, 0.3, 0.044), f.p(c, y1, 0.044), f.p(x, y1, 0.008), f.dir(-0.6, 0, 0.7), Mat.Trim, [[k * 0.3, 0], [k * 0.3 + 0.05, 0], [k * 0.3 + 0.05, 1], [k * 0.3, 1]], 0.8); g.quad(f.p(c, 0.3, 0.044), f.p(x + w, 0.3, 0.008), f.p(x + w, y1, 0.008), f.p(c, y1, 0.044), f.dir(0.6, 0, 0.7), Mat.Trim, [[k * 0.3, 0], [k * 0.3 + 0.05, 0], [k * 0.3 + 0.05, 1], [k * 0.3, 1]], 0.8); }
        for (const y of [0.55, (0.3 + y1) / 2, y1 - 0.28]) { f.box(g, -hs, hs, y, y + 0.07, 0.044, 0.07, Mat.Trim, { skip: 1 | 16 | 32 }); for (let x = -hs + 0.35; x < hs - 0.1; x += 0.7) box(f, x, x + 0.04, y - 0.02, y + 0.09, 0.06, 0.078, Mat.Bark); }
        for (const e of [-1, 1]) f.box(g, e * hs - 0.09, e * hs + 0.09, 0.3, y1, -0.05, 0.06, Mat.Plank, { skip: 1 | 4 | 8 });
      });
      lid(top - 0.12, top + 0.03, O + 0.015, Mat.RoofTile); break;
    }
  }
}

/** a flat disc facing out of a wall */
function disc(g: Geo, f: Frame, s: number, y: number, r: number, d: number, mat: number, n = 10): void {
  const u = (a: number): [number, number] => [s + Math.cos(a) * r, y + Math.sin(a) * r];
  for (let k = 0; k < n / 2 - 1; k++) {
    // strips across, so an even-sided disc costs few triangles
    const a0 = (Math.PI * 2 * k) / n, a1 = (Math.PI * 2 * (k + 1)) / n, [x0, y0] = u(a0), [x1, y1] = u(a1), [x2, y2] = u(Math.PI * 2 - a1 - (Math.PI * 2) / n * 0 ), [x3, y3] = u(Math.PI * 2 - a0);
    g.quad(f.p(x3, y3, d), f.p(x0, y0, d), f.p(x1, y1, d), f.p(x2, y2, d), f.dir(0, 0, 1), mat, [[x3 * 0.5, y3 * 0.5], [x0 * 0.5, y0 * 0.5], [x1 * 0.5, y1 * 0.5], [x2 * 0.5, y2 * 0.5]]);
  }
}
