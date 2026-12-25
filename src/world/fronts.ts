import { Mat } from '../sim/mapTypes';
import { L } from './tex';
import type { Frame, Geo } from './geo';
import type { Face, WinOpts } from './facade';
import type { SignLook } from './signs';
import { blindArch, chhajja, jharokha } from './jaipur';

/**
 * How each town's houses look from the street. Every town has four or five kinds of house, and a kind
 * decides everything on its front: how far apart the windows stand, what the ground floor is for, the
 * balconies, the cornice, what the wall is made of. Neighbours are always of different kinds.
 */
export type Town = 'hill' | 'harbour' | 'market' | 'transit' | 'monastery' | 'festival' | 'pinkcity' | 'agra';
/** which town a map's look asks for */
export const townOf = (s: { roofs: 'pitched' | 'flat'; modern?: boolean; monastery?: boolean; festival?: boolean; harbour?: boolean; pink?: boolean; agra?: boolean }): Town => (s.agra ? 'agra' : s.pink ? 'pinkcity' : s.modern ? 'transit' : s.monastery ? 'monastery' : s.festival ? 'festival' : s.harbour ? 'harbour' : s.roofs === 'flat' ? 'market' : 'hill');
export type Kind =
  | 'casa' | 'palazzo' | 'bottega' | 'mattoni'
  | 'gallery' | 'store' | 'cottage' | 'customs'
  | 'riad' | 'stalls' | 'screens' | 'caravan'
  | 'office' | 'flats' | 'depot' | 'arcade'
  | 'house' | 'rabsel' | 'cells' | 'gompa'
  | 'machiya' | 'noren' | 'kura' | 'teahouse'
  | 'haveli' | 'dukan' | 'jharokha' | 'pol'
  | 'katra' | 'kothi' | 'sangin' | 'karkhana';

/** the kind of house for each of the eight wall colours */
export const KINDS: Record<Town, readonly Kind[]> = {
  hill: ['casa', 'palazzo', 'mattoni', 'bottega', 'casa', 'bottega', 'casa', 'palazzo'],
  harbour: ['gallery', 'store', 'cottage', 'gallery', 'customs', 'store', 'cottage', 'gallery'],
  market: ['riad', 'stalls', 'screens', 'caravan', 'stalls', 'screens', 'riad', 'caravan'],
  transit: ['office', 'arcade', 'flats', 'depot', 'flats', 'arcade', 'office', 'depot'],
  monastery: ['house', 'rabsel', 'cells', 'gompa', 'house', 'gompa', 'rabsel', 'cells'],
  festival: ['machiya', 'noren', 'teahouse', 'kura', 'noren', 'machiya', 'kura', 'teahouse'],
  // (red stone, limewash and buff, in the order of the map's own palette)
  agra: ['katra', 'kothi', 'sangin', 'karkhana', 'kothi', 'katra', 'kothi', 'sangin'],
  pinkcity: ['haveli', 'dukan', 'jharokha', 'dukan', 'pol', 'jharokha', 'dukan', 'haveli'],
};
/** what a kind's wall is made of where it isn't the map's own plaster or concrete: the layer that's drawn, and how much its colour is lifted */
const MADE_OF: Partial<Record<Kind, readonly [L, number]>> = {
  mattoni: [L.Brick, 1.9], customs: [L.StoneBase, 1.05], caravan: [L.StoneBase, 1.0], office: [L.Panel, 1.0], depot: [L.Brick, 1.7], flats: [L.Plaster, 1.0], arcade: [L.Tile, 0.95], gompa: [L.StoneBase, 1.0],
  katra: [L.StoneBase, 1.0], sangin: [L.StoneBase, 1.0], karkhana: [L.StoneBase, 1.0],
};
/** per wall colour: the texture layer (-1: the map's own) and a lift on its colour */
export function wallLayers(town: Town): { layer: number[]; lift: number[] } {
  return { layer: KINDS[town].map((k) => MADE_OF[k]?.[0] ?? -1), lift: KINDS[town].map((k) => MADE_OF[k]?.[1] ?? 1) };
}

export interface Ctx {
  F: Face; a: number; b: number; top: number;
  /** windows are cut in the block itself, so none reaches above this */
  cut: number;
  /** nothing solid in the way of this piece of street */
  ok(s0: number, s1: number, y0: number, y1: number, d: number): boolean;
  anchor(kind: string, s: number, y: number): void;
  /** the next name for a shop on this map */
  name(): SignLook;
  /** the house ends at a street corner here */
  cornerA: boolean; cornerB: boolean;
}

type Role = 'door' | 'win' | 'shop' | 'stall' | 'roller' | 'niche' | 'none';
interface Ground { roles: readonly Role[]; pitch: number; door(s: number): number; win?: (s: number) => void; winW?: number; shop?: (s0: number, s1: number) => void; shopW?: number }

function centres(a: number, b: number, pitch: number, margin = 0.35): number[] {
  const L2 = b - a - margin * 2, n = Math.max(1, Math.round(L2 / pitch));
  if (L2 < 1.4) return [];
  return Array.from({ length: n }, (_, i) => a + margin + (L2 * (i + 0.5)) / n);
}

/** the ground floor: one role to a bay, in turn; returns the stretches taken, for what's laid round them */
function ground(c: Ctx, o: Ground, start: number): [number, number][] {
  const cs = centres(c.a, c.b, o.pitch), step = cs.length > 1 ? cs[1] - cs[0] : c.b - c.a - 0.7, taken: [number, number][] = [];
  let doors = 0;
  cs.forEach((s, i) => {
    let r = o.roles[(i + start) % o.roles.length];
    if (i === cs.length - 1 && !doors && cs.length > 1 && r === 'win') r = 'door';
    if (r === 'door') {
      if (!c.ok(s - 0.95, s + 0.95, 0.05, 2.9, 0.9)) r = 'win';
      else { const w = o.door(s); taken.push([s - w / 2 - 0.3, s + w / 2 + 0.3]); c.anchor('door', s, 1.2); doors++; return; }
    }
    if ((r === 'shop' || r === 'stall' || r === 'roller') && o.shop) {
      const w = Math.min(o.shopW ?? 3.2, step - 0.55);
      if (w > 1.5 && c.ok(s - w / 2 - 0.2, s + w / 2 + 0.2, 0.05, 3.0, 0.7)) { o.shop(s - w / 2, s + w / 2); taken.push([s - w / 2 - 0.2, s + w / 2 + 0.2]); c.anchor('window', s, 1.4); return; }
      r = 'win';
    }
    if (r === 'win' && o.win) {
      const w = o.winW ?? 1;
      if (step > w + 0.5 && c.ok(s - w / 2 - 0.35, s + w / 2 + 0.35, 0.95, 2.7, 0.4)) { o.win(s); taken.push([s - w / 2 - 0.2, s + w / 2 + 0.2]); c.anchor('window', s, 1.6); }
    }
  });
  return taken;
}

/** the floors above: calls f for every window place that's clear */
function upper(c: Ctx, y0: number, storey: number, h: number, pitch: number, head: number, f: (s: number, y: number, floor: number, i: number, n: number, step: number) => void, room = 0.55): number {
  const cs = centres(c.a, c.b, pitch), step = cs.length > 1 ? cs[1] - cs[0] : c.b - c.a - 0.7;
  let fl = 0;
  for (let y = y0; y + h + head <= c.top && y + h <= c.cut - 0.06; y += storey, fl++) cs.forEach((s, i) => { if (c.ok(s - room, s + room, y - 0.35, y + h + 0.3, 0.9)) { f(s, y, fl, i, cs.length, step); c.anchor('window', s, y + h / 2); } });
  return fl;
}

