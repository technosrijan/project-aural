import { Vector3 } from 'three';
import type { CollisionWorld } from './collision';
import type { NavNodeDef } from './mapTypes';

/**
 * Hand-authored navigation graph for the bots: points in open floor, joined by
 * edges that a capsule can walk in a straight line (a unit test walks every
 * edge both ways with the real movement code). Hold points carry the spot they
 * watch, so a bot standing there faces the right entrance.
 * Node heights come from the map, so platforms, stairs and ramps just work.
 */

const MAX_DEG = 8;
const down = new Vector3(0, -1, 0);
const from = new Vector3();

export class NavGraph {
  readonly n: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** yaw a bot faces when holding here (NaN if not a hold) */
  readonly holdYaw: Float32Array;
  readonly posts: number[] = [];
  /** neighbours, MAX_DEG per node, -1 = none */
  readonly adj: Int16Array;
  readonly names: string[];
  // A* scratch, allocated once
  private readonly g: Float32Array;
  private readonly f: Float32Array;
  private readonly came: Int16Array;
  private readonly state: Uint8Array; // 0 new, 1 open, 2 closed
  private readonly open: Int16Array;

  constructor(world: CollisionWorld, nodes: readonly NavNodeDef[], edges: readonly [string, string][]) {
    const n = this.n = nodes.length;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n);
    this.holdYaw = new Float32Array(n).fill(NaN);
    this.adj = new Int16Array(n * MAX_DEG).fill(-1);
    this.names = nodes.map((d) => d.name);
    this.g = new Float32Array(n); this.f = new Float32Array(n);
    this.came = new Int16Array(n); this.state = new Uint8Array(n); this.open = new Int16Array(n);
    const idx = new Map<string, number>();
    nodes.forEach((d, i) => {
      idx.set(d.name, i);
      this.x[i] = d.x; this.z[i] = d.z;
      // cast from under any roof (Bazaar's market hall is roofed at 4 m); platforms stay below 3.9 m
      // (a map that knows the floor height says so: cast from just above it, so a point under a walkway finds the ground)
      const top = d.y !== undefined ? d.y + 0.5 : 3.9;
      from.set(d.x, top, d.z);
      const dist = world.raycast(from, down, 30);
      this.y[i] = Number.isFinite(dist) ? top - dist : 0;
      if (d.watch) this.holdYaw[i] = Math.atan2(-(d.watch[0] - d.x), -(d.watch[1] - d.z));
      if (d.post) this.posts.push(i);
    });
    for (const [a, b] of edges) {
      const ia = idx.get(a), ib = idx.get(b);
      if (ia === undefined || ib === undefined) throw new Error(`nav edge ${a}-${b}: unknown node`);
      this.link(ia, ib); this.link(ib, ia);
    }
  }

  private link(a: number, b: number): void {
    for (let k = 0; k < MAX_DEG; k++) {
      const v = this.adj[a * MAX_DEG + k];
      if (v === b) return;
      if (v === -1) { this.adj[a * MAX_DEG + k] = b; return; }
    }
    throw new Error(`nav node ${this.names[a]} has too many edges`);
  }

  /** when set, routes and nearest-node lookups keep to nodes marked 1 (a duel's fence); null: the whole map */
  allowed: Uint8Array | null = null;

  neighbour(i: number, k: number): number { return k < MAX_DEG ? this.adj[i * MAX_DEG + k] : -1; }

  /** Nearest node to (x, z) by straight distance, preferring a similar height. */
  nearest(x: number, y: number, z: number): number {
    let best = 0, bd = Infinity;
    const ok = this.allowed;
    for (let i = 0; i < this.n; i++) {
      if (ok && !ok[i]) continue;
      const dx = this.x[i] - x, dz = this.z[i] - z, dy = (this.y[i] - y) * 3;
      const d = dx * dx + dz * dz + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  dist(a: number, b: number): number {
    return Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b], this.z[a] - this.z[b]);
  }

  /** The nav point nearest on foot from start that `want` says yes to, or -1. Allocates nothing. */
  nearestOnFoot(start: number, want: (i: number) => boolean): number {
    const g = this.g, st = this.state, open = this.open;
    st.fill(0);
    let openN = 0;
    g[start] = 0; st[start] = 1; open[openN++] = start;
    while (openN > 0) {
      let bi = 0;
      for (let i = 1; i < openN; i++) if (g[open[i]] < g[open[bi]]) bi = i;
      const cur = open[bi];
      open[bi] = open[--openN];
      if (want(cur)) return cur;
      st[cur] = 2;
      for (let k = 0; k < MAX_DEG; k++) {
        const nb = this.adj[cur * MAX_DEG + k];
        if (nb < 0) break;
        if (st[nb] === 2 || (this.allowed && !this.allowed[nb])) continue;
        const ng = g[cur] + this.dist(cur, nb);
        if (st[nb] === 1 && ng >= g[nb]) continue;
        g[nb] = ng;
        if (st[nb] !== 1) { st[nb] = 1; open[openN++] = nb; }
      }
    }
    return -1;
  }

  /**
   * A* from start to goal. Writes the node sequence (start first) into out and
   * returns its length, or 0 if there is no path. Allocates nothing.
   */
  path(start: number, goal: number, out: Int16Array): number {
    const n = this.n, g = this.g, f = this.f, came = this.came, st = this.state, open = this.open;
    st.fill(0);
    let openN = 0;
    g[start] = 0; f[start] = this.dist(start, goal); came[start] = -1; st[start] = 1; open[openN++] = start;
    while (openN > 0) {
      let bi = 0;
      for (let i = 1; i < openN; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const cur = open[bi];
      open[bi] = open[--openN];
      if (cur === goal) {
        let len = 0;
        for (let c = goal; c !== -1; c = came[c]) len++;
        if (len > out.length) return 0;
        let i = len - 1;
        for (let c = goal; c !== -1; c = came[c]) out[i--] = c;
        return len;
      }
      st[cur] = 2;
      for (let k = 0; k < MAX_DEG; k++) {
        const nb = this.adj[cur * MAX_DEG + k];
        if (nb < 0) break;
        if (st[nb] === 2) continue;
        if (this.allowed && !this.allowed[nb] && nb !== goal) continue;
        const ng = g[cur] + this.dist(cur, nb);
        if (st[nb] === 1 && ng >= g[nb]) continue;
        g[nb] = ng; f[nb] = ng + this.dist(nb, goal); came[nb] = cur;
        if (st[nb] !== 1) { st[nb] = 1; open[openN++] = nb; }
      }
    }
    void n;
    return 0;
  }
}
