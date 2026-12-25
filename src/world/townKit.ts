import { Mat, type Box } from '../sim/mapTypes';
import type { LayoutGeom, Building } from '../sim/fromLayout';
import { Frame, Geo, smoothFaces, type V3 } from './geo';
import { FoliageGeo, FTint, rng, fillPlanters } from './foliage';
import { L } from './tex';
import type { Planter } from './props';
import { Face, hangRug, type Opening } from './facade';
import { chhatri } from './jaipur';
import { dressFront, townOf, type Town } from './fronts';
import { buildRows, type Parts, type Unit } from './rows';
import { namer, posterFor, POSTERS } from './names';
import type { SignLook, SignPlate } from './signs';

/**
 * The town's hand-made dressing. Every block of a layout map is parted into a row of houses (rows.ts);
 * each house gets a front of its own kind on every side that looks onto a street (fronts.ts, built from
 * the parts in facade.ts), and a roof of its own.
 *
 * Everything is fixed to a real wall face that looks onto a street, found by
 * sampling just outside each side of each house. Below 2.3 m nothing stands
 * more than 0.1 m proud of its wall, so none of it changes how the map plays.
 */

/** 'modern' (with flat roofs): glass shopfronts, balconies, rooftop plant and billboards; harbour: painted timber and galleries */
export interface KitStyle { roofs: 'pitched' | 'flat'; modern?: boolean; monastery?: boolean; festival?: boolean; harbour?: boolean; pink?: boolean; agra?: boolean }

/** where a piece is fixed: a point on a wall face and the way the face looks (for the floating-piece test) */
export interface Anchor { kind: string; x: number; y: number; z: number; nx: number; nz: number }

export interface Kit {
  geo: Geo;
  foliage: FoliageGeo;
  planters: Planter[];
  anchors: Anchor[];
  /** holes to cut in the blocks' drawn walls */
  openings: Opening[];
  /** the shops' signs */
  plates: SignPlate[];
  /** how each block is parted into houses, and their paint */
  parts: Map<Box, Parts>;
}

const BOUNDS = { x0: -40, x1: 40, z0: -71.5, z1: 80 };
/** behind the attackers' spawn lies the practice range, open ground the layout knows nothing of */
const RANGE_Z = 48.6;

const toned = (mat: Mat, tone: number) => mat + 32 * tone;

interface Side { f: Frame; len: number; u: Unit; endA: boolean; endB: boolean }

/** the sides of a house that are sides of its block, as frames: origin at the face centre on the ground, n out of the house */
function sides(u: Unit): Side[] {
  const cx = (u.x0 + u.x1) / 2, cz = (u.z0 + u.z1) / 2, lx = u.x1 - u.x0, lz = u.z1 - u.z0, b = u.box, out: Side[] = [];
  const bx0 = b.cx - b.sx / 2, bx1 = b.cx + b.sx / 2, bz0 = b.cz - b.sz / 2, bz1 = b.cz + b.sz / 2, eq = (p: number, q: number) => Math.abs(p - q) < 0.01;
  const mk = (ox: number, oz: number, n: V3, len: number) => {
    const f = new Frame([ox, 0, oz], [n[2], 0, -n[0]], n), a = f.p(-len / 2, 0, 0), c = f.p(len / 2, 0, 0);
    const corner = (p: V3) => (eq(p[0], bx0) || eq(p[0], bx1)) && (eq(p[2], bz0) || eq(p[2], bz1));
    out.push({ f, len, u, endA: corner(a), endB: corner(c) });
  };
  if (eq(u.z0, bz0)) mk(cx, u.z0, [0, 0, -1], lx);
  if (eq(u.z1, bz1)) mk(cx, u.z1, [0, 0, 1], lx);
  if (eq(u.x0, bx0)) mk(u.x0, cz, [-1, 0, 0], lz);
  if (eq(u.x1, bx1)) mk(u.x1, cz, [1, 0, 0], lz);
  return out;
}

