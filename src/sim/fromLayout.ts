// Builds a playable map from a top-down layout (src/sim/layouts.ts):
//  - every cell inside the outer wall that isn't open street becomes a town
//    block, merged into building-sized boxes with their own heights;
//  - cover, platforms, stairs, windows and roofs go in as drawn;
//  - the bot nav graph is generated on the walkable floor (named points from the
//    layout plus points spread over the streets), with edges only where a body
//    fits all the way along. The nav unit test walks every edge with the real
//    movement code, so a bad edge fails the build.

import { Mat, MapBuilder, RANGE_DUMMIES, SHELL_ARENA, inRects, type MapDef, type MapLook, type NavNodeDef, type Rect } from './mapTypes';
import { DECK_T, bellPosts, blockers, chakraPosts, dalanPillars, landmarkFeet, ramPillars, samratShape, samratStone, toriiPosts, type LandmarkDef, type Layout } from './layouts';

/** Inside face of the outer wall and the range divider: the part a layout fills. */
const BX0 = -40, BX1 = 40, BZ0 = -71.5, BZ1 = 47.5;
/** The doorway from attacker spawn into the practice range. */
const RANGE_DOOR: Rect = [-2, 46, 2, BZ1];

export interface Building { x0: number; z0: number; x1: number; z1: number; h: number; tone: number; }

/** What the render needs to dress a layout map. */
export interface LayoutGeom {
  layout: Layout;
  buildings: readonly Building[];
  /** height of the town block at a point (0 in the streets) */
  heightAt(x: number, z: number): number;
}

const ROOF_Y = 4.2, ROOF_T = 0.3;
const CANOPY_Y = 5.6;
/** the bell of a bell house: its lip (above head height) and the top of its crown */
export const BELL_LIP = 2.35, BELL_TOP = 4.1;

/** a stupa's plinth steps (inset, bottom, top), the dome's square core and heights */
export function stupaTiers(m: LandmarkDef): { steps: [number, number, number][]; base: number; core: number; dome: number; coreTop: number; domeTop: number } {
  const half = Math.min(m.r[2] - m.r[0], m.r[3] - m.r[1]) / 2;
  const steps: [number, number, number][] = [[0, 0, 1.0], [0.9, 1.0, 2.0], [1.7, 2.0, 3.0]];
  const base = 3.0, dome = half - 2.2;
  // the dome swells out from the plinth; its square core box stays inside it
  return { steps, base, dome, core: dome * 0.6, coreTop: base + dome * 0.7, domeTop: base + dome * 0.96 };
}

/** a lighthouse tower's radius at its foot */
export const lighthouseRadius = (m: LandmarkDef): number => Math.min(m.r[2] - m.r[0], m.r[3] - m.r[1]) / 2 - 0.45;

/** the radius of a bell house's bell at its lip */
export const bellRadius = (m: LandmarkDef): number => Math.min(m.r[2] - m.r[0], m.r[3] - m.r[1]) * 0.2;

export const BRIDGE_Y = 4.6;

