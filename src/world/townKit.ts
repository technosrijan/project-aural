import { Mat, type Box } from '../sim/mapTypes';
import type { LayoutGeom, Building } from '../sim/fromLayout';
import { Frame, Geo, type V3 } from './geo';
import { FoliageGeo, FTint, rng, fillPlanters } from './foliage';
import { L } from './tex';
import type { Planter } from './props';

/**
 * The town's hand-made dressing, placed on the street faces of each house of a
 * layout map: skirting, string courses, corner stones, windows on every floor
 * lined up in bays, doors, lanterns on brackets, vines, and a roof per house.
 *
 * Everything is fixed to a real wall face that looks onto a street, found by
 * sampling just outside each side of each house. Below 2.3 m nothing stands
 * more than 0.1 m proud of its wall, so none of it changes how the map plays.
 *
 * Two styles: 'pitched' (a hill town: tiled roofs, shutters, planters, vines)
 * and 'flat' (a desert market: parapets, arched doors, wooden window screens,
 * awnings over shop doors, hanging rugs, rooftop rooms).
 */

/** 'modern' (with flat roofs): glass shopfronts, ribbon windows, neon, rooftop plant and billboards */
export interface KitStyle { roofs: 'pitched' | 'flat'; modern?: boolean; monastery?: boolean; festival?: boolean }

/** where a piece is fixed: a point on a wall face and the way the face looks (for the floating-piece test) */
export interface Anchor { kind: string; x: number; y: number; z: number; nx: number; nz: number }

export interface Kit {
  geo: Geo;
  foliage: FoliageGeo;
  planters: Planter[];
  anchors: Anchor[];
}

const BOUNDS = { x0: -40, x1: 40, z0: -71.5, z1: 47.5 };
const STOREY0 = 3.2, STOREY = 2.9, BAY = 3.2;

const toned = (mat: Mat, tone: number) => mat + 32 * tone;

interface Side { f: Frame; len: number; b: Building; box: Box }

/** the four sides of a house as frames: origin at the face centre on the ground, n out of the house */
function sides(b: Building, box: Box): Side[] {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, lx = b.x1 - b.x0, lz = b.z1 - b.z0;
  const mk = (ox: number, oz: number, n: V3, len: number): Side => ({ f: new Frame([ox, 0, oz], [n[2], 0, -n[0]], n), len, b, box });
  return [
    mk(cx, b.z0, [0, 0, -1], lx),
    mk(cx, b.z1, [0, 0, 1], lx),
    mk(b.x0, cz, [-1, 0, 0], lz),
    mk(b.x1, cz, [1, 0, 0], lz),
  ];
}