export function buildTownKit(boxes: readonly Box[], geom: LayoutGeom, style: KitStyle, reserved: readonly Box[] = [], g = new Geo()): Kit {
  g.lid = 6.3;
  const fg = new FoliageGeo();
  const planters: Planter[] = [], anchors: Anchor[] = [], openings: Opening[] = [], plates: SignPlate[] = [];
  const R = rng(9001);
  const town = townOf(style), flat = style.roofs === 'flat', modern = town === 'transit', monk = town === 'monastery', fest = town === 'festival', pink = town === 'pinkcity', agra = town === 'agra';
  const name = namer(town);
  const { units, parts } = buildRows(boxes, geom, town);
  let posters = 0;
  const poster = (): SignLook => POSTERS[posters++ % POSTERS.length];

  // everything a piece could run into: solid boxes (not the floor) and the market canopies
  // (and the space kept for callout signs)
  const solids = [...boxes.filter((b) => (b.collide && b.cy > 0) || b.mat === Mat.Awning), ...reserved];

  /** is a local region in front of a face clear of everything but the house itself */
  const clear = (sd: Side, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number): boolean => {
    const a = sd.f.p(s0, y0, d0), c = sd.f.p(s1, y1, d1);
    const x0 = Math.min(a[0], c[0]), x1 = Math.max(a[0], c[0]), z0 = Math.min(a[2], c[2]), z1 = Math.max(a[2], c[2]);
    for (const b of solids) {
      if (b === sd.u.box) continue;
      if (x1 > b.cx - b.sx / 2 && x0 < b.cx + b.sx / 2 && y1 > b.cy - b.sy / 2 && y0 < b.cy + b.sy / 2 && z1 > b.cz - b.sz / 2 && z0 < b.cz + b.sz / 2) return false;
    }
    return true;
  };
  /** how high the ground stands outside this point of the face: 0 on a street, a lower roof's height, or -1 where nothing should hang */
  const outside = (sd: Side, s: number): number => {
    const p = sd.f.p(s, 0, 0.3);
    if (p[0] < BOUNDS.x0 || p[0] > BOUNDS.x1 || p[2] < BOUNDS.z0 || p[2] > BOUNDS.z1) return -1;
    if (p[2] > 47.5) return p[2] > RANGE_Z ? 0 : -1;
    // a wall pierced by a window (a sill and a lintel with a gap between) takes no dressing
    const q = sd.f.p(s, 0, -0.3);
    if (geom.layout.window.some((w) => q[0] > w[0] - 0.05 && q[0] < w[2] + 0.05 && q[2] > w[1] - 0.05 && q[2] < w[3] + 0.05)) return -1;
    // a face that carries a landmark's own front
    if (geom.layout.landmarks?.some((m) => m.kind === 'hawamahal' && sd.f.n[0] > 0.5 && Math.abs(q[0] + 0.3 - m.r[2]) < 0.4 && q[2] > m.r[1] && q[2] < m.r[3])) return -1;
    if (agra && sd.f.n[2] > 0.5 && q[2] < -71.4) return -1; // the great gate's own wall
    return geom.heightAt(p[0], p[2]);
  };
  const anchor = (kind: string, sd: Side, s: number, y: number) => {
    const p = sd.f.p(s, y, 0);
    anchors.push({ kind, x: p[0], y, z: p[2], nx: sd.f.n[0], nz: sd.f.n[2] });
  };

  const dress = (sd: Side): void => {
    const { u, f } = sd, top = u.h + u.lift;
    // the stretches of this side that look onto a street, and those that rise over a lower roof
    const runs: [number, number, number][] = [];
    let r0 = -sd.len / 2, h0 = NaN;
    for (let s = -sd.len / 2 + 0.125; s < sd.len / 2 + 0.25; s += 0.25) {
      const h = s < sd.len / 2 ? outside(sd, s) : NaN;
      if (h === h0) continue;
      if (h0 >= 0) runs.push([r0, Math.min(sd.len / 2, s - 0.125), h0]);
      r0 = s - 0.125; h0 = h;
    }
    for (const [a, b, ground] of runs) {
      const len = b - a;
      const F = new Face(g, f, u.box, toned(Mat.Wall, u.tone), openings, plates, planters, R);
      if (ground > 0) {
        // the wall over a lower roof: a line under the eaves and plain windows, so no bare slab stands over the street
        if (top - ground < 1.6 || len < 1) continue;
        F.b(a, b, top - 0.3, top - 0.08, 0, 0.14, fest || monk ? Mat.Plank : modern ? Mat.Metal : Mat.Stone, 1 | 16 | 32);
        const n = Math.floor((len - 0.6) / 2.6), wood = fest || monk || town === 'market';
        for (let y = ground + 1.3 + (flat ? 0.5 : 0.9); n > 0 && y + 1.2 < Math.min(top - 0.4, u.h - 0.06); y += 2.8) for (let i = 0; i < n; i++) {
          const s = a + (len * (i + 0.5)) / n;
          if (clear(sd, s - 0.7, s + 0.7, y - 0.3, y + 1.4, 0.02, 0.3)) F.win(s, y, modern ? 1.3 : 0.85, 1.15, { frame: modern ? Mat.Metal : wood ? Mat.Plank : Mat.Frame, trim: modern ? -1 : wood ? Mat.Plank : Mat.Frame, trimW: 0.1, rows: modern ? 1 : 2 });
        }
        continue;
      }
      if (len < 1.2) continue;
      const cornerA = sd.endA && a <= -sd.len / 2 + 0.01, cornerB = sd.endB && b >= sd.len / 2 - 0.01;
      anchor('skirting', sd, (a + b) / 2, 0.2);
      F.cornerA = cornerA ? a : NaN; F.cornerB = cornerB ? b : NaN;
      dressFront(u.kind, { F, a, b, top, cut: u.h, cornerA, cornerB, name: () => { const p = f.p((a + b) / 2, 0, 0); return name(u.kind, p[0], p[2]); },
        ok: (s0, s1, y0, y1, d) => clear(sd, s0, s1, y0, y1, 0.02, d), anchor: (k, s, y) => anchor(k, sd, s, y) });

      // what gathers on a front over the years, wherever it leaves room: a lamp, a rain pipe, a cooler, a rug out to air
      const put = (want: number, w: number, y0: number, y1: number, d: number, tries: number, place: (s: number) => void) => {
        for (let k = 0, done = 0; k < tries && done < want; k++) { const s = a + 0.3 + w + R() * Math.max(0, len - 0.6 - w * 2); if (s + w > b - 0.1 || !F.free(s - w, s + w, y0, y1) || !clear(sd, s - w, s + w, y0, y1, 0.02, d)) continue; place(s); F.take(s - w, s + w, y0, y1); done++; }
      };
      if (!fest) put(len > 3.4 ? 1 + Math.floor(len / 9) : 0, 0.24, 2.85, 3.5, 0.5, 14, (s) => { lantern(g, f, s, 3.0, flat); anchor('lamp', sd, s, 3.2); });
      if (!fest && !monk && u.house) put(R() < 0.6 ? 1 : 0, 0.14, 2.4, u.h - 0.6, 0.2, 8, (s) => { F.pipe(s, top - 0.45); anchor('conduit', sd, s, 3.5); });
      if (modern && R() < 0.75) put(2, 0.5, 3.35, 4.1, 0.45, 10, (s) => {
        const y0 = 3.45;
        F.b(s - 0.42, s + 0.42, y0, y0 + 0.55, 0, 0.38, Mat.Metal); F.b(s - 0.34, s + 0.34, y0 + 0.06, y0 + 0.49, 0.38, 0.39, Mat.Vent, 1 | 4 | 8 | 16 | 32, true); F.b(s - 0.35, s + 0.35, y0 - 0.06, y0, 0, 0.3, Mat.Metal);
        anchor('ac', sd, s, y0 + 0.27);
      });
      if (town === 'market') put(R() < 0.4 ? 1 : 0, 0.65, 3.0, 4.8, 0.2, 10, (s) => { rug(g, f, s, 4.75, R); anchor('rug', sd, s, 4.2); });

      // a stretch still bare at eye height gets something to look at: a print, a board, a sunk panel
      for (let s = a + 0.95; s <= b - 0.95; s += 0.35) {
        if (!F.free(s - 0.85, s + 0.85, 0.85, 2.45) || !clear(sd, s - 0.8, s + 0.8, 0.8, 2.4, 0.02, 0.4)) continue;
        const q = R(), y = u.kind === 'kura' ? 2.12 : 1.6;
        if (q < (modern ? 0.7 : 0.45)) {
          const w = modern ? 0.62 : 0.5, h = modern ? 0.72 : 0.55;
          F.b(s - w - 0.06, s + w + 0.06, y - h - 0.06, y + h + 0.06, 0, 0.035, modern ? Mat.Metal : Mat.Plank);
          const p = f.p(s, 0, 0); F.sign(s, y, w * 2, h * 2, town === 'transit' && R() < 0.3 ? posterFor(town, R()) : { ...name(u.kind, p[0], p[2]), poster: true }, 0.06);
        } else if (flat && !modern) F.niche(s, 1.0, 1.75, 0.45, toned(Mat.Wall, u.tone), Mat.Stone);
        else { const wd = fest ? Mat.Plank : modern ? Mat.Metal : Mat.Frame; F.win(s, 1.15, fest ? 1.3 : 0.9, 1.05, { frame: wd, trim: wd, trimW: 0.11, cols: fest ? 3 : 2, rows: 2, grille: fest ? 'slats' : modern ? 'none' : 'bars', sill: fest ? Mat.Plank : Mat.Stone }); anchor('window', sd, s, 1.6); }
        F.take(s - 1.5, s + 1.5, 0.8, 2.5);
      }

      // greenery: pots of flowers in iron rings, two or three to a group above head height, and grass along the wall's foot
      if (!modern) put(Math.round(len / (monk ? 11 : fest ? 10 : 7) + R() * 0.8 - 0.3), 0.5, 2.4, 3.3, 0.4, 14, (s) => {
        const n = 2 + (R() < 0.45 ? 1 : 0), clay = fest ? Mat.Trim : town === 'harbour' && R() < 0.5 ? Mat.Shutter : Mat.RoofTile;
        for (let k = 0; k < n; k++) {
          const q = s + (k - (n - 1) / 2) * 0.36, y = 2.46 + (k % 2) * 0.26 + R() * 0.05, r = 0.1;
          pot(g, f, q, y, r, 0.2, clay); f.box(g, q - r - 0.02, q + r + 0.02, y + 0.1, y + 0.125, 0, r * 2 + 0.05, Mat.Metal, { skip: 1 });
          planters.push({ f, s0: q, s1: q, y: y + 0.2, pot: 0.15 + R() * 0.05 });
        }
        anchor('pot', sd, s, 2.6);
      });
      for (let s = a + 0.4; s < b - 0.4; s += 0.6 + R() * 1.4) {
        if (R() > (modern ? 0.08 : flat ? 0.25 : 0.45)) continue;
        if (!F.free(s - 0.2, s + 0.2, 0, 0.4) || !clear(sd, s - 0.3, s + 0.3, 0.05, 0.6, 0.02, 0.3)) continue;
        tuft(fg, f, s, R);
      }
    }
  };

  for (const u of units) {
    const wallMat = toned(Mat.Wall, u.tone), top = u.h + u.lift;
    const b: Building = { x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, h: top, tone: u.tone };
    // the storey this house adds to its block
    if (u.lift > 0) new Frame([(u.x0 + u.x1) / 2, 0, (u.z0 + u.z1) / 2], [1, 0, 0], [0, 0, 1]).box(g, -(u.x1 - u.x0) / 2, (u.x1 - u.x0) / 2, u.h, top, -(u.z1 - u.z0) / 2, (u.z1 - u.z0) / 2, wallMat, { skip: 4 | 8 });
    if (flat) flatRoof(g, b, wallMat, R, modern, monk, plates, poster, u.house, pink || agra, agra ? Mat.Stone : wallMat);
    else {
      const lx = u.x1 - u.x0, lz = u.z1 - u.z0, alongX = Math.abs(lx - lz) < 3 ? R() < 0.5 : lx >= lz;
      pitchedRoof(g, new Frame([(u.x0 + u.x1) / 2, 0, (u.z0 + u.z1) / 2], alongX ? [1, 0, 0] : [0, 0, 1], alongX ? [0, 0, 1] : [1, 0, 0]), alongX ? lx : lz, top, (alongX ? lz : lx) / 2, wallMat, town, R);
    }
    for (const sd of sides(u)) dress(sd);
  }

  fillPlanters(fg, planters, R, flat ? 0.15 : 0.4);
  g.lid = Infinity;
  return { geo: g, foliage: fg, planters, anchors, openings, plates, parts };
}