function hash2(a: number, b: number, s: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const HEIGHTS = [5.8, 6.6, 7.4, 8.2, 9.2];

// ---------------------------------------------------------------- buildings

function townBlocks(L: Layout, seed: number): { buildings: Building[]; solidAt: (x: number, z: number) => boolean } {
  const G = 0.5;
  const NX = Math.round((BX1 - BX0) / G), NZ = Math.round((BZ1 - BZ0) / G);
  const open = [...L.open, RANGE_DOOR];
  const solid = new Uint8Array(NX * NZ);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = BX0 + (i + 0.5) * G, z = BZ0 + (j + 0.5) * G;
    const s = (!inRects(open, x, z) || inRects(L.solid, x, z)) && !inRects(L.window, x, z);
    solid[i * NZ + j] = s ? 1 : 0;
  }
  const solidAt = (x: number, z: number): boolean => {
    const i = Math.floor((x - BX0) / G), j = Math.floor((z - BZ0) / G);
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return true;
    return solid[i * NZ + j] === 1;
  };
  // greedy merge into rectangles no longer than CAP cells a side, so long frontages break into houses
  const CAP = 28;
  const used = new Uint8Array(NX * NZ);
  const free = (i: number, j: number) => solid[i * NZ + j] === 1 && used[i * NZ + j] === 0;
  const buildings: Building[] = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    if (!free(i, j)) continue;
    let w = 1;
    while (i + w < NX && w < CAP && free(i + w, j)) w++;
    let d = 1;
    grow: while (j + d < NZ && d < CAP) {
      for (let k = 0; k < w; k++) if (!free(i + k, j + d)) break grow;
      d++;
    }
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) used[(i + a) * NZ + j + b] = 1;
    const x0 = BX0 + i * G, z0 = BZ0 + j * G, x1 = x0 + w * G, z1 = z0 + d * G;
    // half-metre strips against the outer wall add nothing the wall doesn't already do
    const thin = Math.min(x1 - x0, z1 - z0) < 0.9;
    const edge = x0 <= BX0 || x1 >= BX1 || z0 <= BZ0 || z1 >= BZ1;
    if (thin && edge) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let h = HEIGHTS[Math.floor(hash2(Math.floor(cx / 9), Math.floor(cz / 9), seed) * HEIGHTS.length)];
    // a map can lift or lower whole quarters: tall backdrops behind sites, low houses round a landmark
    const rz = (L.rise ?? []).find((r) => cx > r[0] && cx < r[2] && cz > r[1] && cz < r[3]);
    if (rz) h = rz[4] + (hash2(Math.floor(cx / 5), Math.floor(cz / 5), seed + 3) - 0.5) * 1.6;
    buildings.push({ x0, z0, x1, z1, h, tone: 0 });
  }
  return { buildings, solidAt };
}

// ---------------------------------------------------------------- nav

interface NavOut { nodes: NavNodeDef[]; edges: [string, string][]; level: number[] }