export function dressFront(kind: Kind, c: Ctx): void {
  const { F, a, b, top } = c, R = F.R, len = b - a, pick = <T,>(...x: T[]): T => x[Math.floor(R() * x.length * 0.9999)], start = Math.floor(R() * 4);
  const two = top > 5.6;
  switch (kind) {
    // ------------------------------------------------------------ the hill town
    case 'casa': {
      F.b(a, b, 0, 0.5, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      const lowWin: WinOpts = { trim: Mat.Frame, trimW: 0.11, shutters: 'open', grille: R() < 0.5 ? 'bars' : 'none', head: R() < 0.5 ? 'key' : 'none' };
      ground(c, { roles: ['win', 'door', 'win'], pitch: 2.9, winW: 1.7, door: (s) => { const h = R() < 0.45; F.door(s, h ? 1.15 : 1.05, 2.12, { kind: h ? 'plank' : 'panel', arch: h ? 0.5 : 0, trimW: 0.16, light: !h, hood: !h && R() < 0.4 }); return 1.2; }, win: (s) => F.win(s, 1.05, 0.85, 1.2, lowWin) }, start);
      if (two) {
        F.b(a, b, 3.02, 3.13, 0, 0.055, Mat.Stone, 1 | 16 | 32);
        const flower = R() * 3 | 0;
        upper(c, 3.95, 2.75, 1.4, 2.9, 0.5, (s, y, fl, i) => {
          if (fl === 0 && i % 4 === (start + 1) % 4 && len > 6 && c.ok(s - 1.1, s + 1.1, 3.0, 5.6, 1.0)) { F.win(s, 3.28, 1.0, 2.05, { trim: Mat.Frame, shutters: 'ajar', rows: 3, sill: Mat.Stone }); F.balcony(s - 0.95, s + 0.95, 3.26, 0.75, 'iron'); }
          else F.win(s, y, 0.92, 1.4, { trim: Mat.Frame, trimW: 0.1, shutters: R() < 0.16 ? 'one' : R() < 0.5 ? 'ajar' : 'open', flowers: (i + fl) % 3 === flower, head: 'none' });
        });
      }
      F.cornice(a, b, top - 0.34, 0.28, 0.2, Mat.Stone);
      break;
    }
    case 'palazzo': {
      const gaps = ground(c, { roles: ['win', 'win', 'door', 'win'], pitch: 3.1, winW: 1.25, door: () => { return 0; }, win: (s) => F.win(s, 0.95, 0.98, 1.55, { arch: 0.49, trim: Mat.Stone, trimW: 0.16, grille: 'bars', depth: 0.2, sill: Mat.Stone }) }, start);
      // the great doors are cut after the rhythm is known
      const done = gaps.filter(([p, q]) => q - p < 0.7).map(([p, q]) => (p + q) / 2);
      for (const s of done) F.door(s, 1.5, 2.0, { kind: 'panel', arch: 0.62, trimW: 0.24, D: 0.26 });
      const g2: [number, number][] = gaps.map(([p, q]) => (q - p < 0.7 ? [(p + q) / 2 - 1.05, (p + q) / 2 + 1.05] : [p, q]));
      F.blocks(a, b, 0.02, 2.88, Mat.Stone, g2);
      F.cornice(a, b, 2.94, 0.26, 0.16, Mat.Stone);
      if (two) {
        const wide = pick(true, false);
        upper(c, 3.85, 3.0, 1.75, 3.1, 0.75, (s, y, fl, i, n) => {
          const mid = fl === 0 && (n % 2 ? i === (n - 1) / 2 : i === n / 2);
          if (mid && c.ok(s - 1.4, s + 1.4, 3.0, 6.2, 1.1)) { F.win(s, 3.36, 1.15, 2.2, { trim: Mat.Stone, trimW: 0.17, head: 'pediment', rows: 3, depth: 0.2 }); F.balcony(s - 1.3, s + 1.3, 3.34, 0.85, 'stone'); }
          else if (fl === 0) F.win(s, y, 1.0, 1.75, { trim: Mat.Stone, trimW: 0.15, head: (i % 2 === 0) === wide ? 'pediment' : 'hood', rows: 3, depth: 0.2 });
          else F.win(s, y, 0.95, 1.15, { trim: Mat.Stone, trimW: 0.13, head: 'key', depth: 0.18 });
        });
      }
      F.cornice(a, b, top - 0.52, 0.46, 0.34, Mat.Stone, 0.42);
      if (c.cornerA) F.quoins(a, 3.25, top - 0.55, 1, Mat.Stone); if (c.cornerB) F.quoins(b, 3.25, top - 0.55, -1, Mat.Stone);
      break;
    }
    case 'bottega': {
      F.b(a, b, 0, 0.42, 0, 0.045, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      const woods = [Mat.Shutter, Mat.Door, Mat.Plank], w0 = Math.floor(R() * 3);
      let aw = R() < 0.6;
      ground(c, { roles: ['shop', 'door', 'shop'], pitch: 3.4, shopW: 2.9, winW: 1, door: (s) => { F.door(s, 1.0, 2.15, { kind: 'panel', light: true, trimW: 0.14 }); if (R() < 0.7 && c.ok(s - 1.2, s + 1.2, 3.0, 4.3, 1.1)) { F.blade(s + 0.62, 3.05, c.name(), 0.66, 0.66); c.anchor('sign', s, 3.0); } return 1.0; },
        shop: (s0, s1) => { const look = c.name(), wood = woods[(w0 + (look.turn ?? 0)) % 3]; F.shop(s0, s1, { frame: wood, base: wood, board: wood, name: look, awning: aw && c.ok(s0 - 0.2, s1 + 0.2, 2.4, 3.6, 1.1) }); aw = !aw; }, win: (s) => F.win(s, 1.0, 0.9, 1.25, { trim: Mat.Frame, shutters: 'none', grille: 'bars' }) }, start);
      if (two) upper(c, 4.1, 2.75, 1.35, 2.6, 0.5, (s, y, fl, i) => {
        F.win(s, y, 0.88, 1.35, { trim: Mat.Stone, trimW: 0.1, head: 'hood', shutters: (i + fl) % 3 === 1 ? 'one' : 'ajar', flowers: fl === 0 && i % 2 === 0 });
      });
      F.cornice(a, b, top - 0.36, 0.3, 0.24, Mat.Stone, 0.6);
      break;
    }
    case 'mattoni': {
      F.b(a, b, 0, 0.6, 0, 0.06, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['win', 'door', 'win', 'niche'], pitch: 3.0, winW: 1.0, door: (s) => { F.door(s, 1.3, 1.95, { kind: 'studs', arch: 0.65, trimW: 0.2, D: 0.26 }); return 1.4; }, win: (s) => F.win(s, 1.2, 0.75, 1.25, { arch: 0.37, trim: Mat.Stone, trimW: 0.13, grille: 'bars', depth: 0.22 }) }, start);
      for (const y of [3.0, 6.1]) if (y < top - 1.2) F.cornice(a, b, y, 0.18, 0.1, Mat.Stone);
      if (two) upper(c, 3.95, 3.0, 1.5, 3.2, 0.7, (s, y) => {
        // paired round-headed lights with a little column between
        for (const sg of [-1, 1]) F.win(s + sg * 0.36, y, 0.56, 1.5, { arch: 0.28, trim: Mat.Stone, trimW: 0.09, cols: 1, depth: 0.22, sill: Mat.Stone });
        F.b(s - 0.05, s + 0.05, y, y + 1.2, 0.0, 0.1, Mat.Frame, 1);
      }, 0.8);
      F.cornice(a, b, top - 0.44, 0.38, 0.28, Mat.Stone, 0.3);
      if (c.cornerA) F.quoins(a, 0.62, top - 0.45, 1, Mat.Stone); if (c.cornerB) F.quoins(b, 0.62, top - 0.45, -1, Mat.Stone);
      break;
    }
    // ------------------------------------------------------------ the harbour
    case 'gallery': {
      F.b(a, b, 0, 0.36, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['door', 'win'], pitch: 2.6, winW: 1.5, door: (s) => { F.door(s, 1.25, 2.05, { kind: 'panel', arch: 0.36, trim: Mat.Frame, trimW: 0.14 }); return 1.3; }, win: (s) => F.win(s, 0.75, 0.95, 1.55, { trim: Mat.Frame, shutters: 'open', rows: 3 }) }, start);
      if (two) {
        const gal = c.ok(a + 0.1, b - 0.1, 2.9, Math.min(top, 6.4), 1.1);
        upper(c, gal ? 3.24 : 3.75, 2.9, gal ? 2.05 : 1.5, 2.6, 0.45, (s, y, fl) => F.win(s, y, 0.95, fl === 0 && gal ? 2.05 : 1.4, { trim: Mat.Frame, shutters: gal && fl === 0 ? 'open' : 'ajar', rows: 3, sill: Mat.Frame }));
        if (gal) {
          // the long timber gallery: a deck, posts, a rail and its own strip of roof
          F.balcony(a + 0.05, b - 0.05, 3.22, 1.0, 'wood', Mat.Plank);
          const n = Math.max(1, Math.round((len - 0.3) / 2.6)), yt = Math.min(top - 0.5, 5.75), { f, g } = F;
          for (let k = 0; k <= n; k++) { const x = a + 0.12 + ((len - 0.24) * k) / n; F.b(x - 0.05, x + 0.05, 3.22, yt, 0.89, 0.99, Mat.Frame, 4); for (const sg of [-1, 1]) if ((k > 0 || sg > 0) && (k < n || sg < 0)) for (let q = 0; q < 3; q++) { const x0 = x + sg * (0.05 + q * 0.12); F.b(Math.min(x0, x0 + sg * 0.12), Math.max(x0, x0 + sg * 0.12), yt - 0.36 + q * 0.12, yt, 0.92, 0.96, Mat.Frame, 0); } }
          F.b(a + 0.05, b - 0.05, yt, yt + 0.12, 0.87, 1.01, Mat.Frame, 0);
          g.quad(f.p(a, yt + 0.55, 0.02), f.p(b, yt + 0.55, 0.02), f.p(b, yt + 0.1, 1.2), f.p(a, yt + 0.1, 1.2), f.dir(0, 1.2, 0.45), Mat.RoofTile, [[a * 0.5, 0.6], [b * 0.5, 0.6], [b * 0.5, 0], [a * 0.5, 0]]);
          g.quad(f.p(a, yt + 0.5, 0.02), f.p(b, yt + 0.5, 0.02), f.p(b, yt + 0.05, 1.2), f.p(a, yt + 0.05, 1.2), [0, -1, 0], Mat.Plank, [[a * 0.5, 0.6], [b * 0.5, 0.6], [b * 0.5, 0], [a * 0.5, 0]], 0.6);
          c.anchor('balcony', (a + b) / 2, 3.3);
        }
      }
      F.cornice(a, b, top - 0.3, 0.26, 0.18, Mat.Frame);
      break;
    }
    case 'store': {
      F.b(a, b, 0, 0.36, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['shop', 'door', 'shop'], pitch: 3.3, shopW: 2.8, winW: 1, door: (s) => { F.door(s, 1.05, 2.1, { kind: 'panel', light: true, trim: Mat.Frame, trimW: 0.13 }); if (c.ok(s - 1.2, s + 1.2, 2.6, 3.7, 1.1)) { F.blade(s + 0.66, 3.05, c.name(), 0.7, 0.6); c.anchor('sign', s, 3.0); } return 1.1; },
        shop: (s0, s1) => { const look = c.name(), t = look.turn ?? 0, m = [Mat.Shutter, Mat.Accent, Mat.Door][t % 3]; F.shop(s0, s1, { frame: Mat.Frame, base: m, board: m, name: look, awning: t % 2 === 0 && c.ok(s0 - 0.2, s1 + 0.2, 2.4, 3.6, 1.1) }); }, win: (s) => F.win(s, 1.0, 0.9, 1.25, { trim: Mat.Frame, shutters: 'open' }) }, start);
      if (two) upper(c, 4.15, 2.75, 1.3, 2.4, 0.45, (s, y, fl, i) => F.win(s, y, 0.9, 1.3, { arch: 0.2, trim: Mat.Frame, shutters: i % 2 ? 'ajar' : 'open', flowers: (i + fl) % 4 === 1 }));
      // a shaped parapet board along the eaves
      F.cornice(a, b, top - 0.4, 0.34, 0.26, Mat.Frame, 0.35);
      break;
    }
    case 'cottage': {
      F.b(a, b, 0, 0.36, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      // weatherboards up to the eaves
      const boards = R() < 0.6;
      const taken = ground(c, { roles: ['win', 'door', 'win'], pitch: 2.7, winW: 1.6, door: (s) => { F.door(s, 1.0, 2.1, { kind: 'plank', trim: Mat.Frame, trimW: 0.13, hood: true }); return 1.05; }, win: (s) => F.win(s, 1.0, 0.95, 1.2, { trim: Mat.Frame, shutters: 'open', head: 'hood', sill: Mat.Frame }) }, start);
      if (boards) for (let y = 0.44; y < 2.75; y += 0.24) { let x = a; for (const [p, q] of [...taken, [b, b] as [number, number]].sort((u, v) => u[0] - v[0])) { if (p - x > 0.1) F.b(x, p, y, y + 0.2, 0, 0.026, F.wall, 1 | 16 | 32, false, 0.75); x = Math.max(x, q); } }
      if (two) {
        F.b(a, b, 2.85, 3.0, 0, 0.07, Mat.Frame, 1 | 16 | 32);
        upper(c, 3.75, 2.7, 1.2, 2.7, 0.5, (s, y, fl, i) => { F.win(s, y, 0.95, 1.2, { trim: Mat.Frame, shutters: 'ajar', flowers: i % 2 === start % 2, sill: Mat.Frame }); if (fl === 0 && i % 3 === 1 && c.ok(s - 1, s + 1, y + 1, y + 2, 1)) F.awning(s - 0.75, s + 0.75, y + 1.72, 0.7, 0.4); });
      }
      // fretwork under the eaves: a run of little pointed teeth
      { const n = Math.round(len / 0.26), { f, g } = F; for (let k = 0; k < n; k++) { const x0 = a + (len * k) / n, x1 = a + (len * (k + 1)) / n, y = top - 0.3; g.tri(f.p(x0, y, 0.2), f.p(x1, y, 0.2), f.p((x0 + x1) / 2, y - 0.2, 0.2), f.dir(0, 0, 1), Mat.Frame, [[0, 0], [0.13, 0], [0.06, 0.1]]); } }
      F.b(a, b, top - 0.3, top - 0.06, 0, 0.22, Mat.Frame, 1 | 16 | 32);
      break;
    }
    case 'customs': {
      F.b(a, b, 0, 0.7, 0, 0.07, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['door', 'win', 'win'], pitch: 3.4, winW: 1.1, door: (s) => { F.door(s, 1.9, 2.0, { kind: 'studs', arch: 0.62, trimW: 0.24, D: 0.28 }); return 2.0; }, win: (s) => F.win(s, 1.25, 0.9, 1.25, { arch: 0.3, trim: Mat.Stone, trimW: 0.15, grille: 'bars', depth: 0.24 }) }, start);
      F.cornice(a, b, 3.0, 0.2, 0.12, Mat.Frame);
      if (len > 5 && c.ok((a + b) / 2 - 1.6, (a + b) / 2 + 1.6, 3.2, 3.8, 0.3)) { F.sign((a + b) / 2, 3.5, 3.0, 0.44, c.name(), 0.06); F.b((a + b) / 2 - 1.55, (a + b) / 2 + 1.55, 3.24, 3.76, 0, 0.05, Mat.Metal); c.anchor('sign', (a + b) / 2, 3.5); }
      if (two) upper(c, 4.35, 2.9, 1.45, 3.4, 0.7, (s, y) => F.win(s, y, 1.05, 1.45, { trim: Mat.Frame, trimW: 0.14, head: 'hood', rows: 3, depth: 0.24, shutters: 'open' }));
      F.cornice(a, b, top - 0.46, 0.4, 0.28, Mat.Frame, 0.5);
      if (c.cornerA) F.quoins(a, 0.72, top - 0.5, 1, Mat.Frame); if (c.cornerB) F.quoins(b, 0.72, top - 0.5, -1, Mat.Frame);
      break;
    }
    // ------------------------------------------------------------ the desert market
    case 'riad': {
      F.b(a, b, 0, 0.5, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['niche', 'door', 'niche', 'win'], pitch: 3.1, winW: 0.8, door: (s) => {
        // a tall round door in a carved panel, with a tiled band over it
        F.b(s - 1.2, s - 0.95, 0, 3.05, 0, 0.055, Mat.Stone, 1 | 4); F.b(s + 0.95, s + 1.2, 0, 3.05, 0, 0.055, Mat.Stone, 1 | 4); F.b(s - 1.2, s + 1.2, 3.05, 3.3, 0, 0.08, Mat.Stone);
        for (let k = 0; k < 6; k++) F.b(s - 0.9 + k * 0.31, s - 0.68 + k * 0.31, 2.86, 3.0, 0, 0.03, k % 2 ? Mat.Accent : Mat.Shutter);
        F.door(s, 1.4, 1.95, { kind: 'studs', arch: 0.7, trimW: 0.18, D: 0.3 }); return 2.3;
      }, win: (s) => F.win(s, 1.25, 0.6, 1.2, { arch: 0.3, trim: Mat.Stone, trimW: 0.11, grille: 'lattice', depth: 0.22 }) }, start);
      if (two) upper(c, 4.35, 2.8, 1.35, 3.1, 0.95, (s, y, fl, i) => {
        if (i % 2 === fl % 2) for (const sg of [-1, 1]) F.win(s + sg * 0.4, y, 0.58, 1.35, { arch: 0.29, trim: Mat.Stone, trimW: 0.09, cols: 1, grille: 'lattice', depth: 0.22 });
        else F.win(s, y + 0.1, 0.7, 1.1, { arch: 0.35, trim: Mat.Frame, trimW: 0.1, depth: 0.22, sill: Mat.Stone });
      }, 0.8);
      F.b(a, b, top - 0.95, top - 0.62, 0, 0.05, Mat.Stone, 1 | 16 | 32);
      { const n = Math.round(len / 0.42); for (let k = 0; k < n; k++) { const x = a + (len * (k + 0.5)) / n; F.b(x - 0.13, x + 0.13, top - 0.9, top - 0.67, 0.05, 0.07, k % 2 ? Mat.Accent : Mat.Shutter); } }
      break;
    }
    case 'stalls': {
      F.b(a, b, 0, 0.3, 0, 0.04, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['stall', 'stall', 'door'], pitch: 3.3, shopW: 2.8, winW: 0.8, door: (s) => { F.door(s, 1.05, 2.05, { kind: 'plank', arch: 0.4, trimW: 0.16 }); return 1.1; },
        shop: (s0, s1) => { const look = c.name(), t = look.turn ?? 0; F.stall(s0, s1, { wood: [Mat.Plank, Mat.Door, Mat.Shutter][t % 3], name: look, cloth: t % 2 === 0 && c.ok(s0 - 0.2, s1 + 0.2, 2.4, 3.5, 1.1) }); }, win: (s) => F.win(s, 1.2, 0.7, 1.1, { trim: Mat.Frame, grille: 'lattice', depth: 0.2 }) }, start);
      if (two) upper(c, 4.25, 2.8, 1.3, 2.8, 0.9, (s, y, fl, i) => {
        if (i % 3 === (start + fl) % 3 && c.ok(s - 1.1, s + 1.1, y - 0.6, y + 1.9, 0.8)) F.bay(s - 0.8, s + 0.8, y - 0.35, y + 1.3, 0.55, { frame: Mat.Plank, base: Mat.Plank, roof: Mat.Shutter, lattice: true, rows: 1 });
        else F.win(s, y, 0.85, 1.25, { trim: Mat.Frame, head: 'lintel', depth: 0.2, shutters: R() < 0.4 ? 'ajar' : 'none' });
      });
      // the ends of the roof beams
      for (let x = a + 0.35; x < b - 0.2; x += 0.62) F.b(x - 0.065, x + 0.065, top - 0.62, top - 0.47, 0, 0.42, Mat.Plank);
      break;
    }
    case 'screens': {
      F.b(a, b, 0, 0.42, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['win', 'door', 'win'], pitch: 2.9, winW: 1.0, door: (s) => { F.door(s, 1.2, 1.95, { kind: 'studs', arch: 0.6, trimW: 0.2, D: 0.26 }); if (c.ok(s - 1.2, s + 1.2, 2.7, 3.6, 1.0) && R() < 0.6) { F.awning(s - 1.0, s + 1.0, 3.35, 0.85, 0.5); c.anchor('awning', s, 3.3); } return 1.4; }, win: (s) => F.win(s, 1.15, 0.8, 1.3, { arch: 0.4, trim: Mat.Frame, trimW: 0.11, grille: 'lattice', depth: 0.22 }) }, start);
      if (two) {
        F.cornice(a, b, 3.02, 0.16, 0.09, Mat.Stone);
        upper(c, 3.95, 2.85, 1.6, 2.9, 0.9, (s, y, fl, i) => {
          if ((i + fl) % 2 === 0 && c.ok(s - 1.2, s + 1.2, y - 0.6, y + 2.1, 0.85)) F.bay(s - 0.95, s + 0.95, y - 0.25, y + 1.65, 0.62, { frame: Mat.Plank, base: Mat.Plank, roof: Mat.Shutter, lattice: true, rows: 2, baseH: 0.4 });
          else F.win(s, y + 0.15, 0.72, 1.2, { arch: 0.36, trim: Mat.Stone, trimW: 0.1, depth: 0.22 });
        }, 0.7);
      }
      F.cornice(a, b, top - 0.78, 0.2, 0.12, Mat.Stone);
      break;
    }
    case 'caravan': {
      F.b(a, b, 0, 0.58, 0, 0.06, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
      const cs = centres(a, b, 2.35), dr = 1 + (start % 2);
      cs.forEach((s, i) => {
        if (!c.ok(s - 1.0, s + 1.0, 0.05, 3.0, 0.5)) return;
        if (i % 4 === dr) { F.door(s, 1.5, 1.9, { kind: 'studs', arch: 0.72, trimW: 0.2, D: 0.3 }); c.anchor('door', s, 1.2); } else F.niche(s, 1.5, 1.9, 0.72, F.wall, Mat.Stone);
      });
      F.cornice(a, b, 3.05, 0.2, 0.12, Mat.Stone);
      if (two) upper(c, 4.0, 2.7, 1.35, 1.55, 0.95, (s, y, fl) => F.win(s, y, 0.86, fl ? 1.1 : 1.35, { arch: 0.43, trim: Mat.Stone, trimW: 0.1, cols: 1, rows: 1, depth: 0.3, sill: Mat.Stone }));
      // stepped teeth along the parapet's foot
      { const n = Math.round(len / 0.5); for (let k = 0; k < n; k++) { const x = a + (len * (k + 0.5)) / n; F.b(x - 0.16, x + 0.16, top - 0.72, top - 0.6, 0, 0.06, Mat.Stone); F.b(x - 0.08, x + 0.08, top - 0.84, top - 0.72, 0, 0.06, Mat.Stone); } F.b(a, b, top - 0.6, top - 0.42, 0, 0.09, Mat.Stone, 1 | 16 | 32); }
      break;
    }
    // ------------------------------------------------------------ the transit district
    case 'office': {
      F.b(a, b, 0, 0.16, 0, 0.04, Mat.Metal, 1 | 4 | 16 | 32, false, 0.55);
      const can = R() < 0.7;
      ground(c, { roles: ['shop', 'door', 'shop'], pitch: 3.6, shopW: 3.2, winW: 1.2, door: (s) => { F.door(s, 1.6, 2.25, { kind: 'glass', trim: Mat.Metal, trimW: 0.12, D: 0.24 }); if (c.ok(s - 1.4, s + 1.4, 2.4, 3.1, 1.3)) { F.b(s - 1.25, s + 1.25, 2.62, 2.78, 0, 1.2, Mat.Metal, 1); F.b(s - 1.2, s + 1.2, 2.6, 2.62, 0.9, 1.05, Mat.Lamp, 1 | 8); } return 1.8; },
        shop: (s0, s1) => F.shop(s0, s1, { frame: Mat.Metal, base: Mat.Metal, board: Mat.Metal, name: R() < 0.55 ? c.name() : null, canopy: can && c.ok(s0 - 0.3, s1 + 0.3, 2.4, 3.2, 1.2), panes: 3 }), win: (s) => F.win(s, 0.9, 1.1, 1.4, { frame: Mat.Metal, depth: 0.2, rows: 1, sill: Mat.Metal }) }, start);
      if (two && c.ok(a + 0.3, b - 0.3, 3.3, top - 0.9, 0.7)) {
        // glazed upper floors standing out over the street, split by fins
        const y0 = 3.55, y1 = top - 1.0, fl = Math.max(1, Math.round((y1 - y0) / 2.7)), n = Math.max(1, Math.round((len - 1) / 4.2));
        for (let k = 0; k < n; k++) {
          const s0 = a + 0.5 + ((len - 1) * k) / n + 0.12, s1 = a + 0.5 + ((len - 1) * (k + 1)) / n - 0.12;
          if ((k + start) % 3 === 2) { for (let q = 0; q < fl; q++) if (y0 + 1.8 + ((y1 - y0) * q) / fl < c.cut - 0.06) F.win((s0 + s1) / 2, y0 + 0.3 + ((y1 - y0) * q) / fl, Math.min(2.8, s1 - s0 - 0.4), 1.5, { frame: Mat.Metal, cols: 3, rows: 1, depth: 0.24, sill: Mat.Frame }); }
          else F.bay(s0, s1, y0, y1, 0.5, { frame: Mat.Metal, base: Mat.Accent, roof: Mat.Metal, rows: fl * 2, baseH: 0.35 });
          c.anchor('window', (s0 + s1) / 2, y0 + 1);
        }
        for (let k = 0; k <= n; k++) { const x = a + 0.5 + ((len - 1) * k) / n; F.b(x - 0.05, x + 0.05, 3.2, top - 0.5, 0, k % 2 ? 0.3 : 0.62, Mat.Frame, 1); }
      }
      F.b(a, b, top - 0.62, top - 0.42, 0, 0.12, Mat.Accent, 1 | 16 | 32); F.b(a + 0.1, b - 0.1, top - 0.66, top - 0.62, 0, 0.07, Mat.Lamp, 1 | 16 | 32);
      break;
    }
    case 'flats': {
      F.b(a, b, 0, 0.9, 0, 0.04, Mat.Stone, 1 | 4 | 16 | 32, false, 0.6);
      ground(c, { roles: ['win', 'door', 'win'], pitch: 3.3, winW: 1.9, door: (s) => { F.door(s, 1.15, 2.15, { kind: 'panel', trim: Mat.Frame, trimW: 0.14, light: true, hood: true }); F.b(s + 0.86, s + 1.08, 1.25, 1.62, 0, 0.05, Mat.Metal); F.b(s + 0.9, s + 1.04, 1.5, 1.58, 0.05, 0.056, Mat.Lamp); return 1.3; }, win: (s) => F.win(s, 1.15, 1.7, 1.15, { frame: Mat.Metal, cols: 2, rows: 1, depth: 0.2, grille: R() < 0.4 ? 'bars' : 'none', sill: Mat.Frame }) }, start);
      if (two) upper(c, 3.7, 2.75, 2.0, 3.3, 0.5, (s, y, fl, i) => {
        const side = (i + fl) % 2 ? 1 : -1;
        if ((i + fl * 2 + start) % 3 !== 0 && c.ok(s - 1.45, s + 1.45, y - 0.4, y + 2.1, 1.0)) {
          F.win(s, y - 0.12, 1.7, 2.05, { frame: Mat.Metal, cols: 2, rows: 1, depth: 0.22, sill: Mat.Metal }); F.balcony(s - 1.25, s + 1.25, y - 0.14, 0.9, (fl + start) % 2 ? 'glass' : 'iron', Mat.Frame);
          F.b(s + side * 1.12 - 0.13, s + side * 1.12 + 0.13, y - 0.1, y + 1.95, 0, 0.05, Mat.Accent);
          // someone's washing, or a box of plants
          if (R() < 0.4) for (let k = 0; k < 4; k++) F.b(s - 0.9 + k * 0.42, s - 0.62 + k * 0.42, y + 0.35 - R() * 0.2, y + 0.82, 0.86, 0.87, pick(Mat.Awning, Mat.Shutter, Mat.Frame, Mat.Accent), 0, true);
        } else { F.win(s, y + 0.45, 1.5, 1.2, { frame: Mat.Metal, cols: 2, rows: 1, depth: 0.22, sill: Mat.Frame }); if (R() < 0.6) { const x = s + side * 1.15; F.b(x - 0.36, x + 0.36, y + 0.1, y + 0.62, 0, 0.34, Mat.Metal); F.b(x - 0.28, x + 0.28, y + 0.16, y + 0.56, 0.34, 0.352, Mat.Vent, 1, true); c.anchor('ac', x, y + 0.3); } }
      }, 1.0);
      F.b(a, b, top - 0.5, top - 0.3, 0, 0.1, Mat.Frame, 1 | 16 | 32);
      break;
    }
    case 'depot': {
      F.b(a, b, 0, 0.42, 0, 0.06, Mat.Metal, 1 | 4 | 16 | 32, false, 0.55);
      ground(c, { roles: ['roller', 'door', 'win'], pitch: 3.6, shopW: 2.9, winW: 1.6, door: (s) => { F.door(s, 1.1, 2.15, { kind: 'panel', trim: Mat.Metal, trimW: 0.1 }); F.b(s - 0.12, s + 0.12, 2.5, 2.62, 0, 0.22, Mat.Lamp); return 1.2; }, shop: (s0, s1) => { F.roller(s0, s1, 2.4); if (c.ok(s0, s1, 2.9, 3.6, 0.3)) { F.sign((s0 + s1) / 2, 3.18, 2.2, 0.4, c.name(), 0.05); c.anchor('sign', (s0 + s1) / 2, 3.2); } }, win: (s) => F.win(s, 1.35, 1.5, 0.95, { frame: Mat.Metal, cols: 4, rows: 2, depth: 0.24, sill: Mat.Frame }) }, start);
      if (two) upper(c, 3.95, 2.9, 1.7, 3.6, 0.7, (s, y) => { F.win(s, y, 2.3, 1.7, { frame: Mat.Metal, cols: 5, rows: 3, depth: 0.26, sill: Mat.Frame }); F.b(s - 1.3, s + 1.3, y + 1.7, y + 1.92, 0, 0.07, Mat.Frame); }, 1.2);
      // brick piers up the front, a duct along it and its drop to the ground
      { const cs = centres(a, b, 3.6), st = cs.length > 1 ? cs[1] - cs[0] : len; for (let k = 0; k <= cs.length; k++) { const x = Math.max(a + 0.17, Math.min(b - 0.17, (cs[0] ?? (a + b) / 2) - st / 2 + k * st)); F.b(x - 0.17, x + 0.17, 0.42, top - 0.5, 0, 0.09, F.wall, 1 | 4 | 8); F.b(x - 0.21, x + 0.21, top - 0.7, top - 0.5, 0, 0.13, Mat.Frame); } }
      if (len > 6 && c.ok(a + 0.4, b - 0.4, 3.35, 3.8, 0.5)) { F.b(a + 0.45, b - 0.45, 3.5, 3.78, 0.1, 0.4, Mat.Metal, 1); for (let x = a + 1.2; x < b - 0.6; x += 1.5) F.b(x - 0.03, x + 0.03, 3.46, 3.82, 0, 0.42, Mat.Metal, 1); }
      F.cornice(a, b, top - 0.42, 0.26, 0.16, Mat.Frame);
      break;
    }
    case 'arcade': {
      ground(c, { roles: ['shop', 'shop', 'door'], pitch: 3.2, shopW: 2.8, winW: 1.2, door: (s) => { F.door(s, 1.45, 2.2, { kind: 'glass', trim: Mat.Accent, trimW: 0.14 }); if (c.ok(s - 1.3, s + 1.3, 2.6, 4.6, 1.2)) { F.blade(s + 0.85, 3.4, c.name(), 0.85, 0.85); c.anchor('sign', s, 3.3); } return 1.6; },
        shop: (s0, s1) => { const look = c.name(), t = look.turn ?? 0; F.shop(s0, s1, { frame: [Mat.Accent, Mat.Metal, Mat.Shutter][t % 3], base: Mat.Metal, board: Mat.Case, name: look, boardH: 0.56, panes: 2, awning: false, canopy: t % 2 === 0 && c.ok(s0 - 0.3, s1 + 0.3, 2.4, 3.3, 1.2) }); }, win: (s) => F.win(s, 0.9, 1.1, 1.4, { frame: Mat.Metal, depth: 0.2, rows: 1, sill: Mat.Metal }) }, start);
      F.b(a, b, 3.22, 3.4, 0, 0.16, Mat.Metal, 1 | 16 | 32); F.b(a + 0.1, b - 0.1, 3.19, 3.22, 0.08, 0.13, Mat.Lamp, 1 | 16 | 32);
      if (two) upper(c, 4.15, 2.7, 1.35, 3.2, 0.7, (s, y, fl, i, _n, step) => {
        if ((i + start) % 4 === 3 && fl === 0 && c.ok(s - 1.2, s + 1.2, 3.5, Math.min(top - 0.6, 6.6), 0.3)) { const h = Math.min(top - 4.6, 2.2); F.b(s - 1.15, s + 1.15, 4.0, 4.1 + h, 0, 0.14, Mat.Metal); F.sign(s, 4.05 + h / 2, 2.1, h - 0.12, { ...c.name(), poster: true }, 0.155); c.anchor('banner', s, 4.7); }
        else { const w = Math.min(2.7, step - 0.5); F.win(s, y, w, 1.35, { frame: Mat.Metal, cols: 3, rows: 1, depth: 0.24, sill: Mat.Frame }); F.b(s - w / 2 - 0.1, s + w / 2 + 0.1, y + 1.42, y + 1.5, 0, 0.45, Mat.Metal); }
      }, 1.0);
      F.b(a, b, top - 0.62, top - 0.42, 0, 0.14, Mat.Accent, 1 | 16 | 32);
      break;
    }
    // ------------------------------------------------------------ the monastery
    case 'house': case 'cells': case 'rabsel': case 'gompa': monk(kind, c, start); break;
    // ------------------------------------------------------------ the festival town
    case 'machiya': case 'noren': case 'teahouse': case 'kura': fest(kind, c, start); break;
    // ------------------------------------------------------------ the pink city
    case 'haveli': case 'dukan': case 'jharokha': case 'pol': pink(kind, c, start); break;
    // ------------------------------------------------------------ old Agra
    case 'katra': case 'kothi': case 'sangin': case 'karkhana': agra(kind, c, start); break;
  }
}

