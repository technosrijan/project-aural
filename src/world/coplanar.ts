/**
 * Finds surfaces that share a plane and face the same way over the same spot. Drawn, two such
 * surfaces fight for every pixel and flicker as you move. Used by the tests on every map.
 */
export interface Overlap { area: number; at: [number, number, number]; n: [number, number, number]; a: number; b: number; gap: number; ta: number; tb: number }

type P2 = [number, number];
/** the part of triangle p inside triangle q (both counter-clockwise), as an area and a centre */
function clip(p: P2[], q: P2[]): [number, number, number] {
  let poly = p;
  for (let i = 0; i < 3 && poly.length; i++) {
    const a = q[i], b = q[(i + 1) % 3], out: P2[] = [];
    const side = (v: P2) => (b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]);
    for (let k = 0; k < poly.length; k++) {
      const u = poly[k], v = poly[(k + 1) % poly.length], su = side(u), sv = side(v);
      if (su >= 0) out.push(u);
      if ((su > 0 && sv < 0) || (su < 0 && sv > 0)) { const t = su / (su - sv); out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); }
    }
    poly = out;
  }
  let A = 0, cx = 0, cy = 0;
  for (let k = 0; k < poly.length; k++) { const u = poly[k], v = poly[(k + 1) % poly.length], c = u[0] * v[1] - v[0] * u[1]; A += c; cx += (u[0] + v[0]) * c; cy += (u[1] + v[1]) * c; }
  A /= 2;
  return A > 1e-9 ? [A, cx / (6 * A), cy / (6 * A)] : [0, 0, 0];
}

export interface TriSoup { pos: ArrayLike<number>; idx: ArrayLike<number>; mat: ArrayLike<number> }

/**
 * Overlaps of at least minArea (m²) between surfaces closer than gap (m) in front of one another.
 */
export function coplanar(soups: TriSoup[], gap = 0.0015, minArea = 0.004): Overlap[] {
  const tris: { n: number[]; d: number; p: P2[]; box: number[]; mat: number; ax: number; src: number }[] = [];
  const cells = new Map<string, number[]>();
  const found: Overlap[] = [];
  let base = 0;
  for (const s of soups) { for (let t = 0; t < s.idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => { const i = s.idx[t + k] * 3; return [s.pos[i], s.pos[i + 1], s.pos[i + 2]]; });
    const e = [0, 1, 2].map((c) => v[1][c] - v[0][c]), f = [0, 1, 2].map((c) => v[2][c] - v[0][c]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(n[0], n[1], n[2]);
    if (l < 2e-3) continue;
    n[0] /= l; n[1] /= l; n[2] /= l;
    // flattened onto the plane the triangle faces most
    const ax = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2, U = (ax + 1) % 3, V = (ax + 2) % 3;
    let p = v.map((q): P2 => [q[U], q[V]]);
    if (n[ax] < 0) p = [p[0], p[2], p[1]];
    const d = n[0] * v[0][0] + n[1] * v[0][1] + n[2] * v[0][2];
    const id = tris.length, box = [Math.min(p[0][0], p[1][0], p[2][0]), Math.min(p[0][1], p[1][1], p[2][1]), Math.max(p[0][0], p[1][0], p[2][0]), Math.max(p[0][1], p[1][1], p[2][1])];
    tris.push({ n, d, p, box, mat: s.mat[s.idx[t]], ax, src: base + t / 3 });
    const key = `${ax}${Math.sign(n[ax])}`, S = 4, D = 0.05, seen = new Set<number>();
    // look round first, then move in
    for (const dd of [-1, 0, 1]) for (let i = Math.floor(box[0] / S); i <= Math.floor(box[2] / S); i++) for (let j = Math.floor(box[1] / S); j <= Math.floor(box[3] / S); j++) {
      const list = cells.get(`${key},${Math.floor(d / D) + dd},${i},${j}`);
      if (list) for (const o of list) {
        if (seen.has(o)) continue; seen.add(o);
        const q = tris[o];
        if (q.box[0] >= box[2] || q.box[2] <= box[0] || q.box[1] >= box[3] || q.box[3] <= box[1]) continue;
        if (q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] < 0.99999 || Math.abs(q.d - d) > gap) continue;
        const [A, cu, cv] = clip(p, q.p), area = A / Math.abs(n[ax]);
        if (area < minArea) continue;
        const at: [number, number, number] = [0, 0, 0]; at[U] = cu; at[V] = cv; at[ax] = (d - n[U] * cu - n[V] * cv) / n[ax];
        found.push({ area, at, n: n as [number, number, number], a: q.mat, b: tris[id].mat, gap: Math.abs(q.d - d), ta: q.src, tb: tris[id].src });
      }
    }
    for (let i = Math.floor(box[0] / S); i <= Math.floor(box[2] / S); i++) for (let j = Math.floor(box[1] / S); j <= Math.floor(box[3] / S); j++) {
      const k = `${key},${Math.floor(d / D)},${i},${j}`, list = cells.get(k);
      if (list) list.push(id); else cells.set(k, [id]);
    }
  } base += s.idx.length / 3; }
  return found;
}