function generateNav(L: Layout): NavOut {
  const G = 0.25;
  const NX = Math.round((BX1 - BX0) / G), NZ = Math.round((BZ1 - BZ0) / G);
  const CLEAR = 0.6;
  const idx = (x: number, z: number) => {
    const i = Math.floor((x - BX0) / G), j = Math.floor((z - BZ0) / G);
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : i * NZ + j;
  };
  const covers: Rect[] = blockers(L).map((c) => [c[0], c[1], c[2], c[3]] as const);
  const plats = L.plat.map((p) => p.r);
  // decks leave the ground under them walkable
  const solidPlats = L.plat.filter((p) => !p.deck).map((p) => p.r);
  // ground level: open floor minus everything standing on it
  const walk = new Uint8Array(NX * NZ);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = BX0 + (i + 0.5) * G, z = BZ0 + (j + 0.5) * G;
    const ok = inRects(L.open, x, z) && !inRects(L.solid, x, z) && !inRects(covers, x, z) &&
      !inRects(solidPlats, x, z) && !inRects(L.stairs, x, z) && !inRects(L.stairsSouth ?? [], x, z) && !inRects(L.window, x, z);
    walk[i * NZ + j] = ok ? 1 : 0;
  }
  // chamfer distance (metres) to the nearest blocked cell
  const dist = new Float32Array(NX * NZ);
  const BIG = 1e6;
  for (let k = 0; k < dist.length; k++) dist[k] = walk[k] ? BIG : 0;
  const D1 = G, D2 = G * Math.SQRT2;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : dist[i * NZ + j]);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const k = i * NZ + j;
    if (!dist[k]) continue;
    dist[k] = Math.min(dist[k], at(i - 1, j) + D1, at(i, j - 1) + D1, at(i - 1, j - 1) + D2, at(i - 1, j + 1) + D2);
  }
  for (let i = NX - 1; i >= 0; i--) for (let j = NZ - 1; j >= 0; j--) {
    const k = i * NZ + j;
    if (!dist[k]) continue;
    dist[k] = Math.min(dist[k], at(i + 1, j) + D1, at(i, j + 1) + D1, at(i + 1, j + 1) + D2, at(i + 1, j - 1) + D2);
  }
  // a cell centre's distance to the nearest blocked cell centre; the obstacle edge is half a cell nearer
  const clearance = (x: number, z: number, level: number): number => {
    if (level === 0) { const k = idx(x, z); return k < 0 ? 0 : dist[k] - G / 2; }
    const r = plats[level - 1];
    if (!(x > r[0] && x < r[2] && z > r[1] && z < r[3]) || inRects(platCovers[level - 1], x, z)) return 0;
    let c = Math.min(x - r[0], r[2] - x, z - r[1], r[3] - z);
    // crates standing on the platform
    for (const q of platCovers[level - 1]) c = Math.min(c, Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3])));
    return c;
  };
  // things standing on a platform: covers taller than it (a deck's pillars underneath don't count)
  const allCovers = blockers(L);
  // (and solid blocks standing on it, like a chapel in the middle of a terrace)
  const tallSolids = L.solid.map((r) => [r[0], r[1], r[2], r[3], 99] as const);
  const platCovers: Rect[][] = L.plat.map((p) => [...allCovers, ...tallSolids].filter((q) => q[4] > p.h && q[0] < p.r[2] && q[2] > p.r[0] && q[1] < p.r[3] && q[3] > p.r[1]).map((q) => [q[0], q[1], q[2], q[3]] as const));
  const onDeck = new Set(L.deckNodes ?? []);
  const levelOf = (x: number, z: number, name = '') => {
    const p = L.plat.findIndex((q) => (!q.deck || onDeck.has(name)) && x > q.r[0] && x < q.r[2] && z > q.r[1] && z < q.r[3]);
    return p + 1;
  };

  const nodes: NavNodeDef[] = [];
  const level: number[] = [];
  const snap = (n: NavNodeDef, lv: number): NavNodeDef => {
    if (clearance(n.x, n.z, lv) >= CLEAR) return n;
    let best: [number, number] | null = null, bd = Infinity;
    for (let dx = -3; dx <= 3; dx += G) for (let dz = -3; dz <= 3; dz += G) {
      const x = n.x + dx, z = n.z + dz;
      if (clearance(x, z, lv) < CLEAR + 0.05) continue;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = [x, z]; }
    }
    if (!best) throw new Error(`${L.id}: nav point ${n.name} has no clear floor within 3 m`);
    return { ...n, x: best[0], z: best[1] };
  };
  const add = (n: NavNodeDef, lv: number) => { nodes.push(snap(n, lv)); level.push(lv); };
  for (const n of L.nodes) add(n, levelOf(n.x, n.z, n.name));

  // stairs: a point at the foot, one on the platform above, and the edge between
  const stairEdges: [string, string][] = [];
  L.stairs.forEach((s, k) => {
    const cx = (s[0] + s[2]) / 2;
    const p = plats.findIndex((r) => Math.abs(r[3] - s[1]) < 0.01 && r[0] <= s[0] && r[2] >= s[2]);
    if (p < 0) throw new Error(`${L.id}: stairs ${k} lead to no platform`);
    add({ name: `ST${k}F`, x: cx, z: s[3] + 0.9 }, 0);
    add({ name: `ST${k}T`, x: cx, z: s[1] - 0.9 }, p + 1);
    stairEdges.push([`ST${k}F`, `ST${k}T`]);
  });
  (L.stairsSouth ?? []).forEach((s, j) => {
    const k = L.stairs.length + j, cx = (s[0] + s[2]) / 2;
    const p = plats.findIndex((r) => Math.abs(r[1] - s[3]) < 0.01 && r[0] <= s[0] && r[2] >= s[2]);
    if (p < 0) throw new Error(`${L.id}: south stairs ${j} lead to no platform`);
    add({ name: `ST${k}F`, x: cx, z: s[1] - 0.9 }, 0);
    add({ name: `ST${k}T`, x: cx, z: s[3] + 0.9 }, p + 1);
    stairEdges.push([`ST${k}F`, `ST${k}T`]);
  });

  // spread points over every level, widest spots first, at least SP apart
  const SP = 5;
  const tooClose = (x: number, z: number, lv: number) => nodes.some((n, i) => level[i] === lv && (n.x - x) ** 2 + (n.z - z) ** 2 < SP * SP);
  for (let lv = 0; lv <= plats.length; lv++) {
    const cand: [number, number, number][] = [];
    for (let i = 0; i < NX; i += 2) for (let j = 0; j < NZ; j += 2) {
      const x = BX0 + (i + 0.5) * G, z = BZ0 + (j + 0.5) * G;
      const c = clearance(x, z, lv);
      if (c >= CLEAR + 0.1) cand.push([c, x, z]);
    }
    cand.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    let g = 0;
    for (const [, x, z] of cand) {
      if (tooClose(x, z, lv)) continue;
      nodes.push({ name: `g${lv}_${g++}`, x, z }); level.push(lv);
    }
  }

  // edges: straight lines with clearance all the way, shortest first
  const n = nodes.length;
  const lineClear = (ax: number, az: number, bx: number, bz: number, lv: number): boolean => {
    const len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 0.12));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (clearance(ax + (bx - ax) * t, az + (bz - az) * t, lv) < CLEAR) return false;
    }
    return true;
  };
  const segClear = (a: number, b: number): boolean =>
    level[a] === level[b] && lineClear(nodes[a].x, nodes[a].z, nodes[b].x, nodes[b].z, level[a]);
  const MAXLEN = 12, MAXDEG = 7;
  const pairs: [number, number, number][] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (level[a] !== level[b]) continue;
    const d = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    if (d <= MAXLEN) pairs.push([d, a, b]);
  }
  pairs.sort((p, q) => p[0] - q[0]);
  const deg: number[] = new Array(n).fill(0);
  const deg2 = deg;
  const adj = new Set<number>();
  const key = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  const nearOther = (a: number, b: number): boolean => {
    const ax = nodes[a].x, az = nodes[a].z, dx = nodes[b].x - ax, dz = nodes[b].z - az, L2 = dx * dx + dz * dz;
    for (let k = 0; k < n; k++) {
      if (k === a || k === b || level[k] !== level[a]) continue;
      const t = ((nodes[k].x - ax) * dx + (nodes[k].z - az) * dz) / L2;
      if (t < 0.1 || t > 0.9) continue;
      const px = ax + dx * t - nodes[k].x, pz = az + dz * t - nodes[k].z;
      if (px * px + pz * pz < 1.8 * 1.8) return true;
    }
    return false;
  };
  const edges: [number, number][] = [];
  const link = (a: number, b: number) => { edges.push([a, b]); adj.add(key(a, b)); deg[a]++; deg[b]++; };
  const byName = new Map(nodes.map((d, i) => [d.name, i]));
  for (const [a, b] of stairEdges) link(byName.get(a)!, byName.get(b)!);
  for (const [, a, b] of pairs) {
    if (deg[a] >= MAXDEG || deg[b] >= MAXDEG || adj.has(key(a, b))) continue;
    if (nearOther(a, b) || !segClear(a, b)) continue;
    link(a, b);
  }
  // join any pieces the pruning left apart with the shortest clear edge
  for (let guard = 0; guard < 50; guard++) {
    const comp = new Int32Array(nodes.length).fill(-1);
    let c = 0;
    for (let s = 0; s < nodes.length; s++) {
      if (comp[s] >= 0) continue;
      const st = [s]; comp[s] = c;
      while (st.length) {
        const v = st.pop()!;
        for (const [a, b] of edges) {
          const w = a === v ? b : b === v ? a : -1;
          if (w >= 0 && comp[w] < 0) { comp[w] = c; st.push(w); }
        }
      }
      c++;
    }
    if (c === 1) break;
    let joined = false;
    for (const [, a, b] of pairs) {
      if (comp[a] === comp[b] || deg[a] >= 8 || deg[b] >= 8 || !segClear(a, b)) continue;
      link(a, b); joined = true; break;
    }
    // no straight line: put a point at a corner both can see
    if (!joined) for (const [, a, b] of pairs) {
      if (comp[a] === comp[b] || deg[a] >= 8 || deg[b] >= 8) continue;
      const lv = level[a], A = nodes[a], B = nodes[b];
      let best: [number, number] | null = null, bc = -1;
      for (let x = Math.min(A.x, B.x) - 4; x <= Math.max(A.x, B.x) + 4; x += 0.5) {
        for (let z = Math.min(A.z, B.z) - 4; z <= Math.max(A.z, B.z) + 4; z += 0.5) {
          const c = clearance(x, z, lv);
          if (c < CLEAR + 0.1 || c <= bc) continue;
          if (lineClear(A.x, A.z, x, z, lv) && lineClear(x, z, B.x, B.z, lv)) { best = [x, z]; bc = c; }
        }
      }
      if (!best) continue;
      nodes.push({ name: `j${guard}`, x: best[0], z: best[1] }); level.push(lv);
      const k = nodes.length - 1;
      deg2.push(0);
      link(a, k); link(k, b); joined = true; break;
    }
    if (!joined) {
      const where = Array.from({ length: c }, (_, k) => { const i = comp.indexOf(k); return `${nodes[i].name}@${nodes[i].x.toFixed(1)},${nodes[i].z.toFixed(1)} L${level[i]}`; });
      throw new Error(`${L.id}: nav graph falls apart into ${c} pieces: ${where.join('; ')}`);
    }
  }
  // every point's height, so a point under a deck stands on the ground and one on top on the deck
  const withY = nodes.map((d, i) => ({ ...d, y: level[i] ? L.plat[level[i] - 1].h : 0 }));
  return { nodes: withY, edges: edges.map(([a, b]) => [nodes[a].name, nodes[b].name]), level };
}