/** a monastery window: glass deep in a black, flaring surround, under a stepped timber lintel with a pleated cloth */
function monkWin(F: Face, s: number, y0: number, w: number, h: number, low: boolean): void {
  for (const [e, k0, k1] of [[0.36, 0, 0.4], [0.28, 0.4, 0.75], [0.2, 0.75, 1.0]] as const) for (const sg of [-1, 1]) { const x0 = s + sg * w / 2, x1 = x0 + sg * e; F.b(Math.min(x0, x1), Math.max(x0, x1), y0 - (k0 ? 0 : 0.16) + h * k0, y0 + h * k1 + (k1 === 1 ? 0.12 : 0), 0, 0.012, Mat.Metal, 1 | 16 | 32); }
  F.b(s - w / 2, s + w / 2, y0 - 0.16, y0, 0, 0.012, Mat.Metal, 1 | 16 | 32);
  F.win(s, y0, w, h, { frame: Mat.Door, trim: Mat.Door, trimW: 0.09, cols: 2, rows: 3, depth: 0.24, sill: Mat.Stone });
  F.b(s - w / 2 - 0.3, s + w / 2 + 0.3, y0 + h + 0.12, y0 + h + 0.24, 0, low ? 0.08 : 0.16, Mat.Plank); F.b(s - w / 2 - 0.4, s + w / 2 + 0.4, y0 + h + 0.24, y0 + h + 0.34, 0, low ? 0.1 : 0.26, Mat.Plank);
  for (let k = 0; k < 5; k++) { const x = s - w / 2 - 0.2 + (w + 0.4) * k / 4; F.b(x - 0.04, x + 0.04, y0 + h + 0.14, y0 + h + 0.23, low ? 0.08 : 0.16, low ? 0.1 : 0.2, Mat.Frame, 1); }
  if (!low) { const n = 7, a = s - w / 2 - 0.26, W = w + 0.52; for (let k = 0; k < n; k++) F.b(a + W * k / n, a + W * (k + 0.86) / n, y0 + h - 0.1, y0 + h + 0.12, 0.17 + (k % 2) * 0.02, 0.19 + (k % 2) * 0.02, Mat.Awning, 0); }
}