// ---------------------------------------------------------------- pieces

/** pitched tile roof over a whole house: two tiled slopes, ridge, fascia, eave soffits and gable ends */
function pitchedRoof(g: Geo, f: Frame, len: number, top: number, half: number, wallMat: number, town: Town, R: () => number): void {
  const over = 0.38, rise = Math.min(2.2, 0.35 + half * 0.38), eaveY = top + 0.02, ridgeY = top + rise, w = half + over;
  const s0 = -len / 2 - 0.3, s1 = len / 2 + 0.3, slope = Math.hypot(w, rise - 0.02);
  for (const sg of [1, -1]) {
    const n = f.dir(0, w, sg * (rise - 0.02));
    g.quad(f.p(s0, eaveY, sg * w), f.p(s1, eaveY, sg * w), f.p(s1, ridgeY, 0), f.p(s0, ridgeY, 0), n, Mat.RoofTile,
      [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, slope * 0.5], [s0 * 0.5, slope * 0.5]], [0.82, 0.82, 1, 1]);
    g.quad(f.p(s0, eaveY, sg * w), f.p(s1, eaveY, sg * w), f.p(s1, eaveY, sg * half), f.p(s0, eaveY, sg * half), [0, -1, 0], Mat.Plank,
      [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, over * 0.5], [s0 * 0.5, over * 0.5]], 0.5);
    f.box(g, s0, s1, eaveY - 0.14, eaveY + 0.02, sg > 0 ? w - 0.04 : -w, sg > 0 ? w : -w + 0.04, Mat.Plank, { ao: 0.9 });
  }
  const r = 0.11;
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI, a1 = ((i + 1) / 4) * Math.PI, am = (a0 + a1) / 2;
    const y0 = ridgeY + Math.sin(a0) * r, y1 = ridgeY + Math.sin(a1) * r, d0 = Math.cos(a0) * r, d1 = Math.cos(a1) * r;
    g.quad(f.p(s0, y0, d0), f.p(s1, y0, d0), f.p(s1, y1, d1), f.p(s0, y1, d1), f.dir(0, Math.sin(am), Math.cos(am)), Mat.Roof,
      [[s0 * 0.5, i * 0.05], [s1 * 0.5, i * 0.05], [s1 * 0.5, (i + 1) * 0.05], [s0 * 0.5, (i + 1) * 0.05]], 1);
  }
  // chimneys through the tiles, each with its cap and pots
  const roofAt = (d: number) => ridgeY - (ridgeY - eaveY) * (Math.abs(d) / w);
  if (town !== 'festival' && half > 0.9) for (let k = 0; k < (len > 6 ? 2 : 1); k++) {
    if (R() < 0.35) continue;
    const s = (k ? 1 : -1) * len * (0.2 + R() * 0.2), d = (R() < 0.5 ? -1 : 1) * half * (0.2 + R() * 0.3), cw = 0.24 + R() * 0.12, cy = ridgeY + 0.35 + R() * 0.35, y = roofAt(Math.abs(d) + cw) - 0.05;
    f.box(g, s - cw * 1.4, s + cw * 1.4, y, cy, d - cw, d + cw, R() < 0.5 ? wallMat : Mat.Stone, { skip: 4 });
    f.box(g, s - cw * 1.4 - 0.06, s + cw * 1.4 + 0.06, cy, cy + 0.1, d - cw - 0.06, d + cw + 0.06, Mat.Stone, {});
    for (const q of [-0.5, 0.5]) f.box(g, s + q * cw * 1.3 - 0.07, s + q * cw * 1.3 + 0.07, cy + 0.1, cy + 0.34, d - 0.07, d + 0.07, Mat.RoofTile, { skip: 4 });
  }
  // a dormer or two: a small window with its own little gable, standing up out of the slope
  if (half > 2.3 && len > 3.6 && town !== 'festival') for (const sg of [1, -1]) {
    if (R() < 0.45) continue;
    const s = (R() - 0.5) * (len - 3), d1 = sg * half * 0.72, dw = 0.62, y0 = roofAt(d1), y1 = y0 + 0.95, d0 = sg * Math.max(0.1, w * (1 - (y1 + 0.35 - eaveY) / (ridgeY - eaveY))), q = new Frame(f.p(s, 0, d1), [f.t[0] * sg, 0, f.t[2] * sg], [f.n[0] * sg, 0, f.n[2] * sg]), back = -Math.abs(d1 - d0);
    q.box(g, -dw, dw, y0 - 0.12, y1, back, 0, wallMat, { skip: 1 | 4 | 8 });
    g.quad(q.p(-0.36, y0 + 0.12, 0.012), q.p(0.36, y0 + 0.12, 0.012), q.p(0.36, y1 - 0.06, 0.012), q.p(-0.36, y1 - 0.06, 0.012), q.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
    for (const [x0, x1, ya, yb] of [[-0.44, -0.36, y0 + 0.04, y1 + 0.02], [0.36, 0.44, y0 + 0.04, y1 + 0.02], [-0.36, 0.36, y1 - 0.06, y1 + 0.02], [-0.5, 0.5, y0 + 0.02, y0 + 0.12], [-0.02, 0.02, y0 + 0.12, y1 - 0.06]]) q.box(g, x0, x1, ya, yb, 0, 0.07, Mat.Frame, { skip: 1 });
    const yr = y1 + 0.45;
    g.tri(q.p(-dw, y1, 0), q.p(dw, y1, 0), q.p(0, yr, 0), q.dir(0, 0, 1), wallMat, [[-0.3, 0], [0.3, 0], [0, 0.22]], 0.9);
    for (const e of [-1, 1]) g.quad(q.p(e * (dw + 0.14), y1 - 0.09, 0.16), q.p(0, yr + 0.02, 0.16), q.p(0, yr + 0.02, back - 0.2), q.p(e * (dw + 0.14), y1 - 0.09, back - 0.2), q.dir(e * 0.5, 0.75, 0), Mat.RoofTile, [[0, 0], [0, 0.4], [0.8, 0.4], [0.8, 0]], 1);
  }
  // gable ends in the house's own paint, flush with its end walls
  for (const [s, sg] of [[-len / 2, -1], [len / 2, 1]] as const) {
    g.tri(f.p(s, top, -half), f.p(s, top, half), f.p(s, ridgeY - 0.05, 0), f.dir(sg, 0, 0), wallMat,
      [[-half * 0.5, top * 0.5], [half * 0.5, top * 0.5], [0, (ridgeY - 0.05) * 0.5]], 0.95);
    // the edge of the tiles over it: a painted board up each side, and the boards of the overhang seen from below
    const e = s + sg * 0.3, th = 0.17;
    for (const d of [1, -1]) {
      g.quad(f.p(e, eaveY - th, d * w), f.p(e, eaveY, d * w), f.p(e, ridgeY, 0), f.p(e, ridgeY - th, 0), f.dir(sg, 0, 0), Mat.Plank, [[0, 0], [0, 0.09], [slope * 0.5, 0.09], [slope * 0.5, 0]], 1);
      g.quad(f.p(s, eaveY - 0.02, d * w), f.p(e, eaveY - 0.02, d * w), f.p(e, ridgeY - 0.02, 0), f.p(s, ridgeY - 0.02, 0), f.dir(0, -w, -d * (rise - 0.02)), Mat.Plank, [[0, 0], [0.15, 0], [0.15, slope * 0.5], [0, slope * 0.5]], 0.55);
    }
  }
}

