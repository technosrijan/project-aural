import { Vector3 } from 'three';
import type { CollisionWorld } from './collision';

/**
 * Hand-authored navigation graph for the bots: points in open floor, joined by
 * edges that a capsule can walk in a straight line (a unit test walks every
 * edge both ways with the real movement code). Hold points carry the spot they
 * watch, so a bot standing there faces the right entrance.
 * Node heights come from the map, so platforms, stairs and ramps just work.
 */

export interface NavNodeDef {
  name: string;
  x: number;
  z: number;
  /** spot this node watches from when used as a hold position */
  watch?: [number, number];
  /** defender posts: where bots set up at the start */
  post?: boolean;
}

export const NAV_NODES: readonly NavNodeDef[] = [
  { name: 'DS', x: 0, z: -65 },
  { name: 'DSW', x: -25, z: -64 },
  { name: 'DSE', x: 24, z: -64 },
  { name: 'ABACK', x: -25, z: -52 },
  { name: 'ADEEP', x: -16, z: -52, watch: [-28, -30], post: true },
  { name: 'APLAT', x: -37, z: -50, watch: [-28, -30], post: true },
  { name: 'ASTAIRS', x: -37, z: -37 },
  { name: 'ABOXE', x: -22.5, z: -41, watch: [-28, -30], post: true },
  { name: 'AMAIN', x: -28, z: -33 },
  { name: 'AROT', x: -16, z: -48 },
  { name: 'CROTA', x: -10, z: -48 },
  { name: 'CPILLAR', x: -10, z: -37, watch: [0, -30], post: true },
  { name: 'CBACK', x: 3, z: -53, watch: [0, -30], post: true },
  { name: 'CDOOR', x: 0, z: -34 },
  { name: 'CROTB', x: 10, z: -48 },
  { name: 'CBR', x: 10, z: -53 },
  { name: 'BROT', x: 16, z: -48 },
  { name: 'BBACK', x: 21.5, z: -56.5 },
  { name: 'BPLAT', x: 26, z: -52, watch: [27, -30], post: true },
  { name: 'BRAMP', x: 26, z: -39 },
  { name: 'BBOX', x: 31, z: -43.5, watch: [27, -30], post: true },
  { name: 'BCRATE', x: 21.5, z: -40.5, watch: [27, -30], post: true },
  { name: 'BMAIN', x: 27, z: -33 },
  { name: 'MDOOR', x: 0, z: -26 },
  { name: 'MR1', x: 8, z: -20 },
  { name: 'ML1', x: -7, z: -12 },
  { name: 'MBOXN', x: 0, z: -5 },
  { name: 'MW', x: -9, z: -3 },
  { name: 'ME', x: 9, z: 7 },
  { name: 'MS1', x: -9, z: 19 },
  { name: 'MS2', x: 0, z: 27 },
  { name: 'LA0', x: -28, z: -26 },
  { name: 'LA1', x: -30, z: -15 },
  { name: 'LA2', x: -22, z: -16 },
  { name: 'LACON', x: -17, z: -3 },
  { name: 'LA3', x: -27, z: -2 },
  { name: 'LA4', x: -30, z: 13 },
  { name: 'LA5', x: -28, z: 26 },
  { name: 'LB0', x: 27, z: -26 },
  { name: 'LB1', x: 36, z: -17 },
  { name: 'LB2', x: 23, z: -12 },
  { name: 'LBCON', x: 17, z: 7 },
  { name: 'LB3', x: 27, z: 0 },
  { name: 'LB4', x: 24, z: 8 },
  { name: 'LB5', x: 22, z: 22 },
  { name: 'S0', x: 0, z: 38 },
  { name: 'SW', x: -26, z: 36 },
  { name: 'SE', x: 26, z: 36 },
];

export const NAV_EDGES: readonly [string, string][] = [
  ['DS', 'DSW'], ['DS', 'DSE'], ['DS', 'CBACK'], ['DSW', 'ABACK'], ['DSE', 'BBACK'],
  ['ABACK', 'ADEEP'], ['ABACK', 'ASTAIRS'], ['ASTAIRS', 'APLAT'], ['ASTAIRS', 'AMAIN'], ['AMAIN', 'ABOXE'],
  ['AMAIN', 'LA0'], ['ABOXE', 'ADEEP'], ['ADEEP', 'AROT'], ['ABOXE', 'AROT'], ['AROT', 'CROTA'],
  ['CROTA', 'CPILLAR'], ['CROTA', 'CBACK'], ['CPILLAR', 'CDOOR'], ['CBACK', 'CDOOR'], ['CBACK', 'CBR'],
  ['CBR', 'CROTB'], ['CROTB', 'CDOOR'], ['CROTB', 'BROT'], ['CDOOR', 'MDOOR'],
  ['BROT', 'BCRATE'], ['BROT', 'BBACK'], ['BRAMP', 'BPLAT'], ['BRAMP', 'BMAIN'], ['BRAMP', 'BBOX'],
  ['BBOX', 'BMAIN'], ['BCRATE', 'BMAIN'], ['BCRATE', 'BRAMP'], ['BMAIN', 'LB0'],
  ['MDOOR', 'MR1'], ['MDOOR', 'ML1'], ['MR1', 'ME'], ['ML1', 'MW'], ['ML1', 'MBOXN'], ['MBOXN', 'ME'],
  ['MW', 'MS1'], ['ME', 'MS2'], ['MS1', 'MS2'], ['MS2', 'S0'], ['MW', 'LACON'], ['ME', 'LBCON'],
  ['LACON', 'LA3'], ['LA0', 'LA1'], ['LA0', 'LA2'], ['LA1', 'LA3'], ['LA2', 'LA3'], ['LA3', 'LA4'],
  ['LA4', 'LA5'], ['LA5', 'SW'], ['LB0', 'LB1'], ['LB0', 'LB2'], ['LB1', 'LB3'], ['LB2', 'LB3'],
  ['LB2', 'LBCON'], ['LB3', 'LB4'], ['LBCON', 'LB4'], ['LB4', 'LB5'], ['LB5', 'SE'],
  ['S0', 'SW'], ['S0', 'SE'],
];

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

  constructor(world: CollisionWorld, nodes = NAV_NODES, edges = NAV_EDGES) {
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
      from.set(d.x, 12, d.z);
      const dist = world.raycast(from, down, 30);
      this.y[i] = Number.isFinite(dist) ? 12 - dist : 0;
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

  neighbour(i: number, k: number): number { return k < MAX_DEG ? this.adj[i * MAX_DEG + k] : -1; }

  /** Nearest node to (x, z) by straight distance, preferring a similar height. */
  nearest(x: number, y: number, z: number): number {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - x, dz = this.z[i] - z, dy = (this.y[i] - y) * 3;
      const d = dx * dx + dz * dz + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  dist(a: number, b: number): number {
    return Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b], this.z[a] - this.z[b]);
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