function monk(kind: Kind, c: Ctx, start: number): void {
  const { F, a, b, top } = c, R = F.R, len = b - a, two = top > 5.6;
  // the wall leans out at its foot in rough courses
  F.b(a, b, 0, 0.34, 0, 0.07, Mat.Stone, 1 | 4 | 16 | 32, false, 0.5); F.b(a, b, 0.34, 0.7, 0, 0.045, Mat.Stone, 1 | 16 | 32);
  const doorA = (s: number) => {
    const w = kind === 'gompa' ? 1.5 : 1.15;
    for (const [e, d] of [[0.42, 0.03], [0.3, 0.06]] as const) F.rim(s - w / 2 - e, s + w / 2 + e, 0, 2.3 + e, e === 0.42 ? 0.13 : 0.12, 0, d, e === 0.42 ? Mat.Metal : Mat.Frame, false);
    F.door(s, w, 2.12, { kind: 'studs', trim: Mat.Door, trimW: 0.18, D: 0.28 });
    // a painted beam with blocks and a cloth over the door
    if (c.ok(s - 1.4, s + 1.4, 2.7, 3.5, 0.9)) { F.b(s - w / 2 - 0.5, s + w / 2 + 0.5, 2.78, 2.96, 0, 0.3, Mat.Plank); for (let k = 0; k < 6; k++) F.b(s - w / 2 - 0.4 + (w + 0.7) * k / 5, s - w / 2 - 0.3 + (w + 0.7) * k / 5, 2.96, 3.08, 0, 0.36, Mat.Frame); F.b(s - w / 2 - 0.6, s + w / 2 + 0.6, 3.08, 3.2, 0, 0.46, Mat.Plank); }
    return w + 0.8;
  };
  ground(c, { roles: kind === 'gompa' ? ['door', 'none', 'win'] : kind === 'cells' ? ['win', 'win', 'door'] : ['win', 'door', 'win', 'win'], pitch: kind === 'cells' ? 2.4 : 3.1, winW: 1.3, door: doorA, win: (s) => monkWin(F, s, 1.25, kind === 'cells' ? 0.55 : 0.75, 0.95, true) }, start);
  if (kind === 'gompa' && len > 7 && c.ok((a + b) / 2 - 1.6, (a + b) / 2 + 1.6, 3.3, 3.8, 0.3)) { F.b((a + b) / 2 - 1.3, (a + b) / 2 + 1.3, 3.34, 3.82, 0, 0.05, Mat.Door); F.sign((a + b) / 2, 3.58, 2.4, 0.4, c.name(), 0.06); c.anchor('sign', (a + b) / 2, 3.58); }
  if (two) {
    const pitch = kind === 'cells' ? 1.9 : 3.1, bayAt = Math.floor(R() * 2);
    upper(c, 3.95, 2.75, 1.35, pitch, 1.35, (s, y, _fl, i) => {
      if (kind === 'rabsel' && i % 3 === bayAt && c.ok(s - 1.6, s + 1.6, y - 0.6, y + 2.0, 0.9)) {
        // the great carved window that stands out from the wall
        F.bay(s - 1.25, s + 1.25, y - 0.3, y + 1.4, 0.62, { frame: Mat.Door, base: Mat.Plank, roof: Mat.RoofTile, cols: 4, rows: 2, baseH: 0.42 });
        for (let k = 0; k < 5; k++) F.b(s - 1.1 + k * 0.5, s - 0.9 + k * 0.5, y - 0.2, y + 0.02, 0.62, 0.65, Mat.Frame);
        for (let k = 0; k < 9; k++) F.b(s - 1.24 + k * 0.276, s - 1.02 + k * 0.276, y + 1.22, y + 1.42, 0.7 + (k % 2) * 0.02, 0.72 + (k % 2) * 0.02, Mat.Awning, 0);
      } else if (kind === 'cells') monkWin(F, s, y + 0.2, 0.55, 0.9, false);
      else monkWin(F, s, y, 0.9, 1.35, false);
    }, kind === 'cells' ? 0.7 : 1.0);
  }
  // the deep red band of bound twigs under the roof, gilded lines and medallions
  F.b(a, b, top - 1.05, top - 0.32, 0, 0.12, Mat.Plank, 1 | 16 | 32); F.b(a, b, top - 1.13, top - 1.05, 0, 0.16, Mat.Frame, 1 | 16 | 32); F.b(a, b, top - 0.32, top - 0.24, 0, 0.18, Mat.Frame, 1 | 16 | 32);
  { const n = Math.round(len / 0.34); for (let k = 0; k < n; k++) { const x = a + (len * (k + 0.5)) / n; F.b(x - 0.05, x + 0.05, top - 1.22, top - 1.13, 0, 0.13, k % 2 ? Mat.Frame : Mat.Door); } }
  if (kind === 'gompa' || kind === 'rabsel') for (let s = a + 1.4; s < b - 1.0; s += 2.8) { F.b(s - 0.2, s + 0.2, top - 0.88, top - 0.48, 0.12, 0.17, Mat.Frame); F.b(s - 0.1, s + 0.1, top - 0.78, top - 0.58, 0.17, 0.2, Mat.Frame); }
}