/** flat roof: a parapet round the edge, merlons on some, and now and then a small room or a water tank on top */
function flatRoof(g: Geo, h: Building, wallMat: number, R: () => number, modern: boolean, monk: boolean, plates: SignPlate[], poster: () => SignLook, house: boolean, pink: boolean, kioskMat: number): void {
  const top = h.h, t = Math.min(0.28, (h.x1 - h.x0) * 0.3, (h.z1 - h.z0) * 0.3), ph = [0.5, 0.32, 0.85][Math.floor(R() * 3)];
  const f = new Frame([(h.x0 + h.x1) / 2, 0, (h.z0 + h.z1) / 2], [1, 0, 0], [0, 0, 1]);
  const hx = (h.x1 - h.x0) / 2, hz = (h.z1 - h.z0) / 2;
  // four parapet walls, outer faces flush with the house
  f.box(g, -hx, hx, top, top + ph, -hz, -hz + t, wallMat, { skip: 4 });
  f.box(g, -hx, hx, top, top + ph, hz - t, hz, wallMat, { skip: 4 });
  f.box(g, -hx, -hx + t, top, top + ph, -hz + t, hz - t, wallMat, { skip: 4 | 1 | 2 });
  f.box(g, hx - t, hx, top, top + ph, -hz + t, hz - t, wallMat, { skip: 4 | 1 | 2 });
  // a stone coping along the top
  f.box(g, -hx - 0.04, hx + 0.04, top + ph, top + ph + 0.07, -hz - 0.04, -hz + t + 0.02, Mat.Stone, { skip: 4 });
  f.box(g, -hx - 0.04, hx + 0.04, top + ph, top + ph + 0.07, hz - t - 0.02, hz + 0.04, Mat.Stone, { skip: 4 });
  if (!house) return;
  if (modern) { roofPlant(g, h, f, R, plates, poster); return; }
  if (monk) { monkRoof(g, h, f, wallMat, R); return; }
  if (pink) {
    // domed kiosks on the corners of the taller houses, a row of white points along the parapet of the rest
    const q = Math.min(hx, hz);
    if (top > 5 && q > 1.5 && R() < 0.62) { const r = Math.min(0.85, q * 0.34), n = R() < 0.35 ? 2 : 1, sx = R() < 0.5 ? -1 : 1, sz = R() < 0.5 ? -1 : 1; for (let k = 0; k < n; k++) { const e = k ? -1 : 1, p = f.p(sx * e * (hx - r - 0.35), 0, sz * (hz - r - 0.35)); chhatri(g, p[0], top + ph * 0.6, p[2], r, 1.35, kioskMat, 4, 8); } }
    else for (const sg of [-1, 1]) for (let s = -hx + 0.3; s < hx - 0.2; s += 0.62) g.tri(f.p(s - 0.17, top + ph + 0.07, sg * (hz - 0.02)), f.p(s + 0.17, top + ph + 0.07, sg * (hz - 0.02)), f.p(s, top + ph + 0.42, sg * (hz - 0.02)), [0, 0, sg], Mat.Frame, [[0, 0], [0.17, 0], [0.08, 0.17]]);
    return;
  }
  if (R() < 0.35) {
    // merlons along the long sides
    const along = hx >= hz;
    const L2 = along ? hx : hz;
    for (let s = -L2 + 0.4; s < L2 - 0.4; s += 1.1) {
      for (const sg of [-1, 1]) {
        if (along) f.box(g, s, s + 0.5, top + ph + 0.07, top + ph + 0.5, sg < 0 ? -hz : hz - t, sg < 0 ? -hz + t : hz, wallMat, { skip: 4 });
        else f.box(g, sg < 0 ? -hx : hx - t, sg < 0 ? -hx + t : hx, top + ph + 0.07, top + ph + 0.5, s, s + 0.5, wallMat, { skip: 4 });
      }
    }
  }
  const rr = R();
  if (rr < 0.3 && hx > 2.5 && hz > 2.5) {
    // a small room on the roof with its own door, set back from the street
    const w = 2.2 + R() * 1.2, d = 2 + R(), hh = 2.1;
    const ox = (R() - 0.5) * (hx - w / 2 - 0.6), oz = (R() - 0.5) * (hz - d / 2 - 0.6);
    f.box(g, ox - w / 2, ox + w / 2, top, top + hh, oz - d / 2, oz + d / 2, wallMat, { skip: 4 });
    f.box(g, ox - w / 2 - 0.1, ox + w / 2 + 0.1, top + hh, top + hh + 0.12, oz - d / 2 - 0.1, oz + d / 2 + 0.1, Mat.Stone, {});
  } else if (rr < 0.6 && hx > 1.9 && hz > 1.9) {
    // a dome on a drum, with small round-headed windows and a brass finial
    const q0 = g.quads.length, r = Math.min(hx, hz, 2.6) - 0.55, n = 16, y0 = top + 0.75, m = 5, H = r * 1.02;
    const P = (k: number, v: number): V3 => { const a = (k / n) * Math.PI * 2, e = (v / m) * Math.PI / 2, q = Math.cos(e) * r * (v === 0 ? 1.0 : 1.03); return f.p(Math.cos(a) * q, y0 + Math.sin(e) * H, Math.sin(a) * q); };
    for (let k = 0; k < n; k++) {
      const am = ((k + 0.5) / n) * Math.PI * 2, d0: V3 = [Math.cos(am), 0, Math.sin(am)], a = P(k, 0), b = P(k + 1, 0);
      g.quad([a[0], top, a[2]], [b[0], top, b[2]], b, a, d0, wallMat, [[k * 0.2, 0], [k * 0.2 + 0.2, 0], [k * 0.2 + 0.2, 0.37], [k * 0.2, 0.37]], 0.9);
      for (let v = 0; v < m; v++) { const em = ((v + 0.5) / m) * Math.PI / 2; g.quad(P(k, v), P(k + 1, v), P(k + 1, v + 1), P(k, v + 1), [Math.cos(am) * Math.cos(em), Math.sin(em), Math.sin(am) * Math.cos(em)], Mat.Stone, [[k * 0.2, v * 0.2], [k * 0.2 + 0.2, v * 0.2], [k * 0.2 + 0.2, v * 0.2 + 0.2], [k * 0.2, v * 0.2 + 0.2]], 1); }
    }
    smoothFaces(g, q0);
    f.box(g, -0.05, 0.05, y0 + H - 0.05, y0 + H + 0.75, -0.05, 0.05, Mat.Frame, {}); f.box(g, -0.13, 0.13, y0 + H + 0.2, y0 + H + 0.42, -0.13, 0.13, Mat.Frame, {});
  } else if (rr < 0.72 && hx > 1.5 && hz > 1.5) {
    // an energy pylon: a tapering lattice mast with a glowing ring, the market's tech twist
    const ox = (R() - 0.5) * (hx - 1.2), oz = (R() - 0.5) * (hz - 1.2), H = 4.5 + R() * 2;
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const b0 = 0.55, b1 = 0.12;
      for (let k = 0; k < 4; k++) {
        const t0 = k / 4, t1 = (k + 1) / 4, r0 = b0 + (b1 - b0) * t0, r1 = b0 + (b1 - b0) * t1;
        const x = ox + lx * (r0 + r1) / 2, z = oz + lz * (r0 + r1) / 2;
        f.box(g, x - 0.04, x + 0.04, top + H * t0, top + H * t1, z - 0.04, z + 0.04, Mat.Metal, { skip: 4 | 8 });
      }
    }
    for (const t of [0.3, 0.6]) f.box(g, ox - 0.5 + t * 0.4, ox + 0.5 - t * 0.4, top + H * t - 0.04, top + H * t + 0.04, oz - 0.5 + t * 0.4, oz + 0.5 - t * 0.4, Mat.Metal, {});
    f.box(g, ox - 0.32, ox + 0.32, top + H - 0.35, top + H - 0.2, oz - 0.32, oz + 0.32, Mat.Lamp, {});
    f.box(g, ox - 0.06, ox + 0.06, top + H, top + H + 0.9, oz - 0.06, oz + 0.06, Mat.Metal, {});
    f.box(g, ox - 0.09, ox + 0.09, top + H + 0.9, top + H + 1.05, oz - 0.09, oz + 0.09, Mat.Lamp, {});
  } else if (rr < 0.86 && hx > 1.5 && hz > 1.5) {
    // a water tank on legs
    const ox = (R() - 0.5) * (hx - 1.2), oz = (R() - 0.5) * (hz - 1.2);
    for (const [lx, lz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) f.box(g, ox + lx - 0.05, ox + lx + 0.05, top, top + 0.8, oz + lz - 0.05, oz + lz + 0.05, Mat.Metal, { skip: 4 | 8 });
    f.box(g, ox - 0.6, ox + 0.6, top + 0.8, top + 1.9, oz - 0.6, oz + 0.6, Mat.Metal, {});
  }
}