export function buildTownKit(boxes: readonly Box[], geom: LayoutGeom, style: KitStyle, reserved: readonly Box[] = []): Kit {
  const g = new Geo();
  const fg = new FoliageGeo();
  const planters: Planter[] = [];
  const anchors: Anchor[] = [];
  const R = rng(9001);
  const flat = style.roofs === 'flat';
  const modern = !!style.modern;
  const monk = !!style.monastery && !modern;
  // the festival town (with pitched roofs): timber-framed town houses, lattice windows, a pent roof over the street, curtains in the doors
  const fest = !!style.festival && !flat && !modern;

  // everything a piece could run into: solid boxes (not the floor) and the market canopies
  // (and the space kept for callout signs)
  const solids = [...boxes.filter((b) => (b.collide && b.cy > 0) || b.mat === Mat.Awning), ...reserved];
  const houseBox = new Map<Building, Box>();
  for (const h of geom.buildings) {
    const box = boxes.find((b) => b.mat === Mat.Wall && Math.abs(b.cx - (h.x0 + h.x1) / 2) < 0.01 && Math.abs(b.cz - (h.z0 + h.z1) / 2) < 0.01 && Math.abs(b.sy - h.h) < 0.01);
    if (box) houseBox.set(h, box);
  }

  /** a world-space AABB of a local region of a frame */
  const aabb = (f: Frame, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) => {
    const a = f.p(s0, y0, d0), c = f.p(s1, y1, d1);
    return { x0: Math.min(a[0], c[0]), x1: Math.max(a[0], c[0]), y0, y1, z0: Math.min(a[2], c[2]), z1: Math.max(a[2], c[2]) };
  };
  /** is that region of the street clear of everything but the house itself */
  const clear = (sd: Side, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number): boolean => {
    const r = aabb(sd.f, s0, s1, y0, y1, d0, d1);
    for (const b of solids) {
      if (b === sd.box) continue;
      if (r.x1 > b.cx - b.sx / 2 && r.x0 < b.cx + b.sx / 2 && r.y1 > b.cy - b.sy / 2 && r.y0 < b.cy + b.sy / 2 && r.z1 > b.cz - b.sz / 2 && r.z0 < b.cz + b.sz / 2) return false;
    }
    return true;
  };
  /** the street outside this point of the face, at ground level */
  const street = (sd: Side, s: number): boolean => {
    const p = sd.f.p(s, 0, 0.3);
    if (p[0] < BOUNDS.x0 || p[0] > BOUNDS.x1 || p[2] < BOUNDS.z0 || p[2] > BOUNDS.z1) return false;
    // a wall pierced by a window (a sill and a lintel with a gap between) takes no dressing
    const q = sd.f.p(s, 0, -0.3);
    if (geom.layout.window.some((w) => q[0] > w[0] - 0.05 && q[0] < w[2] + 0.05 && q[2] > w[1] - 0.05 && q[2] < w[3] + 0.05)) return false;
    return geom.heightAt(p[0], p[2]) === 0;
  };
  const anchor = (kind: string, sd: Side, s: number, y: number) => {
    const p = sd.f.p(s, y, 0);
    anchors.push({ kind, x: p[0], y, z: p[2], nx: sd.f.n[0], nz: sd.f.n[2] });
  };

  /** dress the street runs of one wall face: top is the wall's height, house is false for the outer walls */
  const dress = (sd: Side, top: number, house: boolean): void => {
    // runs of this face that look onto a street
    const runs: [number, number][] = [];
    let r0: number | null = null;
    for (let s = -sd.len / 2 + 0.25; s < sd.len / 2; s += 0.5) {
      const open = street(sd, s);
      if (open && r0 === null) r0 = s - 0.25;
      if (!open && r0 !== null) { runs.push([r0, s - 0.25]); r0 = null; }
    }
    if (r0 !== null) runs.push([r0, sd.len / 2]);

    for (const [a, b] of runs) {
      const len = b - a;
      if (len < 1.2) continue;
      const f = sd.f;
      // ground skirting and the band under the roof, along the whole run
      // the plinth the wall stands on, just proud of it, with a lip along the top
      if (!modern) f.box(g, a, b, 0, 0.56, 0, 0.05, fest ? Mat.Plank : Mat.Stone, { skip: 1 | 4 | 16 | 32, aoLow: 0.55 });
      else f.box(g, a, b, 0, 0.12, 0, 0.03, Mat.Metal, { skip: 1 | 4 | 16 | 32, aoLow: 0.55 });
      // the band under the roof, with a light strip tucked under it: the town's tech twist
      if (monk) {
        // the monastery's frieze: a deep maroon timber band under the roof, gilded lines
        // above and below it and gilded medallions along it
        f.box(g, a, b, top - 1.0, top - 0.3, 0, 0.1, Mat.Plank, { skip: 1 | 16 | 32 });
        f.box(g, a, b, top - 1.06, top - 1.0, 0, 0.12, Mat.Frame, { skip: 1 | 16 | 32 });
        f.box(g, a, b, top - 0.3, top - 0.24, 0, 0.12, Mat.Frame, { skip: 1 | 16 | 32 });
        for (let s = a + 1.4; s < b - 1.0; s += 2.8) f.box(g, s - 0.17, s + 0.17, top - 0.82, top - 0.48, 0.1, 0.13, Mat.Frame, { skip: 1 });
      } else if (flat) {
        f.box(g, a, b, top - 0.75, top - 0.6, 0, 0.06, Mat.Accent, { skip: 1 | 16 | 32 });
        f.box(g, a + 0.1, b - 0.1, top - 0.8, top - 0.76, 0, 0.035, Mat.Lamp, { skip: 1 | 16 | 32 });
      } else if (fest) {
        f.box(g, a, b, top - 0.5, top - 0.08, 0, 0.12, Mat.Plank, { skip: 1 | 16 | 32 });
        f.box(g, a + 0.1, b - 0.1, top - 0.55, top - 0.51, 0, 0.05, Mat.Lamp, { skip: 1 | 16 | 32 });
      } else {
        f.box(g, a, b, top - 0.32, top - 0.08, 0, 0.12, Mat.Stone, { skip: 1 | 16 | 32 });
        f.box(g, a + 0.1, b - 0.1, top - 0.37, top - 0.33, 0, 0.05, Mat.Lamp, { skip: 1 | 16 | 32 });
      }
      // a string course between the ground floor and the floor above
      if (fest && top > 5.5) {
        // a timber beam, and a little tiled pent roof over the street on it
        f.box(g, a, b, STOREY0 - 0.12, STOREY0 + 0.08, 0, 0.08, Mat.Plank, { skip: 1 | 16 | 32 });
        if (clear(sd, a + 0.1, b - 0.1, STOREY0, STOREY0 + 0.7, 0.02, 0.85)) {
          const y0 = STOREY0 + 0.62, y1 = STOREY0 + 0.18, o = 0.8;
          g.quad(f.p(a, y0, 0.02), f.p(b, y0, 0.02), f.p(b, y1, o), f.p(a, y1, o), f.dir(0, o, 0.45), Mat.RoofTile, [[a * 0.5, 0], [b * 0.5, 0], [b * 0.5, o], [a * 0.5, o]]);
          g.quad(f.p(a, y0 - 0.06, 0.02), f.p(b, y0 - 0.06, 0.02), f.p(b, y1 - 0.06, o), f.p(a, y1 - 0.06, o), f.dir(0, -1, 0), Mat.Plank, [[a * 0.5, 0], [b * 0.5, 0], [b * 0.5, o], [a * 0.5, o]], 0.6);
          f.box(g, a, b, y1 - 0.14, y1, o - 0.04, o + 0.02, Mat.Plank, { skip: 0 });
        }
      } else if (!flat && top > 5.5) f.box(g, a, b, STOREY0 - 0.06, STOREY0 + 0.06, 0, 0.05, Mat.Stone, { skip: 1 | 16 | 32 });
      anchor('skirting', sd, (a + b) / 2, 0.2);

      // corner stones where the run turns a street corner
      if (fest) {
        // timber posts at the corners instead of stones
        if (a <= -sd.len / 2 + 0.01) f.box(g, a, a + 0.2, 0, top - 0.08, 0, 0.07, Mat.Plank, { skip: 1 | 4 | 16 });
        if (b >= sd.len / 2 - 0.01) f.box(g, b - 0.2, b, 0, top - 0.08, 0, 0.07, Mat.Plank, { skip: 1 | 4 | 32 });
      } else if (!flat && house) {
        if (a <= -sd.len / 2 + 0.01) quoins(g, f, a, top, 1);
        if (b >= sd.len / 2 - 0.01) quoins(g, f, b, top, -1);
      }

      // bays: the same columns on every floor, so the front reads as designed
      const nb = Math.floor((len - 0.6) / BAY);
      const centres: number[] = [];
      if (nb >= 1) for (let i = 0; i < nb; i++) centres.push(a + (len * (i + 0.5)) / nb);
      else if (len >= 2.2) centres.push((a + b) / 2);
      const wide = nb >= 1;
      const floors: number[] = [];
      for (let y = STOREY0 + (flat ? 0.85 : 0.75); y + 1.5 + 0.7 <= top - (flat ? 0.75 : 0.35); y += STOREY) floors.push(y);

      let doors = 0;
      centres.forEach((s, i) => {
        // ground floor: a door every few bays (at least one on a long run), else a window
        const want = (i + Math.floor(R() * 3)) % 3 === 1 || (i === centres.length - 1 && doors === 0 && len >= 6);
        if (want && clear(sd, s - 1.0, s + 1.0, 0.05, 3.0, 0.02, 0.9)) {
          if (modern) glassDoor(g, f, s);
          else if (flat && !monk) archDoor(g, f, s, R() < 0.5);
          else if (fest) festDoor(g, f, s, R() < 0.6 && clear(sd, s + 0.7, s + 1.2, 2.3, 3.0, 0.02, 0.6));
          else doorAt(g, f, s);
          anchor('door', sd, s, 1.2);
          doors++;
          // a lit shop sign over some doors (Piazza), beside them as a hanging banner (Bazaar)
          if (!fest && (!flat || modern) && R() < (modern ? 0.8 : 0.5) && clear(sd, s - 0.8, s + 0.8, 2.7, 3.1, 0.02, 0.2)) {
            f.box(g, s - 0.7, s + 0.7, 2.72, 3.06, 0, 0.07, Mat.Sign, { skip: 1, fit: true });
            anchor('sign', sd, s, 2.9);
          }
          if (flat && !modern && R() < 0.55 && clear(sd, s - 1.2, s + 1.2, 2.9, 3.6, 0.02, 1.0)) { shopAwning(g, f, s - 1.0, s + 1.0, 3.25); anchor('awning', sd, s, 3.25); }
        } else if (wide && clear(sd, s - 1.3, s + 1.3, 0.9, 2.7, 0.02, 0.5)) {
          if (modern) storefront(g, f, s, Math.min(2.6, len / Math.max(1, centres.length) - 0.5));
          else if (monk) monkWindow(g, f, s, 1.25, 0.8, 1.2);
          else if (fest) koshiWindow(g, f, s, 0.75, 1.6, 1.7);
          else if (flat) screenWindow(g, f, s, 1.25, 0.8, 1.2, false);
          else windowAt(g, f, s, 1.05, 1.0, 1.4, false, false, planters, true);
          anchor('window', sd, s, 1.6);
        }
        // upper floors
        floors.forEach((y0, k) => {
          const w = flat ? 0.85 : wide ? 1.1 : 0.8, hgt = flat ? 1.25 : 1.5;
          if (!clear(sd, s - 1.3, s + 1.3, y0 - 0.3, y0 + hgt + 0.6, 0.02, 1.0)) return;
          if (modern) {
            ribbon(g, f, s, y0, Math.min(2.9, len / Math.max(1, centres.length) - 0.3), 1.45);
          } else if (monk) {
            monkWindow(g, f, s, y0, w, hgt);
          } else if (fest) {
            festWindow(g, f, s, y0 + 0.15, w + 0.2, hgt - 0.3);
          } else if (flat) {
            screenWindow(g, f, s, y0, w, hgt, R() < 0.45);
            if (k === 0 && R() < 0.12) { rug(g, f, s, y0 - 0.15, R); anchor('rug', sd, s, y0 - 0.8); }
          } else {
            windowAt(g, f, s, y0, w, hgt, wide, wide && k === 0 && R() < 0.22, planters, false, R() < 0.55);
          }
          anchor('window', sd, s, y0 + hgt / 2);
        });
      });

      // between bays: an AC unit or a conduit up the wall (Piazza), a lit banner (Bazaar)
      for (let i = 1; i < centres.length; i++) {
        if ((i + Math.round(a)) % 3 === 0) continue;
        const s = (centres[i - 1] + centres[i]) / 2, r = R();
        if (fest) {
          // a timber post between bays, the frame of the house
          f.box(g, s - 0.09, s + 0.09, 0, top - 0.5, 0, 0.06, Mat.Plank, { skip: 1 | 4 });
          continue;
        }
        if (flat && r < 0.35 && top > 6 && clear(sd, s - 0.35, s + 0.35, 3.6, 5.8, 0.02, 0.3)) {
          f.box(g, s - 0.3, s + 0.3, 3.7, 5.7, 0, 0.05, Mat.Sign, { skip: 1, fit: true });
          f.box(g, s - 0.36, s + 0.36, 5.7, 5.78, 0, 0.12, Mat.Metal, { skip: 1 });
          anchor('banner', sd, s, 4.7);
        } else if ((!flat || modern) && r < (modern ? 0.6 : 0.3) && clear(sd, s - 0.5, s + 0.5, STOREY0 + 0.3, STOREY0 + 0.9, 0.02, 0.45)) {
          const y0 = STOREY0 + 0.35;
          f.box(g, s - 0.42, s + 0.42, y0, y0 + 0.55, 0, 0.38, Mat.Metal, { skip: 1 });
          f.box(g, s - 0.34, s + 0.34, y0 + 0.06, y0 + 0.49, 0.38, 0.39, Mat.Vent, { skip: 1 | 4 | 8 | 16 | 32, fit: true });
          f.box(g, s - 0.35, s + 0.35, y0 - 0.06, y0, 0, 0.3, Mat.Metal, { skip: 1 });
          anchor('ac', sd, s, y0 + 0.27);
        } else if (!flat && r < 0.45 && clear(sd, s - 0.06, s + 0.06, 2.6, top - 0.4, 0.02, 0.1)) {
          f.box(g, s - 0.035, s + 0.035, 2.6, top - 0.38, 0.02, 0.09, Mat.Metal, { skip: 1 });
          anchor('conduit', sd, s, 3.5);
        }
      }

      // lanterns between bays, about every 10 m of street
      for (let i = 1; i < centres.length; i++) {
        if ((i + Math.round(a)) % 3 !== 0) continue;
        const s = (centres[i - 1] + centres[i]) / 2;
        if (!clear(sd, s - 0.3, s + 0.3, 2.6, 3.7, 0.02, 0.6)) continue;
        lantern(g, f, s, 3.0, flat);
        anchor('lamp', sd, s, 3.2);
      }

      // greenery: vines down from the roof and grass along the foot of the wall
      const vineTint = flat ? FTint.Bloom : FTint.Vine;
      for (let s = a + 0.8; s < b - 0.8; s += 2.5 + R() * 4) {
        if (modern || R() > (monk ? 0.08 : fest ? 0.12 : flat ? 0.22 : 0.5)) continue;
        const w = 0.8 + R() * 0.8, hang = 1.8 + R() * Math.min(3.2, top - 2.6);
        if (!clear(sd, s - w / 2, s + w / 2, top - hang, top - 0.1, 0.02, 0.2)) continue;
        vine(fg, f, s, w, top - 0.12, hang, vineTint);
        anchor('vine', sd, s, top - hang / 2);
      }
      for (let s = a + 0.4; s < b - 0.4; s += 0.6 + R() * 1.4) {
        if (R() > (modern ? 0.08 : flat ? 0.25 : 0.45)) continue;
        if (!clear(sd, s - 0.3, s + 0.3, 0.05, 0.6, 0.02, 0.3)) continue;
        tuft(fg, f, s, R);
      }
    }
  };

  for (const h of geom.buildings) {
    const box = houseBox.get(h);
    if (!box) continue;
    const tone = h.tone;
    const wallMat = toned(Mat.Wall, tone);
    const top = h.h;
    const ss = sides(h, box);

    // ------------------------------------------------ roof
    if (flat) flatRoof(g, h, wallMat, R, modern, monk);
    else {
      const alongX = h.x1 - h.x0 >= h.z1 - h.z0;
      const len = alongX ? h.x1 - h.x0 : h.z1 - h.z0, half = (alongX ? h.z1 - h.z0 : h.x1 - h.x0) / 2;
      pitchedRoof(g, new Frame([(h.x0 + h.x1) / 2, 0, (h.z0 + h.z1) / 2], alongX ? [1, 0, 0] : [0, 0, 1], alongX ? [0, 0, 1] : [1, 0, 0]), len, top, half, wallMat);
    }

    for (const sd of ss) dress(sd, top, true);
  }

  // the outer walls and the spawn's back wall: big plain faces that look onto the play area get the same treatment
  for (const box of boxes) {
    if (box.mat !== Mat.Wall || !box.collide || box.sy < 5 || [...houseBox.values()].includes(box)) continue;
    if (Math.max(box.sx, box.sz) < 12) continue;
    const pseudo: Building = { x0: box.cx - box.sx / 2, x1: box.cx + box.sx / 2, z0: box.cz - box.sz / 2, z1: box.cz + box.sz / 2, h: box.cy + box.sy / 2, tone: 0 };
    for (const sd of sides(pseudo, box)) dress(sd, pseudo.h, false);
  }

  fillPlanters(fg, planters, R, flat ? 0.15 : 0.4);
  return { geo: g, foliage: fg, planters, anchors };
}