function fest(kind: Kind, c: Ctx, start: number): void {
  const { F, a, b, top } = c, R = F.R, len = b - a, two = top > 5.6, { f, g } = F;
  const kura = kind === 'kura';
  if (!kura) F.b(a, b, 0, 0.3, 0, 0.06, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
  else {
    // a storehouse: dark tiles laid cornerwise up to the shoulder, raised white joints
    const h = 1.35, n = Math.max(2, Math.round(len / 0.55));
    F.b(a, b, 0, 0.22, 0, 0.07, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55); F.b(a, b, 0.22, h, 0, 0.03, Mat.Metal, 1 | 16 | 32); F.b(a, b, h, h + 0.1, 0, 0.07, Mat.Frame, 1 | 16 | 32);
    const w = len / n, q = (x0: number, y0: number, x1: number, y1: number) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ox = -dy / l * 0.028, oy = dx / l * 0.028; g.quad(f.p(x0 + ox, y0 + oy, 0.046), f.p(x1 + ox, y1 + oy, 0.046), f.p(x1 - ox, y1 - oy, 0.046), f.p(x0 - ox, y0 - oy, 0.046), f.dir(0, 0, 1), Mat.Frame, [[0, 0], [l * 0.5, 0], [l * 0.5, 0.03], [0, 0.03]]); };
    for (let k = 0; k < n; k++) for (const [y0, y1] of [[0.22, 0.785], [0.785, h]]) { q(a + k * w, y0, a + (k + 1) * w, y1); q(a + (k + 1) * w, y0, a + k * w, y1); }
  }
  const noren = (s: number, w: number, y: number) => { const n = Math.max(2, Math.round(w / 0.42)); for (let k = 0; k < n; k++) F.b(s - w / 2 + (w * k) / n + 0.012, s - w / 2 + (w * (k + 1)) / n - 0.012, y - 0.62, y, 0.02 + (k % 2) * 0.012, 0.034 + (k % 2) * 0.012, Mat.Shutter, 0, true); F.b(s - w / 2 - 0.1, s + w / 2 + 0.1, y - 0.01, y + 0.035, 0.02, 0.055, Mat.Plank, 0); };
  const lamp = (s: number) => {
    if (!c.ok(s - 0.3, s + 0.3, 2.3, 3.25, 0.7)) return;
    F.b(s - 0.02, s + 0.02, 3.17, 3.21, 0, 0.36, Mat.Metal, 1); F.b(s - 0.012, s + 0.012, 3.03, 3.18, 0.3, 0.324, Mat.Metal, 0);
    paperLantern(g, f, s, 2.5, 0.312, 0.17, 0.54);
    c.anchor('lamp', s, 2.7);
  };
  ground(c, {
    roles: kind === 'noren' ? ['stall', 'door', 'stall'] : kura ? ['win', 'door', 'win'] : ['win', 'door', 'win'], pitch: kind === 'noren' ? 3.3 : kura ? 2.6 : 3.0, shopW: 2.7, winW: kura ? 0.9 : 2.1,
    door: (s) => { F.door(s, kura ? 1.3 : 1.35, 2.15, { kind: kura ? 'studs' : 'plank', trim: Mat.Plank, trimW: 0.14, D: kura ? 0.3 : 0.24 }); if (!kura) { noren(s, 1.35, 2.13); if (R() < 0.8) lamp(s + 1.02); } return 1.5; },
    shop: (s0, s1) => { F.stall(s0, s1, { wood: Mat.Plank, name: c.name(), cloth: false }); noren((s0 + s1) / 2, s1 - s0, 2.28); },
    win: (s) => (kura ? F.win(s, 1.65, 0.8, 0.8, { frame: Mat.Plank, trim: Mat.Frame, trimW: 0.18, grille: 'slats', depth: 0.26 }) : F.win(s, kind === 'teahouse' ? 0.75 : 0.65, 1.95, kind === 'teahouse' ? 1.45 : 1.6, { frame: Mat.Plank, trim: Mat.Plank, trimW: 0.11, cols: 4, rows: kind === 'teahouse' ? 3 : 1, grille: kind === 'machiya' ? 'slats' : 'none', sill: Mat.Plank, depth: 0.2 })),
  }, start);
  if (two) {
    // a beam and a little tiled roof over the street
    F.b(a, b, 3.08, 3.28, 0, 0.09, Mat.Plank, 1 | 16 | 32);
    if (!kura && c.ok(a + 0.1, b - 0.1, 3.2, 3.9, 0.95)) {
      const y0 = 3.84, y1 = 3.36, o = 0.9;
      g.quad(f.p(a, y0, 0.02), f.p(b, y0, 0.02), f.p(b, y1, o), f.p(a, y1, o), f.dir(0, o, 0.48), Mat.RoofTile, [[a * 0.5, 0], [b * 0.5, 0], [b * 0.5, o], [a * 0.5, o]]);
      g.quad(f.p(a, y0 - 0.07, 0.02), f.p(b, y0 - 0.07, 0.02), f.p(b, y1 - 0.07, o), f.p(a, y1 - 0.07, o), [0, -1, 0], Mat.Plank, [[a * 0.5, 0], [b * 0.5, 0], [b * 0.5, o], [a * 0.5, o]], 0.6);
      F.b(a, b, y1 - 0.12, y1 + 0.02, o - 0.05, o + 0.03, Mat.Plank, 0);
      for (let x = a + 0.3; x < b; x += 0.45) F.b(x - 0.035, x + 0.035, y1 - 0.15, y1 - 0.05, o - 0.34, o - 0.05, Mat.Plank, 0);
      for (let x = a + 0.4; x < b; x += 1.5) { F.b(x - 0.05, x + 0.05, 3.28, 3.4, 0, o - 0.2, Mat.Plank, 1); F.b(x - 0.05, x + 0.05, 3.08, 3.28, 0, 0.3, Mat.Plank, 1); }
      if (kind === 'noren' && len > 5) { const s = (a + b) / 2; F.b(s - 1.25, s + 1.25, y0 - 0.1, y0 + 0.62, 0.3, 0.38, Mat.Plank, 0); F.sign(s, y0 + 0.26, 2.3, 0.6, c.name(), 0.39); c.anchor('sign', s, 4.1); }
    }
    upper(c, 4.35, 2.6, 1.25, kura ? 3.4 : 2.9, 0.6, (s, y, fl, i) => {
      if (kura) { for (const e of [0.34, 0.22]) F.rim(s - 0.36 - e, s + 0.36 + e, y + 0.1 - e, y + 0.92 + e, 0.12, 0, e === 0.34 ? 0.05 : 0.11, Mat.Frame); F.win(s, y + 0.1, 0.72, 0.82, { frame: Mat.Plank, trim: Mat.Frame, trimW: 0.1, grille: 'bars', depth: 0.26 }); return; }
      F.win(s, y, 1.7, 1.2, { frame: Mat.Plank, trim: Mat.Plank, trimW: 0.1, cols: 4, rows: 2, sill: Mat.Plank, depth: 0.2, grille: kind === 'machiya' ? 'slats' : 'none' });
      if (kind === 'teahouse' && fl === 0 && c.ok(s - 1.3, s + 1.3, y - 0.3, y + 1.2, 0.8)) F.balcony(s - 1.2, s + 1.2, y - 0.02, 0.6, 'wood', Mat.Plank);
      else if (kind === 'noren' && (i + start) % 2) for (let k = 0; k < 9; k++) F.b(s - 0.9, s + 0.9, y + 0.62 + k * 0.066, y + 0.67 + k * 0.066, 0.1, 0.115, Mat.Frame, 1 | 16 | 32); // a rolled-down reed blind
    }, 1.0);
  }
  // the timber frame of the house
  if (!kura) { const n = Math.max(1, Math.round(len / 3.0)); for (let k = 0; k <= n; k++) { const x = Math.max(a + 0.09, Math.min(b - 0.09, a + (len * k) / n)); if (c.ok(x - 0.1, x + 0.1, 0.1, 2.9, 0.2) && F.free(x - 0.02, x + 0.02, 0.1, top - 0.6)) F.b(x - 0.09, x + 0.09, 0, top - 0.5, 0, 0.065, Mat.Plank, 1 | 4); } }
  F.b(a, b, top - 0.52, top - 0.08, 0, 0.13, kura ? Mat.Frame : Mat.Plank, 1 | 16 | 32);
  if (!kura) for (let x = a + 0.25; x < b; x += 0.5) F.b(x - 0.04, x + 0.04, top - 0.16, top - 0.06, 0.13, 0.36, Mat.Plank, 1);
}