/** a carpet hung out on a brass rod, knobs at its ends */
function rug(g: Geo, f: Frame, s: number, y: number, R: () => number): void {
  const w = 1.0 + R() * 0.35;
  f.box(g, s - w / 2 - 0.12, s + w / 2 + 0.12, y - 0.02, y + 0.02, 0.05, 0.09, Mat.Frame, {});
  for (const e of [-1, 1]) f.box(g, s + e * (w / 2 + 0.14) - 0.035, s + e * (w / 2 + 0.14) + 0.035, y - 0.045, y + 0.045, 0.02, 0.105, Mat.Frame, { skip: 1 });
  hangRug(g, f, s, y - 0.01, w, 1.35 + R() * 0.25, 0.06, [Mat.Awning, Mat.Door, Mat.Shutter][Math.floor(R() * 2.99)], R);
}

/** a wall lantern: back plate, iron arm, and a small glass box in an iron cage with a cap */
function lantern(g: Geo, f: Frame, s: number, y: number, brass: boolean): void {
  const cage = brass ? Mat.Frame : Mat.Metal;
  f.box(g, s - 0.07, s + 0.07, y + 0.05, y + 0.38, 0, 0.03, Mat.Metal, { skip: 1 });
  f.box(g, s - 0.02, s + 0.02, y + 0.3, y + 0.34, 0.03, 0.31, Mat.Metal, { skip: 1 });
  const c0 = 0.2, c1 = 0.4, h0 = y - 0.06, h1 = y + 0.2, r = 0.022;
  f.box(g, s - 0.07, s + 0.07, h0 + 0.02, h1 - 0.02, c0 + 0.03, c1 - 0.03, Mat.Lamp, {});
  for (const [ds, dd] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
    const cs = s + ds * 0.09, cd = dd ? c1 - 0.02 : c0 + 0.02;
    f.box(g, cs - r, cs + r, h0, h1, cd - r, cd + r, cage, { skip: 4 | 8 });
  }
  f.box(g, s - 0.12, s + 0.12, h1, h1 + 0.05, c0 - 0.02, c1 + 0.02, cage, {});
  f.box(g, s - 0.06, s + 0.06, h1 + 0.05, h1 + 0.1, c0 + 0.04, c1 - 0.04, cage, {});
  f.box(g, s - 0.1, s + 0.1, h0 - 0.04, h0, c0, c1, cage, {});
}