/** Shortest route between two named points, as x, z pairs (for the benchmark run). */
function route(nav: NavOut, names: readonly string[]): number[] {
  const n = nav.nodes.length, id = new Map(nav.nodes.map((d, i) => [d.name, i]));
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of nav.edges) { nb[id.get(a)!].push(id.get(b)!); nb[id.get(b)!].push(id.get(a)!); }
  const out: number[] = [];
  for (let s = 0; s + 1 < names.length; s++) {
    const src = id.get(names[s])!, dst = id.get(names[s + 1])!;
    const d = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    d[src] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || d[i] < d[u])) u = i;
      if (u < 0 || d[u] === Infinity || u === dst) break;
      done[u] = 1;
      for (const v of nb[u]) {
        if (nav.level[v] !== 0) continue; // the benchmark stays on the ground
        const w = d[u] + Math.hypot(nav.nodes[u].x - nav.nodes[v].x, nav.nodes[u].z - nav.nodes[v].z);
        if (w < d[v]) { d[v] = w; prev[v] = u; }
      }
    }
    const leg: number[] = [];
    for (let v = dst; v >= 0; v = prev[v]) leg.push(v);
    leg.reverse();
    for (let k = s === 0 ? 0 : 1; k < leg.length; k++) out.push(nav.nodes[leg[k]].x, nav.nodes[leg[k]].z);
  }
  return out;
}