/** Agra: bazaar houses of red sandstone lined in marble, shops under cusped arches and a stone eave; limewashed ones between, with bays of stone */
function agra(kind: Kind, c: Ctx, start: number): void {
  const { F, a, b, top } = c, R = F.R, len = b - a, two = top > 5.6, { f, g } = F, lime = kind === 'kothi', LINE = lime ? Mat.Stone : Mat.Frame;
  F.b(a, b, 0, 0.42, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55); F.b(a, b, 0.42, 0.47, 0, 0.035, Mat.Frame, 1 | 16 | 32);
  const panel = (s: number, w: number, y: number, h: number, mat: number) => { F.flat(s - w / 2, s + w / 2, y, y + h, 0.016, mat, 1, true); F.take(s - w / 2, s + w / 2, y, y + h); };
  const jali = (s: number, y: number, w: number, h: number) => { panel(s, w, y, h, Mat.Vent); F.b(s - w / 2 - 0.06, s + w / 2 + 0.06, y - 0.09, y, 0, 0.13, LINE); };
  const door = (s: number) => {
    const w = 1.25; F.door(s, w, 1.85, { kind: 'studs', arch: w * 0.42, trim: LINE, trimW: 0.15, D: 0.28 });
    for (const sg of [-1, 1]) { const x = s + sg * (w / 2 + 0.72); if (c.ok(x - 0.5, x + 0.5, 0.6, 2.4, 0.1) && x - 0.5 > a + 0.1 && x + 0.5 < b - 0.1) panel(x, 0.94, 0.66, 0.94, Mat.Hazard); }
    return w + 2.2;
  };
  let cloth = R() < 0.4;
  ground(c, {
    roles: kind === 'katra' || kind === 'karkhana' ? ['stall', 'stall', 'stall', 'door'] : kind === 'kothi' ? ['win', 'door', 'stall'] : ['niche', 'door', 'win'].map((r) => (r === 'niche' ? 'win' : r)) as Role[],
    pitch: kind === 'katra' ? 3.0 : 3.3, shopW: 2.5, winW: 1.3, door,
    shop: (s0, s1) => { const look = c.name(); F.stall(s0, s1, { wood: [Mat.Door, Mat.Plank, Mat.Shutter][(look.turn ?? 0) % 3], name: look, cloth: cloth && !two && c.ok(s0 - 0.2, s1 + 0.2, 2.4, 3.5, 1.1) }); cloth = !cloth; },
    win: (s) => (kind === 'sangin' ? (R() < 0.5 ? panel(s, 1.4, 0.66, 1.4, Mat.Hazard) : jali(s, 0.8, 1.45, 1.6)) : F.win(s, 1.1, 0.8, 1.35, { arch: 0.36, trim: LINE, trimW: 0.12, grille: 'lattice', depth: 0.2, frame: Mat.Plank })),
  }, start);
  F.flat(a + 0.02, b - 0.02, 2.93, 2.99, 0.014, LINE);
  if (two) {
    if (c.ok(a + 0.1, b - 0.1, 3.05, 3.7, 0.9) && len > 1.6) chhajja(g, f, a + 0.02, b - 0.02, 3.62, 0.8, Mat.Stone, true); else F.cornice(a, b, 3.4, 0.16, 0.12, Mat.Stone);
    F.b(a, b, 3.66, 3.76, 0, 0.05, LINE, 1 | 16 | 32);
    upper(c, 4.25, 2.7, 1.55, lime ? 2.6 : 2.2, 0.75, (s, y, fl, i) => {
      if (lime && (i + fl) % 2 === start % 2 && c.ok(s - 1.0, s + 1.0, y - 0.6, y + 2.6, 0.95) && y + 2.3 < top + 0.4) { jharokha(g, f, s, y + 0.1, 1.55, 1.35, 0.62, Mat.Stone, { top: 'dome' }); c.anchor('balcony', s, y); F.take(s - 1.0, s + 1.0, y - 0.6, y + 2.4); }
      else if (kind === 'sangin' && (i + fl) % 2) { blindArch(g, f, s, y, 1.4, y + 0.95, y + 1.5, 0.014, Mat.Stone, 0.6, 0.08, 7); F.take(s - 0.8, s + 0.8, y, y + 1.6); }
      else if (lime) F.win(s, y, 0.85, 1.45, { arch: 0.38, trim: LINE, trimW: 0.12, depth: 0.2, frame: Mat.Plank, shutters: R() < 0.5 ? 'ajar' : 'none' });
      else jali(s, y, 1.35, 1.5);
    }, 0.72);
  }
  // a band of stars under the parapet of the stone houses, a stone moulding on the others
  F.cornice(a, b, top - 0.42, 0.14, 0.12, LINE);
  if (!lime && two && len > 1.2) { const n = Math.max(1, Math.round(len / 0.44)), w = len / n; for (let k = 0; k < n; k++) g.quad(f.p(a + w * k, top - 0.92, 0.014), f.p(a + w * (k + 1), top - 0.92, 0.014), f.p(a + w * (k + 1), top - 0.48, 0.014), f.p(a + w * k, top - 0.48, 0.014), f.dir(0, 0, 1), Mat.Solar, [[k * 0.5, 0], [k * 0.5 + 0.5, 0], [k * 0.5 + 0.5, 0.5], [k * 0.5, 0.5]]); F.flat(a, b, top - 0.98, top - 0.92, 0.014, Mat.Frame); }
  else F.flat(a, b, top - 0.72, top - 0.66, 0.014, LINE);
  for (const [x, on] of [[a + 0.09, c.cornerA], [b - 0.09, c.cornerB]] as const) if (on) F.flat(x - 0.04, x + 0.04, 0.5, top - 0.45, 0.014, LINE);
}