// ---------------------------------------------------------------- pieces

/** pitched tile roof over a whole house: two tiled slopes, ridge, fascia, eave soffits and gable ends */
function pitchedRoof(g: Geo, f: Frame, len: number, top: number, half: number, wallMat: number): void {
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
  // solar panels on one slope of some roofs, the town's tech twist
  if (len > 4 && ((Math.round(f.o[0] * 7 + f.o[2] * 13) % 5 + 5) % 5) < 3) {
    const sg = (Math.round(f.o[0] + f.o[2]) % 2 === 0) ? 1 : -1;
    const n = f.dir(0, w, sg * (rise - 0.02));
    const pw = Math.min(len - 1.4, 5.2), ps = -pw / 2;
    for (let k = 0; k < Math.floor(pw / 1.3); k++) {
      const s0p = ps + k * 1.3 + 0.05, s1p = s0p + 1.2;
      const t0 = 0.22, t1 = 0.78;
      // a point on the slope, a few centimetres proud of the tiles
      const P = (sp: number, t: number): V3 => f.p(sp, eaveY + (ridgeY - eaveY) * t + 0.07, sg * w * (1 - t));
      g.quad(P(s0p, t0), P(s1p, t0), P(s1p, t1), P(s0p, t1),
        n, Mat.Solar, [[0, 0], [1, 0], [1, 1], [0, 1]], 1);
    }
  }
  // gable ends in the house's own paint, flush with its end walls
  for (const [s, sg] of [[-len / 2, -1], [len / 2, 1]] as const) {
    g.tri(f.p(s, top, -half), f.p(s, top, half), f.p(s, ridgeY - 0.05, 0), f.dir(sg, 0, 0), wallMat,
      [[-half * 0.5, top * 0.5], [half * 0.5, top * 0.5], [0, (ridgeY - 0.05) * 0.5]], 0.95);
  }
}

