/**
 * Bakes every gun model (src/arsenal/models) into a small file the game loads on
 * demand: public/guns/<key>.glb. Each file holds one mesh per moving part (body,
 * mag, action, rhand, lhand) with welded vertices, a material slot and baked
 * occlusion and wear per vertex (scripts/gunBake.ts), meshopt-compressed; the
 * scene's extras carry the sight height, muzzle, port, action and the grip frames.
 *
 * Run after changing a model:  npx vite-node scripts/bakeGuns.ts
 * (tests/unit/guns.test.ts fails while the files are older than the models)
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { hashSources } from './gunHash';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import type { BufferGeometry } from 'three';
import { CATALOG } from '../src/arsenal/catalog';
import { MODELS } from '../src/arsenal/models';
import { weldAndBake } from './gunBake';
import { render, sideView } from './gunRaster';
import { thirdPersonLod } from './gunLod';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

/** The shop's picture of a gun: a lit side view on a clear background, as WebP. */
function thumb(key: string, gun: number, parts: Map<string, BufferGeometry>, out: string): void {
  const png = join(tmpdir(), `aural-${key}.png`);
  const gunOnly = new Map([...parts].filter(([k]) => k !== 'rhand' && k !== 'lhand'));
  render(gunOnly, gun, [sideView(gunOnly)], png, { w: 420, h: 150, ss: 3, transparent: true, fit: 0.86 });
  execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).save(sys.argv[2], "WEBP", quality=88, method=6)', png, out]);
}

const lods: [string, BufferGeometry][] = [];

async function bakeOne(key: string, gun: number, out: string): Promise<Uint8Array> {
  const model = MODELS[key]();
  const parts = weldAndBake(model.parts);
  thumb(key, gun, parts, join(out, key + '.webp'));
  lods.push([key, await thirdPersonLod(parts, gun, model.points.gripR)]);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(key);
  const acc = (arr: ArrayLike<number> & { buffer: ArrayBufferLike }, type: 'SCALAR' | 'VEC2' | 'VEC3', normalized = false) =>
    doc.createAccessor().setArray(arr as never).setType(type).setNormalized(normalized).setBuffer(buffer);
  const order = ['body', 'rhand', 'lhand', 'mag', 'action'];
  for (const name of order) {
    const g: BufferGeometry | undefined = parts.get(name);
    if (!g) continue;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', acc(g.getAttribute('position').array as Float32Array, 'VEC3'))
      .setAttribute('NORMAL', acc(g.getAttribute('normal').array as Float32Array, 'VEC3'))
      .setAttribute('_SLOT', acc(g.getAttribute('aSlot').array as Uint8Array, 'SCALAR'))
      .setAttribute('_DETAIL', acc(g.getAttribute('aDetail').array as Uint8Array, 'VEC2', true));
    const idx = g.getIndex()!.array;
    prim.setIndices(acc(idx.length > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 'SCALAR'));
    const mesh = doc.createMesh(name).addPrimitive(prim);
    scene.addChild(doc.createNode(name).setMesh(mesh));
  }
  const { parts: _p, ...meta } = model;
  scene.setExtras({ ...meta, key });
  await MeshoptEncoder.ready;
  doc.createExtension(KHRMeshQuantization);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeNormal: 8, quantizePosition: 14 }));
  doc.getRoot().listExtensionsUsed().forEach((e) => { if (e.extensionName === EXTMeshoptCompression.EXTENSION_NAME) e.setRequired(true); });
  return new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc);
}

{
  const out = 'public/guns';
  mkdirSync(out, { recursive: true });
  let total = 0;
  for (const [gun, spec] of CATALOG.entries()) {
    if (!MODELS[spec.key]) { console.warn('no model for', spec.key); continue; }
    const bin = await bakeOne(spec.key, gun, out);
    writeFileSync(join(out, spec.key + '.glb'), bin);
    total += bin.length;
    console.log(spec.key.padEnd(10), (bin.length / 1024).toFixed(1), 'KB');
  }
  // every gun's third-person version in one small file: agents need them all at once
  {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const scene = doc.createScene('third-person');
    const acc = (arr: Float32Array, type: 'SCALAR' | 'VEC3') => doc.createAccessor().setArray(arr).setType(type).setBuffer(buffer);
    let tris = 0;
    for (const [key, g] of lods) {
      const prim = doc.createPrimitive()
        .setAttribute('POSITION', acc(g.getAttribute('position').array as Float32Array, 'VEC3'))
        .setAttribute('NORMAL', acc(g.getAttribute('normal').array as Float32Array, 'VEC3'))
        .setAttribute('COLOR_0', acc(g.getAttribute('color').array as Float32Array, 'VEC3'))
        .setAttribute('_GLOW', acc(g.getAttribute('aGlow').array as Float32Array, 'SCALAR'));
      const ix = g.getIndex()!.array;
      prim.setIndices(doc.createAccessor().setArray(ix as Uint16Array).setType('SCALAR').setBuffer(buffer));
      scene.addChild(doc.createNode(key).setMesh(doc.createMesh(key).addPrimitive(prim)));
      tris += ix.length / 3;
    }
    doc.createExtension(KHRMeshQuantization);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeNormal: 8, quantizePosition: 12, quantizeColor: 8 }));
    const bin = await new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc);
    writeFileSync(join(out, 'third-person.glb'), bin);
    console.log('third-person', (bin.length / 1024).toFixed(1), 'KB,', Math.round(tris / lods.length), 'tris a gun');
  }
  const models = readdirSync('src/arsenal/models').filter((f) => f.endsWith('.ts')).map((f) => 'src/arsenal/models/' + f);
  const hash = hashSources([...models, 'src/arsenal/kit.ts', 'scripts/gunBake.ts'].map((f) => [f, readFileSync(f, 'utf8')] as [string, string]));
  writeFileSync(join(out, 'bake.json'), JSON.stringify({ hash, guns: CATALOG.filter((g) => MODELS[g.key]).map((g) => g.key) }, null, 1) + '\n');
  console.log('total', (total / 1024).toFixed(1), 'KB');
}