/** Jaipur: rose lime with every edge lined in white, shops in a row under a long stone eave, lattice windows and domed bays above */
function pink(kind: Kind, c: Ctx, start: number): void {
  const { F, a, b, top } = c, R = F.R, len = b - a, two = top > 5.6, { f, g } = F;
  F.b(a, b, 0, 0.42, 0, 0.05, Mat.Stone, 1 | 4 | 16 | 32, false, 0.55);
  const flowers = (s: number, w = 1.3, y = 0.62, h = 1.75) => { F.flat(s - w / 2, s + w / 2, y, y + h, 0.016, Mat.Hazard, 1, true); F.take(s - w / 2, s + w / 2, y, y + h); };
  const lattice = (s: number, y: number, w: number, h: number) => { F.flat(s - w / 2, s + w / 2, y, y + h, 0.016, Mat.Vent, 1, true); F.b(s - w / 2 - 0.06, s + w / 2 + 0.06, y - 0.09, y, 0, 0.13, Mat.Frame); F.take(s - w / 2 - 0.1, s + w / 2 + 0.1, y - 0.1, y + h); };
  const door = (s: number) => {
    const w = kind === 'pol' ? 1.7 : 1.2;
    F.door(s, w, 1.85, { kind: 'studs', arch: w * 0.42, trim: Mat.Frame, trimW: 0.16, D: 0.28 });
    if (kind === 'pol' || kind === 'haveli') for (const sg of [-1, 1]) { const x = s + sg * (w / 2 + 0.72); if (c.ok(x - 0.5, x + 0.5, 0.6, 2.4, 0.1) && x - 0.5 > a + 0.1 && x + 0.5 < b - 0.1) flowers(x, 0.92, 0.6, 1.5); }
    return kind === 'pol' || kind === 'haveli' ? w + 2.2 : w + 0.4;
  };
  let cloth = R() < 0.5;
  ground(c, {
    roles: kind === 'dukan' ? ['stall', 'stall', 'door', 'stall'] : kind === 'jharokha' ? ['win', 'door', 'stall'] : kind === 'pol' ? ['win', 'door'] : ['door', 'win', 'win'],
    pitch: kind === 'dukan' ? 3.0 : kind === 'pol' ? 4.2 : 3.2, shopW: 2.5, winW: 1.3, door,
    shop: (s0, s1) => { const look = c.name(); F.stall(s0, s1, { wood: [Mat.Shutter, Mat.Door, Mat.Plank][(look.turn ?? 0) % 3], name: look, cloth: cloth && !two && c.ok(s0 - 0.2, s1 + 0.2, 2.4, 3.5, 1.1) }); cloth = !cloth; },
    win: (s) => (kind === 'pol' || (kind === 'haveli' && R() < 0.5) ? flowers(s) : F.win(s, 1.1, 0.78, 1.35, { arch: 0.36, trim: Mat.Frame, trimW: 0.12, grille: 'lattice', depth: 0.2, frame: Mat.Plank })),
  }, start);
  // the white line over the shops and the long eave that shades them
  F.flat(a + 0.02, b - 0.02, 2.93, 2.99, 0.014, Mat.Frame);
  if (two) {
    if (c.ok(a + 0.1, b - 0.1, 3.05, 3.7, 0.8) && len > 1.6) chhajja(g, f, a + 0.02, b - 0.02, 3.62, 0.72, Mat.Stone, true); else F.cornice(a, b, 3.4, 0.16, 0.12, Mat.Stone);
    F.b(a, b, 3.66, 3.76, 0, 0.05, Mat.Frame, 1 | 16 | 32);
    const pitch = kind === 'jharokha' ? 2.5 : kind === 'dukan' ? 2.1 : 2.7;
    upper(c, 4.25, 2.7, 1.55, pitch, 0.75, (s, y, fl, i, n) => {
      const bay = kind === 'jharokha' ? (i + fl) % 2 === start % 2 : kind === 'haveli' ? (n % 2 ? i === n >> 1 : i === n >> 1 || i === (n >> 1) - 1) && fl === 0 : false;
      if (bay && c.ok(s - 1.0, s + 1.0, y - 0.6, y + 2.6, 0.95) && y + 2.3 < top + 0.4) { jharokha(g, f, s, y + 0.1, 1.55, 1.35, 0.62, F.wall, { top: 'dome' }); c.anchor('balcony', s, y); F.take(s - 1.0, s + 1.0, y - 0.6, y + 2.4); }
      else if (kind === 'pol' || (kind === 'haveli' && fl === 0)) F.win(s, y, 0.8, 1.45, { arch: 0.38, trim: Mat.Frame, trimW: 0.12, depth: 0.2, frame: Mat.Plank, shutters: R() < 0.4 ? 'ajar' : 'none' });
      else lattice(s, y, kind === 'dukan' ? 1.25 : 1.35, 1.5);
    }, 0.72);
  }
  // white mouldings under the parapet, and corner lines all the way up
  F.cornice(a, b, top - 0.42, 0.14, 0.12, Mat.Frame); F.flat(a, b, top - 0.72, top - 0.66, 0.014, Mat.Frame);
  if (two) { const n = Math.max(2, Math.round(len / 0.5)), w = len / n, y = top - 0.62; for (let k = 0; k < n; k++) { const s = a + w * (k + 0.5); g.tri(f.p(s - w * 0.3, y, 0.014), f.p(s + w * 0.3, y, 0.014), f.p(s, y + 0.17, 0.014), f.dir(0, 0, 1), Mat.Frame, [[0, 0], [0.1, 0], [0.05, 0.1]]); } }
  for (const [x, on] of [[a + 0.09, c.cornerA], [b - 0.09, c.cornerB]] as const) if (on) F.flat(x - 0.04, x + 0.04, 0.5, top - 0.45, 0.014, Mat.Frame);
}

