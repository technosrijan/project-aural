/**
 * Works out the light of a map ahead of time (src/render/gi.ts) and writes src/world/light/light-<map>.bin.
 * Run it again for every map after changing the map, its dressing, its colours or its light:
 *   node scripts/bakeLight.ts <map> [rays]
 * (needs a loader that resolves the game's TypeScript imports, e.g. npx vite-node). A unit test
 * checks that each file still matches the map it was made for.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const [map, raysArg] = process.argv.slice(2);
(globalThis as { name?: string }).name = map;
const rays = Number(raysArg) || 64;
const { MAP } = await import('../src/sim/map');
const { staticGeo } = await import('../src/render/staticGeo');
const { GiBaker } = await import('../src/render/gi');
const { giScene } = await import('../src/render/giScene');
const { packLight } = await import('../src/render/light');
const { settle } = await import('../src/world/coplanar');
const t0 = performance.now();
const { world, props, openings, parts } = staticGeo();
const b = new GiBaker(giScene(parts));
b.probes = null;
const first = b.bakeProbes(Math.round(rays / 2));
b.probes = first;
b.probes = b.bakeProbes(rays);
const w = b.bakeVerts(world.position, world.normal, world.index, rays);
// what stands back inside a doorway or a window is inside the solid block: it takes the light there is at the wall's face
const at = Float64Array.from(props.pos);
for (let v = 0; v < at.length; v += 3) for (const o of openings) {
  const along = Math.abs(o.nx) > 0.5 ? 2 : 0, out = 2 - along, n = along ? o.nx : o.nz, face = along ? o.box.cx + o.nx * o.box.sx / 2 : o.box.cz + o.nz * o.box.sz / 2;
  const d = (at[v + out] - face) * n, u = at[v + along], y = at[v + 1];
  if (d > 0.03 || d < -o.depth - 0.02 || y < o.y0 - 0.02 || y > o.y1 + 0.02 || u < o.a0 - 0.02 || u > o.a1 + 0.02) continue;
  at[v + out] = face + n * 0.04;
  // and a hand's width in from the sides, so the reveal doesn't read as the wall's own dark edge
  at[v + along] = Math.max(o.a0 + 0.04, Math.min(o.a1 - 0.04, u)); at[v + 1] = Math.max(o.y0 + 0.04, Math.min(o.y1 - 0.04, y));
  break;
}
const p = b.bakeVerts(at, props.nor, props.idx, rays);
// the small shadows the pieces throw on each other were set by hand where they were built
const kept = p.length / props.mat.length;
for (let v = 0; v < props.mat.length; v++) { const k = 0.2 + 0.8 * props.light[v * 2]; for (let c = 0; c < kept; c++) p[v * kept + c] *= k; }
// no two surfaces may share a plane: they would flicker
const raw = packLight(w, p, b.probes, settle({ pos: world.position, idx: world.index, mat: world.mat }, { pos: props.pos, idx: props.idx, mat: props.mat }));
const file = join(dirname(fileURLToPath(import.meta.url)), `../src/world/light/light-${map}.bin`);
mkdirSync(dirname(file), { recursive: true });
const z = gzipSync(raw, { level: 9 });
writeFileSync(file, z);
console.log(`${MAP.id}: ${world.vertexCount} + ${props.mat.length} vertices, ${Math.round(raw.length / 1024)} KB raw, ${Math.round(z.length / 1024)} KB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