/** flat roof: a parapet round the edge, merlons on some, and now and then a small room or a water tank on top */
function flatRoof(g: Geo, h: Building, wallMat: number, R: () => number, modern = false, monk = false): void {
  const top = h.h, t = 0.28, ph = 0.5;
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
  if (modern) { roofPlant(g, h, f, R); return; }
  if (monk) { monkRoof(g, h, f, wallMat, R); return; }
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
  } else if (rr < 0.62 && hx > 1.5 && hz > 1.5) {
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
  } else if (rr < 0.75 && hx > 1.5 && hz > 1.5) {
    // a water tank on legs
    const ox = (R() - 0.5) * (hx - 1.2), oz = (R() - 0.5) * (hz - 1.2);
    for (const [lx, lz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) f.box(g, ox + lx - 0.05, ox + lx + 0.05, top, top + 0.8, oz + lz - 0.05, oz + lz + 0.05, Mat.Metal, { skip: 4 | 8 });
    f.box(g, ox - 0.6, ox + 0.6, top + 0.8, top + 1.9, oz - 0.6, oz + 0.6, Mat.Metal, {});
  }
}

/** corner stones up the edge of a house, alternating long and short, on this face (dir: +1 if the corner is at the run's start) */
function quoins(g: Geo, f: Frame, s: number, top: number, dir: number): void {
  let k = 0;
  for (let y = 0.5; y + 0.42 < top - 0.4; y += 0.5, k++) {
    const w = k % 2 ? 0.32 : 0.55;
    const a = dir > 0 ? s : s - w, b = dir > 0 ? s + w : s;
    f.box(g, a, b, y, y + 0.42, 0, 0.04, Mat.Stone, { skip: 1 | 4 | (dir > 0 ? 16 : 32) });
  }
}