/** a paper lantern: a round body of ribbed paper between two dark hoops, a painted band and a tassel under it */
export function paperLantern(g: Geo, f: Frame, s: number, y: number, d: number, r: number, h: number): void {
  const n = 12, ring = (a: number, q: number, v: number) => f.p(s + Math.cos(a) * q, y + v, d + Math.sin(a) * q);
  // the paper bellies out, pinched a little at every hoop of bamboo
  const rows: [number, number, number][] = [], m = 5;
  for (let k = 0; k <= m; k++) { const t = k / m, q = r * (0.66 + 0.34 * Math.sin(Math.PI * (0.12 + t * 0.76))); rows.push([q * 0.95, h * (0.07 + 0.86 * t), 0.62]); if (k < m) { const u = (k + 0.5) / m; rows.push([r * (0.68 + 0.34 * Math.sin(Math.PI * (0.12 + u * 0.76))), h * (0.07 + 0.86 * u), 1]); } }
  const wrap = (r0: number, y0: number, a0: number, r1: number, y1: number, a1: number, mat: number) => {
    for (let i = 0; i < n; i++) {
      const p = (Math.PI * 2 * i) / n, q = (Math.PI * 2 * (i + 1)) / n, c = (p + q) / 2, up = (r0 - r1) / Math.max(0.02, y1 - y0);
      g.quad(ring(q, r0, y0), ring(p, r0, y0), ring(p, r1, y1), ring(q, r1, y1), f.dir(Math.cos(c), up, Math.sin(c)), mat, [[i * 0.05, y0], [i * 0.05 + 0.05, y0], [i * 0.05 + 0.05, y1], [i * 0.05, y1]], [a0, a0, a1, a1]);
    }
  };
  for (let k = 0; k + 1 < rows.length; k++) wrap(rows[k][0], rows[k][1], rows[k][2], rows[k + 1][0], rows[k + 1][1], rows[k + 1][2], Mat.Lamp);
  for (const [v0, v1] of [[0, 0.075], [0.925, 1]]) { wrap(r * 0.62, h * v0, 0.8, r * 0.62, h * v1, 1, Mat.Bark); g.quad(ring(-2.36, r * 0.86, h * (v0 ? 1 : 0)), ring(-0.79, r * 0.86, h * (v0 ? 1 : 0)), ring(0.79, r * 0.86, h * (v0 ? 1 : 0)), ring(2.36, r * 0.86, h * (v0 ? 1 : 0)), [0, v0 ? 1 : -1, 0], Mat.Bark, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]); }
  f.box(g, s - 0.02, s + 0.02, y - 0.15, y, d - 0.02, d + 0.02, Mat.Awning, {});
}