/** a plant pot against the wall: eight-sided, wider at the lip */
function pot(g: Geo, f: Frame, s: number, base: number, r: number, h: number, mat: number): void {
  const n = 8, d = r + 0.02, P = (a: number, q: number, y: number): V3 => f.p(s + Math.cos(a) * q, base + y, d + Math.sin(a) * q);
  const rows: [number, number, number, number][] = [[0, h * 0.8, r * 0.68, r * 0.95], [h * 0.8, h, r * 1.08, r * 1.08]];
  for (let k = 0; k < n; k++) {
    const a0 = (Math.PI * 2 * k) / n, a1 = (Math.PI * 2 * (k + 1)) / n, am = (a0 + a1) / 2;
    if (Math.sin(am) < -0.5) continue;
    for (const [y0, y1, r0, r1] of rows) g.quad(P(a1, r0, y0), P(a0, r0, y0), P(a0, r1, y1), P(a1, r1, y1), f.dir(Math.cos(am), 0.1, Math.sin(am)), mat, [[k * 0.1, y0], [k * 0.1 + 0.1, y0], [k * 0.1 + 0.1, y1], [k * 0.1, y1]], [0.8, 0.8, 1, 1]);
  }
  g.quad(P(Math.PI * 1.25, r, h - 0.03), P(Math.PI * 1.75, r, h - 0.03), P(Math.PI * 0.25, r, h - 0.03), P(Math.PI * 0.75, r, h - 0.03), [0, 1, 0], Mat.Bark, [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]], 0.5);
}

