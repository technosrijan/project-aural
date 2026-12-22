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
const { world, props } = staticGeo();
const b = new GiBaker(giScene());
b.probes = null;
const first = b.bakeProbes(Math.round(rays / 2));
b.probes = first;
b.probes = b.bakeProbes(rays);
const w = b.bakeVerts(world.position, world.normal, world.index, rays);
const p = b.bakeVerts(props.pos, props.nor, props.idx, rays);
// no two surfaces may share a plane: they would flicker
const raw = packLight(w, p, b.probes, settle({ pos: world.position, idx: world.index, mat: world.mat }, { pos: props.pos, idx: props.idx, mat: props.mat }));
const file = join(dirname(fileURLToPath(import.meta.url)), `../src/world/light/light-${map}.bin`);
mkdirSync(dirname(file), { recursive: true });
const z = gzipSync(raw, { level: 9 });
writeFileSync(file, z);
console.log(`${MAP.id}: ${world.vertexCount} + ${props.mat.length} vertices, ${Math.round(raw.length / 1024)} KB raw, ${Math.round(z.length / 1024)} KB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
