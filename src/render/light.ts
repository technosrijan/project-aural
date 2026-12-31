import { PROBE, PROBE_N, enc } from './gi';

/**
 * Each map's baked light (scripts/bakeLight.ts writes src/world/light/light-<map>.bin): a byte triple
 * per vertex of the still world, and a grid of light in the air for everything that moves.
 */
const FILES: Record<string, () => string> = {
  piazza: () => new URL('../world/light/light-piazza.bin', import.meta.url).href,
  bazaar: () => new URL('../world/light/light-bazaar.bin', import.meta.url).href,
  relay: () => new URL('../world/light/light-relay.bin', import.meta.url).href,
  kora: () => new URL('../world/light/light-kora.bin', import.meta.url).href,
  cayo: () => new URL('../world/light/light-cayo.bin', import.meta.url).href,
  hanabi: () => new URL('../world/light/light-hanabi.bin', import.meta.url).href,
  jantar: () => new URL('../world/light/light-jantar.bin', import.meta.url).href,
  taj: () => new URL('../world/light/light-taj.bin', import.meta.url).href,
};
export const LIGHT_MAGIC = 0x4c475431;

/** settle: pieces that shared a plane with another and how far each moves, [first vertex, millimetres] pairs (world/coplanar.ts) */
export interface MapLight { world: Uint8Array; props: Uint8Array; probes: Uint8Array; settle: Int32Array }

/**
 * Header (magic, world vertices, prop vertices), then brightness and two colour differences per
 * vertex, coarser for the colour, each stored as a difference from the vertex before so it packs well.
 */
const QY = 3, QC = 6;
export function packLight(world: Float32Array, props: Float32Array, probes: Float32Array, settle: readonly (readonly [number, number])[]): Uint8Array {
  const n = world.length + props.length + probes.length, out = new Uint8Array(12 + n + 4 * settle.length);
  packSettle(out, 12 + n, settle);
  new Uint32Array(out.buffer, 0, 3).set([LIGHT_MAGIC, world.length / 3, props.length / 3]);
  let o = 12;
  // probes: six directions one after another, each like a run of vertices
  const runs: Float32Array[] = [world, props];
  for (let d = 0; d < 6; d++) { const r = new Float32Array(probes.length / 6); for (let k = 0; k < r.length / 3; k++) for (let c = 0; c < 3; c++) r[k * 3 + c] = probes[k * 18 + d * 3 + c]; runs.push(r); }
  for (const a of runs) {
    const m = a.length / 3;
    for (let c = 0; c < 3; c++) {
      let last = 0;
      for (let v = 0; v < m; v++) {
        const R = enc(a[v * 3]), G = enc(a[v * 3 + 1]), B = enc(a[v * 3 + 2]);
        const q = c === 0 ? Math.round((R + 2 * G + B) / 4 / QY) : c === 1 ? Math.round((R - B) / QC) : Math.round((2 * G - R - B) / 2 / QC);
        out[o++] = (q - last) & 255; last = q;
      }
    }
  }
  return out;
}

/** four bytes a piece: how many vertices on from the last one (24 bits), then millimetres + 128 */
export function packSettle(out: Uint8Array, at: number, settle: readonly (readonly [number, number])[]): void {
  let last = 0;
  for (const [v, mm] of settle) { const d = v - last; last = v; out[at++] = d & 255; out[at++] = (d >> 8) & 255; out[at++] = (d >> 16) & 255; out[at++] = mm + 128; }
}

export function unpackLight(d: Uint8Array): MapLight & { nWorld: number; nProps: number } {
  const [magic, nw, np] = new Uint32Array(d.buffer.slice(d.byteOffset, d.byteOffset + 12));
  if (magic !== LIGHT_MAGIC) throw new Error('not a light file');
  let o = 12;
  const take = (m: number, out: Uint8Array, stride: number, at: number) => {
    const p = [0, 0, 0].map((_, c) => { let last = 0; const l = new Int16Array(m); for (let v = 0; v < m; v++) { last = ((last + d[o++]) << 24) >> 24; l[v] = c === 0 ? last & 255 : last; } return l; });
    const cl = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);
    for (let v = 0; v < m; v++) {
      const Y = p[0][v] * QY, co = p[1][v] * QC, cg = p[2][v] * QC, k = v * stride + at;
      const G = Y + cg / 2, t = Y - cg / 2;
      out[k] = cl(t + co / 2); out[k + 1] = cl(G); out[k + 2] = cl(t - co / 2);
    }
    return out;
  };
  const world = take(nw, new Uint8Array(nw * 4).fill(255), 4, 0), props = take(np, new Uint8Array(np * 4).fill(255), 4, 0), probes = new Uint8Array(PROBE_N * 18);
  for (let q = 0; q < 6; q++) take(PROBE_N, probes, 18, q * 3);
  const m = (d.length - o) >> 2, settle = new Int32Array(m * 2);
  for (let k = 0, v = 0; k < m; k++, o += 4) { v += d[o] | (d[o + 1] << 8) | (d[o + 2] << 16); settle[k * 2] = v; settle[k * 2 + 1] = d[o + 3] - 128; }
  return { nWorld: nw, nProps: np, world, props, probes, settle };
}

/** ok: this map's own light file is in use (not the rough stand-in made on the phone) */
export const lightState = { ok: false };
let probes: Uint8Array | null = null;

/** asks for a map's light; loadLight() takes what comes */
export const askLight = (map: string): Promise<Response> => fetch(FILES[map]());

export async function loadLight(map: string, asked: Promise<Response>, nWorld: number, nProps: number): Promise<MapLight> {
  const r = await asked;
  if (!r.ok || !r.body) throw new Error(`light ${map}: ${r.status}`);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const l = unpackLight(new Uint8Array(buf));
  if (l.nWorld !== nWorld || l.nProps !== nProps) throw new Error(`light ${map}: made for another build of the map (${l.nWorld}/${nWorld}, ${l.nProps}/${nProps})`);
  probes = l.probes;
  lightState.ok = true;
  return l;
}

/**
 * The light in the air at a point, written to out: rgb for a surface facing
 * +x, -x, up, down, +z, -z, 18 numbers. False until the map's light is in.
 */
export function airLight(x: number, y: number, z: number, out: Float32Array): boolean {
  if (!probes) return false;
  const u = Math.max(0, Math.min(PROBE.nx - 1.001, (x - PROBE.x0) / PROBE.dx - 0.5)), v = Math.max(0, Math.min(PROBE.nz - 1.001, (z - PROBE.z0) / PROBE.dx - 0.5));
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const ys = PROBE.ys, l = y <= ys[0] ? 0 : y >= ys[2] ? 1 : y < ys[1] ? 0 : 1, fy = Math.max(0, Math.min(1, (y - ys[l]) / (ys[l + 1] - ys[l])));
  out.fill(0);
  for (let c = 0; c < 8; c++) {
    const w = (c & 1 ? fu : 1 - fu) * (c & 2 ? fv : 1 - fv) * (c & 4 ? fy : 1 - fy);
    if (w < 1e-3) continue;
    const k = (((l + (c >> 2)) * PROBE.nz + j + ((c >> 1) & 1)) * PROBE.nx + i + (c & 1)) * 18;
    // stored +x -x +y -y +z -z
    for (let q = 0; q < 18; q++) { const b = probes[k + q] / 255; out[q] += w * b * b * 2; }
  }
  return true;
}