/** a window: glass set back in a painted frame, stone sill and head, open shutters, and sometimes an awning or a planter */
function windowAt(g: Geo, f: Frame, s: number, y0: number, w: number, h: number, shutters: boolean, awning: boolean, planters: Planter[], low: boolean, planter = false): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, ft = 0.1, out = low ? 0.08 : 0.17;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window,
    [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
  f.box(g, s0 - ft, s1 + ft, y1, y1 + ft, 0, 0.07, Mat.Frame, { skip: 1 });
  f.box(g, s0 - ft, s0, y0, y1, 0, 0.07, Mat.Frame, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + ft, y0, y1, 0, 0.07, Mat.Frame, { skip: 1 | 4 | 8 });
  // a mullion splitting the pane
  f.box(g, s - 0.03, s + 0.03, y0, y1, 0, 0.05, Mat.Frame, { skip: 1 | 4 | 8 });
  f.box(g, s0 - 0.2, s1 + 0.2, y0 - 0.1, y0, 0, out, Mat.Stone, { skip: 1, aoLow: 0.7 });
  f.box(g, s0 - 0.24, s1 + 0.24, y1 + ft, y1 + ft + 0.18, 0, 0.09, Mat.Stone, { skip: 1 });
  if (shutters) {
    const sw = w * 0.5 + 0.04;
    f.box(g, s0 - ft - sw - 0.02, s0 - ft - 0.02, y0 + 0.02, y1 - 0.02, 0, 0.04, Mat.Shutter, { skip: 1, fit: true });
    f.box(g, s1 + ft + 0.02, s1 + ft + sw + 0.02, y0 + 0.02, y1 - 0.02, 0, 0.04, Mat.Shutter, { skip: 1, fit: true });
  }
  if (awning) {
    const a0 = y1 + 0.42, a1 = a0 - 0.5, o = 0.85, e0 = s0 - 0.3, e1 = s1 + 0.3;
    const n = f.dir(0, o, 0.5);
    g.quad(f.p(e0, a0, 0.02), f.p(e1, a0, 0.02), f.p(e1, a1, o), f.p(e0, a1, o), n, Mat.Awning, [[0, 1], [3, 1], [3, 0], [0, 0]], 1);
    g.quad(f.p(e0, a0, 0.02), f.p(e1, a0, 0.02), f.p(e1, a1, o), f.p(e0, a1, o), [-n[0], -n[1], -n[2]], Mat.Awning, [[0, 1], [3, 1], [3, 0], [0, 0]], 0.55);
    g.quad(f.p(e0, a1, o), f.p(e1, a1, o), f.p(e1, a1 - 0.2, o), f.p(e0, a1 - 0.2, o), f.dir(0, 0, 1), Mat.Awning, [[0, 0.25], [3, 0.25], [3, 0], [0, 0]], 0.9);
    for (const [e, sg] of [[e0, -1], [e1, 1]] as const) g.tri(f.p(e, a0, 0.02), f.p(e, a1, o), f.p(e, a1, 0.02), f.dir(sg, 0, 0), Mat.Awning, [[0, 1], [0.3, 0], [0, 0]], 0.8);
  } else if (planter && !low) {
    f.box(g, s0 - 0.05, s1 + 0.05, y0 - 0.42, y0 - 0.12, 0, 0.3, Mat.Plank, { skip: 1, aoLow: 0.6 });
    planters.push({ f, s0, s1, y: y0 - 0.12 });
  }
}

/** a plank door with a stone surround, flush on a wall face */
function doorAt(g: Geo, f: Frame, s: number): void {
  const w = 1.3, h = 2.35, s0 = s - w / 2, s1 = s + w / 2;
  g.quad(f.p(s0, 0, 0.015), f.p(s1, 0, 0.015), f.p(s1, h, 0.015), f.p(s0, h, 0.015), f.dir(0, 0, 1), Mat.Door,
    [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, h * 0.5], [s0 * 0.5, h * 0.5]], [0.7, 0.7, 0.85, 0.85]);
  f.box(g, s - 0.02, s + 0.02, 0.05, h - 0.05, 0.015, 0.04, Mat.Metal, { skip: 1 | 4 | 8 });
  f.box(g, s0 - 0.22, s0, 0, h, 0, 0.06, Mat.Stone, { skip: 1 | 4 });
  f.box(g, s1, s1 + 0.22, 0, h, 0, 0.06, Mat.Stone, { skip: 1 | 4 });
  f.box(g, s0 - 0.3, s1 + 0.3, h, h + 0.3, 0, 0.08, Mat.Stone, { skip: 1 });
  f.box(g, s0 - 0.1, s1 + 0.1, 0, 0.03, 0, 0.06, Mat.Stone, { skip: 1 | 4 });
}