// ---------------------------------------------------------------- map

export function buildMap(L: Layout, look: MapLook, seed: number): MapDef & { geom: LayoutGeom } {
  const b = new MapBuilder();
  b.shell(L.northGate);
  const { buildings, solidAt } = townBlocks(L, seed);
  // each house its own paint: a hashed colour that differs from the houses it touches
  const touch = (a: Building, c: Building) => a.x0 <= c.x1 + 0.01 && c.x0 <= a.x1 + 0.01 && a.z0 <= c.z1 + 0.01 && c.z0 <= a.z1 + 0.01;
  const nTones = Math.max(1, look.palette.length);
  buildings.forEach((h, i) => {
    const taken = new Set(buildings.slice(0, i).filter((o) => touch(o, h)).map((o) => o.tone));
    let t = Math.floor(hash2(Math.round(h.x0 * 2), Math.round(h.z0 * 2), seed + 7) * nTones);
    for (let k = 0; k < nTones && taken.has(t); k++) t = (t + 3) % nTones;
    h.tone = t;
  });
  for (const h of buildings) { b.rect(h.x0, h.z0, h.x1, h.z1, h.h, Mat.Wall); b.boxes[b.boxes.length - 1].tone = h.tone; }
  const heightAt = (x: number, z: number): number => {
    for (const h of buildings) if (x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1) return h.h;
    return solidAt(x, z) ? 8 : 0;
  };
  // windows: a sill you can't climb over and a lintel you can't duck under
  for (const w of L.window) {
    const cx = (w[0] + w[2]) / 2, cz = (w[1] + w[3]) / 2;
    const top = Math.max(heightAt(w[0] - 0.25, cz), heightAt(w[2] + 0.25, cz), heightAt(cx, w[1] - 0.25), heightAt(cx, w[3] + 0.25), 5.8);
    b.rect(w[0], w[1], w[2], w[3], 1.1, Mat.Wall);
    b.rect(w[0], w[1], w[2], w[3], top - 2.0, Mat.Wall, 2.0);
  }
  for (const c of L.cover) {
    const h = c[4];
    b.rect(c[0], c[1], c[2], c[3], h, h < 1.6 ? Mat.Cover : h >= 3 ? Mat.Trim : Mat.Stone);
  }
  // landmarks: their footprints block like cover; the render dresses them
  for (const m of L.landmarks ?? []) {
    const [x0, z0, x1, z1] = m.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (m.kind === 'fountain') {
      b.rect(x0, z0, x1, z1, m.h, Mat.Stone);                     // the basin
      b.rect(cx - 0.6, cz - 0.6, cx + 0.6, cz + 0.6, 3.0, Mat.Stone); // the column in the middle
    } else if (m.kind === 'clocktower') b.rect(x0, z0, x1, z1, m.h, Mat.Stone);
    else if (m.kind === 'billboard') {
      for (const f of landmarkFeet(m)) b.rect(f[0], f[1], f[2], f[3], m.h - 3.6, Mat.Metal);
      b.rect(x0, z0, x1, z1, 3.6, Mat.Metal, m.h - 3.6);                // the board itself, high overhead
    }
    else if (m.kind === 'stupa') {
      // a stepped white plinth (drawn as it is), then a dome and a gilded spire (dressed)
      const t = stupaTiers(m);
      t.steps.forEach(([i, y0, y1]) => b.rect(x0 + i, z0 + i, x1 - i, z1 - i, y1 - y0, Mat.Stone, y0));
      b.hidden(cx - t.core, cz - t.core, cx + t.core, cz + t.core, t.coreTop - t.base, t.base);
      b.hidden(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, m.h - t.coreTop, t.coreTop);
    } else if (m.kind === 'bellhouse') {
      // four timber posts; the bell hangs between them above head height
      for (const p of bellPosts(m)) b.rect(p[0], p[1], p[2], p[3], m.h - 0.6, Mat.Plank);
      const r = bellRadius(m) * 0.6;
      b.hidden(cx - r, cz - r, cx + r, cz + r, BELL_TOP - BELL_LIP, BELL_LIP);
    } else if (m.kind === 'lighthouse') {
      // a stone plinth (drawn as it is), then a round tower and its lantern (dressed)
      const r = lighthouseRadius(m);
      b.rect(x0, z0, x1, z1, 1.0, Mat.Stone);
      b.hidden(cx - r * 0.66, cz - r * 0.66, cx + r * 0.66, cz + r * 0.66, m.h - 1.0, 1.0);
    } else if (m.kind === 'cannon') {
      // a cannon on its carriage: waist-high cover (all dressed)
      b.hidden(x0, z0, x1, z1, m.h);
    } else if (m.kind === 'sakura') {
      // a stone mound (drawn as it is) with the tree's trunk rising from it (dressed)
      b.rect(x0, z0, x1, z1, m.h, Mat.Stone);
      b.hidden(cx - 0.55, cz - 0.55, cx + 0.55, cz + 0.55, 4.2, m.h);
    } else if (m.kind === 'torii') {
      // two round posts (dressed); the lintels pass high overhead
      for (const p of toriiPosts(m)) b.hidden(p[0], p[1], p[2], p[3], m.h - 0.6);
    } else if (m.kind === 'samrat') {
      // the wall climbs in slices under its slanting edge; the masonry of the dials either side (all dressed)
      const S = samratShape(m), n = 9;
      for (let k = 0; k < n; k++) { const a = z0 + ((z1 - z0) * k) / n, e = z0 + ((z1 - z0) * (k + 1)) / n; b.hidden(x0, a, x1, e, (S.foot - (a + e) / 2) * S.slope); }
      for (const f of samratStone(m)) b.hidden(f[0], f[1], f[2], f[3], f[4] - f[5], f[5]);
    } else if (m.kind === 'ramyantra') {
      for (const p of ramPillars(m)) b.hidden(p[0], p[1], p[2], p[3], m.h);
    } else if (m.kind === 'chakra') {
      for (const p of chakraPosts(m)) b.hidden(p[0], p[1], p[2], p[3], m.h);
    } else if (m.kind === 'rashi') {
      // a wedge climbing north, in three steps
      for (let k = 0; k < 3; k++) b.hidden(x0, z0 + ((z1 - z0) * k) / 3, x1, z0 + ((z1 - z0) * (k + 1)) / 3, m.h * (1 - k * 0.27));
    } else if (m.kind === 'bowl') {
      b.hidden(x0, z0, x1, z1, m.h);
    } else if (m.kind === 'rickshaw') {
      // a low nose, then the cabin
      const zm = z0 + (z1 - z0) * 0.72; b.hidden(x0, z0, x1, zm, m.h); b.hidden(x0, zm, x1, z1, 1.05);
    } else if (m.kind === 'dalan') {
      for (const p of dalanPillars(m)) b.hidden(p[0], p[1], p[2], p[3], m.h);
    } else if (m.kind === 'parda') {
      b.hidden(x0, z0, x1, z1, m.h);
    } else if (m.kind === 'tonga') {
      b.hidden(x0, z0, x1, z1, m.h);
    } else if (m.kind === 'pagoda' || m.kind === 'hawamahal' || m.kind === 'darwaza' || m.kind === 'chabutra' || m.kind === 'naubat') {
      // it rises out of the town blocks round it, which are its collision
    } else if (m.kind === 'toro') {
      // a stone lantern: cover about chest high (all dressed)
      b.hidden(x0, z0, x1, z1, m.h);
    } else if (m.kind === 'wheels') {
      // a row of prayer wheels on a stone sill: chest-high cover
      b.rect(x0, z0, x1, z1, 0.45, Mat.Stone);
      b.hidden(x0 + 0.05, z0 + 0.05, x1 - 0.05, z1 - 0.05, m.h - 0.45, 0.45);
    }
    else b.rect(x0, z0, x1, z1, m.h, Mat.Trim);
  }
  // bridges: a stone deck high over the street; nobody can jump to it
  for (const r of L.bridges ?? []) b.rect(r[0], r[1], r[2], r[3], 1.0, Mat.Stone, BRIDGE_Y);
  for (const p of L.plat) {
    const inA = p.r[0] >= L.siteA[0] - 0.01 && p.r[2] <= L.siteA[2] + 0.01 && p.r[1] >= L.siteA[1] - 0.01 && p.r[3] <= L.siteA[3] + 0.01;
    const inB = p.r[0] >= L.siteB[0] - 0.01 && p.r[2] <= L.siteB[2] + 0.01 && p.r[1] >= L.siteB[1] - 0.01 && p.r[3] <= L.siteB[3] + 0.01;
    if (p.deck) b.rect(p.r[0], p.r[1], p.r[2], p.r[3], DECK_T, Mat.Trim, p.h - DECK_T);
    else b.rect(p.r[0], p.r[1], p.r[2], p.r[3], p.h, inA ? Mat.SiteA : inB ? Mat.SiteB : Mat.Stone);
  }
  for (const s of L.stairs) {
    const p = L.plat.find((q) => Math.abs(q.r[3] - s[1]) < 0.01 && q.r[0] <= s[0] && q.r[2] >= s[2]);
    if (!p) throw new Error(`${L.id}: stairs lead to no platform`);
    const run = s[3] - s[1], n = Math.max(1, Math.ceil(p.h / 0.3 - 1e-6));
    b.stairs((s[0] + s[2]) / 2, s[2] - s[0], s[3], n, p.h / n, run / n, Mat.Trim);
  }
  for (const s of L.stairsSouth ?? []) {
    const p = L.plat.find((q) => Math.abs(q.r[1] - s[3]) < 0.01 && q.r[0] <= s[0] && q.r[2] >= s[2]);
    if (!p) throw new Error(`${L.id}: south stairs lead to no platform`);
    const run = s[3] - s[1], n = Math.max(1, Math.ceil(p.h / 0.3 - 1e-6)), d = run / n;
    for (let i = 1; i <= n; i++) b.block((s[0] + s[2]) / 2, s[1] + d * (i - 0.5), s[2] - s[0], d, (p.h / n) * i, Mat.Trim);
  }
  for (const r of L.roof) b.rect(r[0], r[1], r[2], r[3], ROOF_T, Mat.Roof, ROOF_Y);
  // canopy: canvas strips across the market, only where both ends rest on a building
  for (const r of L.canopy) {
    for (let z = r[1] + 1.25; z < r[3] - 0.5; z += 2.5) {
      if (!solidAt(r[0] - 0.25, z) || !solidAt(r[2] + 0.25, z)) continue;
      b.box((r[0] + r[2]) / 2, CANOPY_Y, z, r[2] - r[0] + 0.4, 0.06, 1.5, Mat.Awning, false);
    }
  }
  b.range();

  const nav = generateNav(L);
  const node = (name: string) => nav.nodes.find((d) => d.name === name)!;
  const s0 = node('S0'), ds = node('DS');
  const geom: LayoutGeom = { layout: L, buildings, heightAt };
  return {
    id: L.id,
    name: L.name,
    boxes: b.boxes,
    closed: [],
    arena: SHELL_ARENA,
    attackerSpawn: { x: s0.x, y: 0.1, z: s0.z, yaw: 0 },
    defenderSpawn: { x0: ds.x - 8, dx: 4, z: ds.z },
    spawnRoom: { x0: L.atk[0] + 0.4, x1: L.atk[2] - 0.4, z0: L.atk[1] + 0.4, z1: 47.2 },
    dummies: RANGE_DUMMIES,
    benchRoute: route(nav, L.bench),
    navNodes: nav.nodes,
    navEdges: nav.edges,
    pushTargets: L.pushTargets,
    look,
    geom,
  };
}