/** a tuft of grass at the foot of the wall */
function tuft(fg: FoliageGeo, f: Frame, s: number, R: () => number): void {
  const h = 0.28 + R() * 0.2, w = 0.45 + R() * 0.3, d = 0.08 + R() * 0.03, up: V3 = [0, 1, 0];
  for (const a of [0.35, -0.35]) {
    const ca = Math.cos(a) * w / 2, sa = Math.sin(a) * w / 2;
    fg.card(f.p(s - ca, 0, d - sa), f.p(s + ca, 0, d + sa), f.p(s + ca, h, d + sa), f.p(s - ca, h, d - sa),
      [up, up, up, up], L.Tuft, FTint.Grass, [0.6, 0.6, 1, 1], [0, 0, 0.35, 0.35]);
  }
}

/** rooftop plant on a modern block: AC units, a vent stack, an aerial and, on big roofs, a lit billboard */
function roofPlant(g: Geo, h: Building, f: Frame, R: () => number, plates: SignPlate[], poster: () => SignLook): void {
  const top = h.h, hx = (h.x1 - h.x0) / 2, hz = (h.z1 - h.z0) / 2;
  const n = 1 + Math.floor(R() * 3);
  for (let i = 0; i < n && hx > 1.6 && hz > 1.6; i++) {
    const ox = (R() - 0.5) * (hx * 2 - 2.4), oz = (R() - 0.5) * (hz * 2 - 2.4);
    f.box(g, ox - 0.6, ox + 0.6, top, top + 0.8, oz - 0.45, oz + 0.45, Mat.Metal, { skip: 4 });
    f.box(g, ox - 0.45, ox + 0.45, top + 0.8, top + 0.84, oz - 0.3, oz + 0.3, Mat.Vent, { skip: 4, fit: true });
  }
  if (R() < 0.45) {
    const ox = (R() - 0.5) * hx, oz = (R() - 0.5) * hz;
    f.box(g, ox - 0.03, ox + 0.03, top, top + 4.5, oz - 0.03, oz + 0.03, Mat.Metal, {});
    f.box(g, ox - 0.07, ox + 0.07, top + 4.5, top + 4.65, oz - 0.07, oz + 0.07, Mat.Lamp, {});
  }
  // a billboard along the long side of a big roof, facing out over the street
  if ((hx > 2.6 || hz > 2.6) && hx > 1.2 && hz > 1.2 && R() < 0.4) {
    const along = hx >= hz, L2 = Math.min((along ? hx : hz) - 0.2, 3.6);
    const back = (along ? hz : hx) - 0.5;
    const sg = R() < 0.5 ? -1 : 1;
    for (const k of [-0.7, 0.7]) {
      const a = k * L2;
      if (along) f.box(g, a - 0.08, a + 0.08, top, top + 2.2, sg * back - 0.08, sg * back + 0.08, Mat.Metal, {});
      else f.box(g, sg * back - 0.08, sg * back + 0.08, top, top + 2.2, a - 0.08, a + 0.08, Mat.Metal, {});
    }
    const n = along ? f.dir(0, 0, sg) : f.dir(sg, 0, 0), c = along ? f.p(0, top + 3.3, sg * (back + 0.13)) : f.p(sg * (back + 0.13), top + 3.3, 0), look = poster();
    if (along) f.box(g, -L2, L2, top + 2.2, top + 4.4, sg * back - 0.12, sg * back + 0.12, Mat.Metal, {});
    else f.box(g, sg * back - 0.12, sg * back + 0.12, top + 2.2, top + 4.4, -L2, L2, Mat.Metal, {});
    plates.push({ text: look.text, look, x: c[0], y: c[1], z: c[2], nx: n[0], nz: n[2], w: L2 * 2 - 0.24, h: 1.98 });
  }
}