/** a round-headed door with a stone ring round the arch */
function archDoor(g: Geo, f: Frame, s: number, wide: boolean): void {
  const w = wide ? 1.6 : 1.2, rr = w / 2, spring = 2.1, s0 = s - rr, s1 = s + rr, n = 8;
  const leaf = f.dir(0, 0, 1);
  g.quad(f.p(s0, 0, 0.015), f.p(s1, 0, 0.015), f.p(s1, spring, 0.015), f.p(s0, spring, 0.015), leaf, Mat.Door,
    [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, spring * 0.5], [s0 * 0.5, spring * 0.5]], [0.65, 0.65, 0.8, 0.8]);
  const ring = 0.2;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
    const c0 = Math.cos(a0), c1 = Math.cos(a1), q0 = Math.sin(a0), q1 = Math.sin(a1);
    g.tri(f.p(s, spring, 0.015), f.p(s + c0 * rr, spring + q0 * rr, 0.015), f.p(s + c1 * rr, spring + q1 * rr, 0.015), leaf, Mat.Door,
      [[s * 0.5, spring * 0.5], [(s + c0 * rr) * 0.5, (spring + q0 * rr) * 0.5], [(s + c1 * rr) * 0.5, (spring + q1 * rr) * 0.5]], 0.8);
    // stone voussoirs, proud of the wall
    const P = (c: number, q: number, r: number, d: number) => f.p(s + c * r, spring + q * r, d);
    g.quad(P(c0, q0, rr, 0.07), P(c1, q1, rr, 0.07), P(c1, q1, rr + ring, 0.07), P(c0, q0, rr + ring, 0.07), leaf, Mat.Stone,
      [[0, 0], [0.2, 0], [0.2, 0.1], [0, 0.1]], 1);
    const am = (a0 + a1) / 2;
    g.quad(P(c0, q0, rr, 0), P(c1, q1, rr, 0), P(c1, q1, rr, 0.07), P(c0, q0, rr, 0.07), f.dir(-Math.cos(am), -Math.sin(am), 0), Mat.Stone,
      [[0, 0], [0.2, 0], [0.2, 0.04], [0, 0.04]], 0.7);
  }
  f.box(g, s0 - ring, s0, 0, spring, 0, 0.07, Mat.Stone, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + ring, 0, spring, 0, 0.07, Mat.Stone, { skip: 1 | 4 | 8 });
  // brass studs in rows on the door
  for (let y = 0.5; y < spring; y += 0.55) for (let k = -1; k <= 1; k += 2) f.box(g, s + k * rr * 0.5 - 0.03, s + k * rr * 0.5 + 0.03, y, y + 0.06, 0.015, 0.035, Mat.Lamp, { skip: 1 });
}

/** a desert window: dark wood frame, stone sill, and sometimes a carved wooden screen that juts out (only above head height) */
function screenWindow(g: Geo, f: Frame, s: number, y0: number, w: number, h: number, screen: boolean): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, ft = 0.12;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.75);
  f.box(g, s0 - ft, s1 + ft, y1, y1 + ft, 0, 0.06, Mat.Frame, { skip: 1 });
  f.box(g, s0 - ft, s0, y0, y1, 0, 0.06, Mat.Frame, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + ft, y0, y1, 0, 0.06, Mat.Frame, { skip: 1 | 4 | 8 });
  f.box(g, s0 - 0.15, s1 + 0.15, y0 - 0.08, y0, 0, y0 > 2.5 ? 0.14 : 0.07, Mat.Stone, { skip: 1, aoLow: 0.7 });
  if (screen && y0 > 2.5) {
    const d = 0.42, e0 = s0 - 0.2, e1 = s1 + 0.2, b0 = y0 - 0.25, b1 = y1 + 0.2;
    // box on corbels: a dark opening behind a wooden lattice, plank sides, a little roof in the area's colour
    g.quad(f.p(e0, b0, d - 0.06), f.p(e1, b0, d - 0.06), f.p(e1, b1, d - 0.06), f.p(e0, b1, d - 0.06), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.6);
    const nv = 4, nh = 5;
    for (let i = 0; i <= nv; i++) { const c = e0 + ((e1 - e0) * i) / nv; f.box(g, c - 0.035, c + 0.035, b0, b1, d - 0.05, d, Mat.Plank, { skip: 1 | 4 | 8 }); }
    for (let i = 0; i <= nh; i++) { const c = b0 + ((b1 - b0) * i) / nh; f.box(g, e0, e1, c - 0.03, c + 0.03, d - 0.04, d - 0.01, Mat.Plank, { skip: 1 | 16 | 32 }); }
    f.box(g, e0, e0 + 0.06, b0, b1, 0, d - 0.05, Mat.Plank, { skip: 1 });
    f.box(g, e1 - 0.06, e1, b0, b1, 0, d - 0.05, Mat.Plank, { skip: 1 });
    f.box(g, e0, e1, b0 - 0.08, b0, 0, d, Mat.Plank, { skip: 1 });
    f.box(g, e0 - 0.06, e1 + 0.06, b1, b1 + 0.1, 0, d + 0.08, Mat.Shutter, { skip: 1 });
    for (const c of [e0 + 0.15, e1 - 0.15]) f.box(g, c - 0.06, c + 0.06, b0 - 0.4, b0 - 0.08, 0, 0.22, Mat.Plank, { skip: 1 });
  }
}

/** striped awning over a shop door (its low edge at 2.7 m, above everyone's head) */
function shopAwning(g: Geo, f: Frame, s0: number, s1: number, y: number): void {
  const a1 = y - 0.55, o = 0.75;
  const n = f.dir(0, o, 0.55);
  g.quad(f.p(s0, y, 0.02), f.p(s1, y, 0.02), f.p(s1, a1, o), f.p(s0, a1, o), n, Mat.Awning, [[0, 1], [2, 1], [2, 0], [0, 0]], 1);
  g.quad(f.p(s0, y, 0.02), f.p(s1, y, 0.02), f.p(s1, a1, o), f.p(s0, a1, o), [-n[0], -n[1], -n[2]], Mat.Awning, [[0, 1], [2, 1], [2, 0], [0, 0]], 0.5);
  g.quad(f.p(s0, a1, o), f.p(s1, a1, o), f.p(s1, a1 - 0.18, o), f.p(s0, a1 - 0.18, o), f.dir(0, 0, 1), Mat.Awning, [[0, 0.25], [2, 0.25], [2, 0], [0, 0]], 0.9);
  for (const [e, sg] of [[s0, -1], [s1, 1]] as const) g.tri(f.p(e, y, 0.02), f.p(e, a1, o), f.p(e, a1, 0.02), f.dir(sg, 0, 0), Mat.Awning, [[0, 1], [0.3, 0], [0, 0]], 0.8);
  // iron rod holding it out
  f.box(g, s0 - 0.02, s1 + 0.02, a1 - 0.03, a1 + 0.01, o - 0.03, o + 0.01, Mat.Metal, {});
}