/**
 * Works out how far to move each flat piece (vertices joined by triangles) so that no two share a plane:
 * the first soup's pieces are the walls themselves, where the bigger of two wins and the smaller sinks a
 * hair behind it; the second's are dressing, which always stands a hair proud. A few millimetres, never
 * seen. Returned as [first vertex, millimetres] per moved piece, vertices counted through both soups.
 */
export function settle(world: TriSoup, props: TriSoup): [number, number][] {
  // the same rounding as the graphics chip's copy, so the answer never depends on who asks
  world = { ...world, pos: Float32Array.from(world.pos) }; props = { ...props, pos: Float32Array.from(props.pos) };
  const soups = [world, props], nv = [world.pos.length / 3, props.pos.length / 3];
  const root = new Int32Array(nv[0] + nv[1]).map((_, i) => i);
  const find = (i: number): number => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  const triV: number[] = [];
  soups.forEach((s, k) => { const o = k ? nv[0] : 0; for (let t = 0; t < s.idx.length; t += 3) { const a = find(s.idx[t] + o), b = find(s.idx[t + 1] + o), c = find(s.idx[t + 2] + o), m = Math.min(a, b, c); root[a] = root[b] = root[c] = m; triV.push(s.idx[t] + o); } });
  const P = (v: number, c: number) => (v < nv[0] ? world.pos[v * 3 + c] : props.pos[(v - nv[0]) * 3 + c]);
  const area = new Map<number, number>();
  { let t = 0; for (const [k, s] of soups.entries()) { const o = k ? nv[0] : 0; for (let i = 0; i < s.idx.length; i += 3, t++) {
    const v = [s.idx[i] + o, s.idx[i + 1] + o, s.idx[i + 2] + o], e = [0, 1, 2].map((c) => P(v[1], c) - P(v[0], c)), f = [0, 1, 2].map((c) => P(v[2], c) - P(v[0], c));
    const r = find(v[0]); area.set(r, (area.get(r) ?? 0) + Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2);
  } } }
  // who overlaps whom, and how far apart they already are (b in front of a: positive)
  const near = new Map<number, Map<number, number>>(), plane = (tri: number, n: number[]) => { const v = triV[tri]; return P(v, 0) * n[0] + P(v, 1) * n[1] + P(v, 2) * n[2]; };
  for (const o of coplanar(soups, 0.0095, 0.0015)) {
    const a = find(triV[o.ta]), b = find(triV[o.tb]);
    if (a === b) continue;
    const d = plane(o.tb, o.n) - plane(o.ta, o.n);
    if (!near.has(a)) near.set(a, new Map()); if (!near.has(b)) near.set(b, new Map());
    near.get(a)!.set(b, d); near.get(b)!.set(a, -d);
  }
  const off = new Map<number, number>(), isProp = (r: number) => (r >= nv[0] ? 1 : 0), GAP = 0.0028;
  const order = [...near.keys()].sort((a, b) => isProp(a) - isProp(b) || (area.get(b) ?? 0) - (area.get(a) ?? 0) || a - b);
  for (const r of order) {
    const steps = isProp(r) ? [0, 3, 6, 9, 12, -3, -6, 15] : [0, -3, -6, -9, -12, 3, 6];
    let best = 0, bad = Infinity;
    for (const mm of steps) {
      let clash = 0;
      for (const [o, d] of near.get(r)!) {
        const mine = mm / 1000, theirs = off.get(o);
        if (theirs === undefined) continue;
        const ahead = mine - theirs - d; // how far this piece stands in front of the other
        if (Math.abs(ahead) < GAP) clash += 1;
        // keep who was in front in front: dressing over walls, and any layer that was clearly laid on top
        else if (isProp(r) > isProp(o) ? ahead < 0 && d <= 0.0015 : Math.abs(d) > 0.0015 && Math.sign(-d) !== Math.sign(ahead)) clash += 0.5;
      }
      if (clash < bad) { bad = clash; best = mm; if (!clash) break; }
    }
    off.set(r, best / 1000);
  }
  return [...off].filter(([, v]) => v !== 0).map(([r, v]): [number, number] => [r, Math.round(v * 1000)]).sort((a, b) => a[0] - b[0]);
}

/** Moves the pieces settle() chose. pos, nor and idx as in the soups; first: which vertex of the whole these begin at. */
export function applySettle(list: ArrayLike<number>, pos: { [i: number]: number; length: number }, nor: ArrayLike<number>, norStride: number, idx: ArrayLike<number>, first: number): void {
  const n = pos.length / 3, by = new Map<number, number>();
  for (let k = 0; k < list.length; k += 2) if (list[k] >= first && list[k] < first + n) by.set(list[k] - first, list[k + 1] / 1000);
  if (!by.size) return;
  // a piece's vertices are the ones its triangles reach from the first
  const root = new Int32Array(n);
  for (let i = 0; i < n; i++) root[i] = i;
  const find = (i: number): number => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]), m = Math.min(a, b, c); root[a] = root[b] = root[c] = m; }
  for (let v = 0; v < n; v++) {
    const m = by.get(find(v));
    if (m) for (let c = 0; c < 3; c++) pos[v * 3 + c] += nor[v * norStride + c] * m;
  }
}