/** a monastery roof: gilded victory banners on the corners, and on some a gilded pavilion */
function monkRoof(g: Geo, h: Building, f: Frame, wallMat: number, R: () => number): void {
  const top = h.h + 0.57, hx = (h.x1 - h.x0) / 2, hz = (h.z1 - h.z0) / 2;
  if (hx < 1.2 || hz < 1.2) return;
  // victory banners: black cloth drums with a gilded crown, on the corners
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (R() < 0.35) continue;
    const x = sx * (hx - 0.3), z = sz * (hz - 0.3);
    f.box(g, x - 0.18, x + 0.18, top, top + 1.1, z - 0.18, z + 0.18, Mat.Metal, { skip: 4 });
    f.box(g, x - 0.22, x + 0.22, top + 0.25, top + 0.35, z - 0.22, z + 0.22, Mat.Frame, {});
    f.box(g, x - 0.12, x + 0.12, top + 1.1, top + 1.45, z - 0.12, z + 0.12, Mat.Frame, {});
    f.box(g, x - 0.04, x + 0.04, top + 1.45, top + 1.75, z - 0.04, z + 0.04, Mat.Frame, {});
  }
  // on bigger roofs, now and then, a little chapel with a gilded pyramid roof
  if (hx > 2.6 && hz > 2.6 && R() < 0.4) {
    const w = 2.0 + R() * 1.0, hh = 2.0, y0 = h.h;
    const ox = (R() - 0.5) * (hx - w - 0.8), oz = (R() - 0.5) * (hz - w - 0.8);
    f.box(g, ox - w / 2, ox + w / 2, y0, y0 + hh, oz - w / 2, oz + w / 2, wallMat, { skip: 4 });
    f.box(g, ox - w / 2 - 0.02, ox + w / 2 + 0.02, y0 + hh - 0.55, y0 + hh - 0.1, oz - w / 2 - 0.02, oz + w / 2 + 0.02, Mat.Plank, { skip: 4 | 8 });
    const e = w / 2 + 0.45, yE = y0 + hh, apex = f.p(ox, yE + 1.3, oz);
    const c = [f.p(ox - e, yE + 0.15, oz - e), f.p(ox + e, yE + 0.15, oz - e), f.p(ox + e, yE + 0.15, oz + e), f.p(ox - e, yE + 0.15, oz + e)];
    const mids = [f.p(ox, yE, oz - e), f.p(ox + e, yE, oz), f.p(ox, yE, oz + e), f.p(ox - e, yE, oz)];
    const ns: [number, number, number][] = [[0, 0.8, -1], [1, 0.8, 0], [0, 0.8, 1], [-1, 0.8, 0]];
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], m = mids[k];
      g.tri(a, m, apex, ns[k], Mat.RoofTile, [[0, 0], [e, 0], [e / 2, 1.3]]);
      g.tri(m, b, apex, ns[k], Mat.RoofTile, [[0, 0], [e, 0], [e / 2, 1.3]]);
    }
    g.quad(c[0], c[1], c[2], c[3], [0, -1, 0], Mat.Plank, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    f.box(g, ox - 0.1, ox + 0.1, yE + 1.2, yE + 1.75, oz - 0.1, oz + 0.1, Mat.Frame, {});
  }
}