/** a rug hung over a sill to air, flat on the wall */
function rug(g: Geo, f: Frame, s: number, y: number, R: () => number): void {
  const w = 0.9 + R() * 0.4, h = 1.3 + R() * 0.4;
  g.quad(f.p(s - w / 2, y - h, 0.03), f.p(s + w / 2, y - h, 0.03), f.p(s + w / 2, y, 0.05), f.p(s - w / 2, y, 0.05), f.dir(0, 0.05, 1), Mat.Awning,
    [[0, 0], [w * 1.5, 0], [w * 1.5, h], [0, h]], [0.8, 0.8, 1, 1]);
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

/** a vine hanging flat down the wall from the roof */
function vine(fg: FoliageGeo, f: Frame, s: number, w: number, y1: number, hang: number, tint: number): void {
  const y0 = y1 - hang, nn = f.dir(0, 0.25, 1), sw = 0.25;
  fg.card(f.p(s - w / 2, y0, 0.04), f.p(s + w / 2, y0, 0.04), f.p(s + w / 2, y1, 0.06), f.p(s - w / 2, y1, 0.06),
    [nn, nn, nn, nn], L.Vine, tint, [0.8, 0.8, 1, 1], [sw, sw, 0, 0], [[0, 1 - hang / 2.5], [w / 1.2, 1 - hang / 2.5], [w / 1.2, 1], [0, 1]]);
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

// ---------------------------------------------------------------- the modern set

/** a glass door in a steel frame with a lit transom */
function glassDoor(g: Geo, f: Frame, s: number): void {
  const w = 1.5, h = 2.4, s0 = s - w / 2, s1 = s + w / 2;
  g.quad(f.p(s0, 0, 0.015), f.p(s1, 0, 0.015), f.p(s1, h, 0.015), f.p(s0, h, 0.015), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
  f.box(g, s0 - 0.08, s0, 0, h + 0.08, 0, 0.06, Mat.Metal, { skip: 1 | 4 });
  f.box(g, s1, s1 + 0.08, 0, h + 0.08, 0, 0.06, Mat.Metal, { skip: 1 | 4 });
  f.box(g, s0 - 0.08, s1 + 0.08, h, h + 0.1, 0, 0.06, Mat.Metal, { skip: 1 });
  f.box(g, s - 0.025, s + 0.025, 0, h, 0.015, 0.04, Mat.Metal, { skip: 1 | 4 | 8 });
  for (const x of [s - 0.12, s + 0.07]) f.box(g, x, x + 0.05, 0.95, 1.25, 0.015, 0.06, Mat.Frame, { skip: 1 });
  f.box(g, s0, s1, h + 0.12, h + 0.2, 0, 0.04, Mat.Lamp, { skip: 1 });
}

/** a shop window: one big pane in a thin steel frame, a mullion, a kick plate */
function storefront(g: Geo, f: Frame, s: number, w: number): void {
  if (w < 1.2) return;
  const s0 = s - w / 2, s1 = s + w / 2, y0 = 0.45, y1 = 2.55;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.85);
  f.box(g, s0 - 0.06, s1 + 0.06, y1, y1 + 0.07, 0, 0.05, Mat.Metal, { skip: 1 });
  f.box(g, s0 - 0.06, s1 + 0.06, y0 - 0.08, y0, 0, 0.05, Mat.Metal, { skip: 1 });
  f.box(g, s0 - 0.06, s0, y0, y1, 0, 0.05, Mat.Metal, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + 0.06, y0, y1, 0, 0.05, Mat.Metal, { skip: 1 | 4 | 8 });
  f.box(g, s - 0.02, s + 0.02, y0, y1, 0, 0.035, Mat.Metal, { skip: 1 | 4 | 8 });
}

/** an upper-floor band of glass, wide and low, split by thin mullions */
function ribbon(g: Geo, f: Frame, s: number, y0: number, w: number, h: number): void {
  if (w < 1) return;
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.85);
  f.box(g, s0 - 0.05, s1 + 0.05, y1, y1 + 0.05, 0, 0.05, Mat.Metal, { skip: 1 });
  f.box(g, s0 - 0.05, s1 + 0.05, y0 - 0.1, y0, 0, 0.09, Mat.Frame, { skip: 1 });
  for (let k = 0; k <= 2; k++) { const x = s0 + (w * k) / 2; f.box(g, x - 0.025, x + 0.025, y0, y1, 0, 0.04, Mat.Metal, { skip: 1 | 4 | 8 }); }
}

/** rooftop plant on a modern block: AC units, a vent stack, an aerial and, on big roofs, a lit billboard */
function roofPlant(g: Geo, h: Building, f: Frame, R: () => number): void {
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
  if ((hx > 4 || hz > 4) && R() < 0.5) {
    const along = hx >= hz, L2 = Math.min(along ? hx : hz, 4.5);
    const back = (along ? hz : hx) - 0.5;
    const sg = R() < 0.5 ? -1 : 1;
    for (const k of [-0.7, 0.7]) {
      const a = k * L2;
      if (along) f.box(g, a - 0.08, a + 0.08, top, top + 2.2, sg * back - 0.08, sg * back + 0.08, Mat.Metal, {});
      else f.box(g, sg * back - 0.08, sg * back + 0.08, top, top + 2.2, a - 0.08, a + 0.08, Mat.Metal, {});
    }
    if (along) {
      f.box(g, -L2, L2, top + 2.2, top + 4.4, sg * back - 0.12, sg * back + 0.12, Mat.Metal, {});
      f.box(g, -L2 + 0.15, L2 - 0.15, top + 2.35, top + 4.25, sg > 0 ? sg * back + 0.12 : sg * back - 0.14, sg > 0 ? sg * back + 0.14 : sg * back - 0.12, Mat.Sign, { fit: true });
    } else {
      f.box(g, sg * back - 0.12, sg * back + 0.12, top + 2.2, top + 4.4, -L2, L2, Mat.Metal, {});
      f.box(g, sg > 0 ? sg * back + 0.12 : sg * back - 0.14, sg > 0 ? sg * back + 0.14 : sg * back - 0.12, top + 2.35, top + 4.25, -L2 + 0.15, L2 - 0.15, Mat.Sign, { fit: true });
    }
  }
}

/** a town-house door: dark boards, a timber frame, a split cloth curtain hung across its head and sometimes a paper lantern beside it */
function festDoor(g: Geo, f: Frame, s: number, lamp: boolean): void {
  const w = 1.4, h = 2.35, s0 = s - w / 2, s1 = s + w / 2;
  g.quad(f.p(s0, 0, 0.015), f.p(s1, 0, 0.015), f.p(s1, h, 0.015), f.p(s0, h, 0.015), f.dir(0, 0, 1), Mat.Door,
    [[s0 * 0.5, 0], [s1 * 0.5, 0], [s1 * 0.5, h * 0.5], [s0 * 0.5, h * 0.5]], [0.7, 0.7, 0.85, 0.85]);
  f.box(g, s0 - 0.16, s0, 0, h + 0.2, 0, 0.07, Mat.Plank, { skip: 1 | 4 });
  f.box(g, s1, s1 + 0.16, 0, h + 0.2, 0, 0.07, Mat.Plank, { skip: 1 | 4 });
  f.box(g, s0 - 0.24, s1 + 0.24, h, h + 0.2, 0, 0.09, Mat.Plank, { skip: 1 });
  // the curtain: two panels with a slit between, in the street's colour
  f.box(g, s0 + 0.02, s - 0.03, h - 0.62, h - 0.02, 0.07, 0.085, Mat.Shutter, { skip: 1, fit: true });
  f.box(g, s + 0.03, s1 - 0.02, h - 0.62, h - 0.02, 0.07, 0.085, Mat.Shutter, { skip: 1, fit: true });
  f.box(g, s0 - 0.05, s1 + 0.05, h - 0.06, h - 0.01, 0.085, 0.1, Mat.Plank, { skip: 1 });
  if (lamp) {
    // a red paper lantern on a bracket, above head height
    const ls = s1 + 0.55;
    f.box(g, ls - 0.03, ls + 0.03, 2.95, 3.0, 0, 0.42, Mat.Metal, { skip: 1 });
    f.box(g, ls - 0.17, ls + 0.17, 2.36, 2.83, 0.24, 0.58, Mat.Lamp, {});
    f.box(g, ls - 0.13, ls + 0.13, 2.83, 2.9, 0.27, 0.55, Mat.Metal, {});
    f.box(g, ls - 0.13, ls + 0.13, 2.32, 2.36, 0.27, 0.55, Mat.Metal, {});
  }
}

/** a ground-floor lattice window: warm light behind close-set timber slats */
function koshiWindow(g: Geo, f: Frame, s: number, y0: number, w: number, h: number): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
  f.box(g, s0 - 0.1, s1 + 0.1, y1, y1 + 0.12, 0, 0.08, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.1, s1 + 0.1, y0 - 0.12, y0, 0, 0.08, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.1, s0, y0, y1, 0, 0.08, Mat.Plank, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + 0.1, y0, y1, 0, 0.08, Mat.Plank, { skip: 1 | 4 | 8 });
  const n = Math.round(w / 0.13);
  for (let k = 1; k < n; k++) { const x = s0 + (w * k) / n; f.box(g, x - 0.025, x + 0.025, y0, y1, 0.02, 0.07, Mat.Plank, { skip: 1 | 4 | 8 }); }
  f.box(g, s0, s1, y0 + h * 0.62, y0 + h * 0.62 + 0.04, 0.02, 0.07, Mat.Plank, { skip: 1 });
}

/** an upper window: a paper screen glowing behind a timber frame, three slats and a sill */
function festWindow(g: Geo, f: Frame, s: number, y0: number, w: number, h: number): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h;
  g.quad(f.p(s0, y0, 0.012), f.p(s1, y0, 0.012), f.p(s1, y1, 0.012), f.p(s0, y1, 0.012), f.dir(0, 0, 1), Mat.Window, [[1, 0], [0, 0], [0, 1], [1, 1]], 0.8);
  f.box(g, s0 - 0.12, s1 + 0.12, y1, y1 + 0.14, 0, 0.1, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.16, s1 + 0.16, y0 - 0.12, y0, 0, 0.14, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.1, s0, y0, y1, 0, 0.08, Mat.Plank, { skip: 1 | 4 | 8 });
  f.box(g, s1, s1 + 0.1, y0, y1, 0, 0.08, Mat.Plank, { skip: 1 | 4 | 8 });
  for (const t of [0.25, 0.5, 0.75]) { const x = s0 + w * t; f.box(g, x - 0.025, x + 0.025, y0, y1, 0.01, 0.05, Mat.Plank, { skip: 1 | 4 | 8 }); }
  f.box(g, s0, s1, y0 + h * 0.5 - 0.02, y0 + h * 0.5 + 0.02, 0.01, 0.05, Mat.Plank, { skip: 1 });
}

/** a monastery window: a black trapezoid surround, a lattice window, a timber lintel with a cloth valance */
function monkWindow(g: Geo, f: Frame, s: number, y0: number, w: number, h: number): void {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h;
  f.box(g, s0 - 0.34, s1 + 0.34, y0 - 0.14, y0 + h * 0.4, 0, 0.008, Mat.Metal, { skip: 1 | 16 | 32, fit: true });
  f.box(g, s0 - 0.26, s1 + 0.26, y0 + h * 0.4, y0 + h * 0.75, 0, 0.008, Mat.Metal, { skip: 1 | 16 | 32, fit: true });
  f.box(g, s0 - 0.2, s1 + 0.2, y0 + h * 0.75, y1 + 0.14, 0, 0.008, Mat.Metal, { skip: 1 | 16 | 32, fit: true });
  screenWindow(g, f, s, y0, w, h, false);
  // the lintel: two steps of maroon timber with a gilded edge
  f.box(g, s0 - 0.3, s1 + 0.3, y1 + 0.14, y1 + 0.26, 0, 0.14, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.38, s1 + 0.38, y1 + 0.26, y1 + 0.36, 0, 0.2, Mat.Plank, { skip: 1 });
  f.box(g, s0 - 0.3, s1 + 0.3, y1 + 0.13, y1 + 0.15, 0.14, 0.15, Mat.Frame, { skip: 1 });
  // up high, a pleated cloth valance hangs from it
  if (y0 > 2.5) f.box(g, s0 - 0.28, s1 + 0.28, y1 + 0.02, y1 + 0.13, 0.16, 0.19, Mat.Awning, { skip: 1 });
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
