/**
 * Turns the two Quaternius packs in assets-src/ (both CC0) into the small files the
 * game loads:
 *   public/agents/male.glb, female.glb  the two base bodies (same skeleton),
 *                             simplified, no textures (agents are painted in code)
 *   public/agents/anims.glb   the skeleton and the animation clips the game uses,
 *                             rotations only (plus pelvis height), resampled
 *   src/render/agentClips.json  each loop's ground speed, measured from the
 *                             root-motion version of the library
 * Run after changing the clip list:  npx vite-node scripts/bakeAgents.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO, type Document } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplify, transformPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

export const CLIPS = [
  'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop',
  'Pistol_Aim_Neutral', 'Pistol_Aim_Up', 'Pistol_Aim_Down', 'Pistol_Reload', 'Pistol_Shoot',
  'Death01', 'Hit_Chest', 'Hit_Head', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Fixing_Kneeling', 'Interact',
];

const tmp = mkdtempSync(join(tmpdir(), 'agents-'));
const unzip = (zip: string, to: string) => { mkdirSync(to, { recursive: true }); execFileSync('unzip', ['-q', '-o', zip, '-d', to]); };
const find = (dir: string, name: RegExp): string => {
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true } as never) as unknown as { name: string; parentPath: string; isFile(): boolean }[]) {
    if (e.isFile() && name.test(e.name) && !e.parentPath.includes('__MACOSX')) return join(e.parentPath, e.name);
  }
  throw new Error('not found: ' + name);
};
unzip('assets-src/universal-base-characters/Universal Base Characters[Standard].zip', join(tmp, 'ubc'));
unzip('assets-src/universal-animation-library/Universal Animation Library[Standard].zip', join(tmp, 'ual'));

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
/** meshopt-compressed: the browser decodes it with three's MeshoptDecoder */
const pack = (d: Document) => d.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

// ---------------------------------------------------------------- bodies

/** The free pack's .gltf files point at textures it doesn't ship: drop those references. */
function stripTextures(src: string, name: string): string {
  const j = JSON.parse(readFileSync(src, 'utf8'));
  for (const k of ['images', 'textures', 'samplers']) delete j[k];
  for (const m of j.materials ?? []) { delete m.normalTexture; delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture; }
  const bin = src.replace(/\.gltf$/, '.bin');
  copyFileSync(bin, join(tmp, name + '.bin'));
  j.buffers[0].uri = name + '.bin';
  const out = join(tmp, name + '.gltf');
  writeFileSync(out, JSON.stringify(j));
  return out;
}

async function body(src: string, name: string, ratio: number): Promise<Document> {
  const doc = await io.read(stripTextures(src, name));
  const root = doc.getRoot();
  // keep the main body only: brows and eyes are painted onto the head instead
  let main = root.listMeshes()[0];
  for (const m of root.listMeshes()) {
    const c = m.listPrimitives()[0].getAttribute('POSITION')!.getCount();
    if (c > main.listPrimitives()[0].getAttribute('POSITION')!.getCount()) main = m;
  }
  for (const n of root.listNodes()) if (n.getMesh() && n.getMesh() !== main) n.dispose();
  for (const m of root.listMeshes()) if (m !== main) m.dispose();
  main.setName(name);
  for (const p of main.listPrimitives()) {
    for (const s of p.listSemantics()) if (!['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'].includes(s)) p.setAttribute(s, null);
  }
  for (const n of root.listNodes()) if (n.getMesh() === main) n.setName(name);
  for (const mat of root.listMaterials()) mat.setName('agent');
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004, lockBorder: false }), prune(), dedup());
  const p = main.listPrimitives()[0];
  console.log(name, 'triangles', p.getIndices()!.getCount() / 3);
  return doc;
}

const base = (s: string) => find(join(tmp, 'ubc'), new RegExp('^' + s + '\\.gltf$'));
const male = await body(base('Superhero_Male_FullBody'), 'male', 0.34);
const female = await body(base('Superhero_Female_FullBody'), 'female', 0.34);
mkdirSync('public/agents', { recursive: true });
for (const [d, n] of [[male, 'male'], [female, 'female']] as const) {
  // not quantized: hair and gear are placed in plain metres around the body's own vertices
  await io.write(`public/agents/${n}.glb`, d);
}

// ---------------------------------------------------------------- hair

/** Hairstyles placed on the bodies (origin at the feet), simplified, gathered in one file. */
const HAIR: [string, number][] = [
  ['Hair_Buzzed', 0.6], ['Hair_SimpleParted', 0.5], ['Hair_Beard', 0.5], ['Hair_Buns', 0.35], ['Hair_Long', 0.35],
  ['Eyebrows_Regular', 0.5], ['Eyebrows_Female', 0.4],
];
{
  const dir = find(join(tmp, 'ubc'), /^Hair_Buns\.gltf$/).replace(/Hair_Buns\.gltf$/, '');
  const docs: Document[] = [];
  for (const [h, ratio] of HAIR) {
    const d = await io.read(stripTextures(join(dir, h + '.gltf'), h));
    const r = d.getRoot();
    for (const n of r.listNodes()) {
      const m = n.getMesh();
      if (!m) continue;
      // bake the node's placement into the vertices
      const w = n.getWorldMatrix();
      for (const p of m.listPrimitives()) {
        for (const sem of p.listSemantics()) if (!['POSITION', 'NORMAL'].includes(sem)) p.setAttribute(sem, null);
        transformPrimitive(p, w);
      }
      m.setName(h);
    }
    for (const n of r.listNodes()) { n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]); if (n.getMesh()) n.setName(h); }
    await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.012 }), prune(), dedup());
    const b = r.listMeshes()[0].listPrimitives()[0].getAttribute('POSITION')!;
    console.log(h, 'triangles', r.listMeshes()[0].listPrimitives()[0].getIndices()!.getCount() / 3, 'y', b.getMin([0, 0, 0])[1].toFixed(2), b.getMax([0, 0, 0])[1].toFixed(2));
    docs.push(d);
  }
  const { mergeDocuments } = await import('@gltf-transform/functions');
  const out = docs[0];
  for (const d of docs.slice(1)) mergeDocuments(out, d);
  const sc = out.getRoot().listScenes();
  for (const s of sc.slice(1)) { for (const c of s.listChildren()) { s.removeChild(c); sc[0].addChild(c); } s.dispose(); }
  const bufs = out.getRoot().listBuffers();
  for (const a of out.getRoot().listAccessors()) a.setBuffer(bufs[0]);
  for (const b of bufs.slice(1)) b.dispose();
  await out.transform(prune(), dedup());
  // not quantized: the game takes the geometry without its node, so positions must be plain metres
  await io.write('public/agents/hair.glb', out);
}

// ---------------------------------------------------------------- animations

const anim = await io.read(find(join(tmp, 'ual'), /^UAL1_Standard\.glb$/));
{
  const root = anim.getRoot();
  for (const a of root.listAnimations()) {
    if (CLIPS.includes(a.getName())) continue;
    for (const c of a.listChannels()) c.dispose();
    for (const s of a.listSamplers()) s.dispose();
    a.dispose();
  }
  for (const a of root.listAnimations()) {
    for (const ch of a.listChannels()) {
      const node = ch.getTargetNode()?.getName() ?? '';
      const path = ch.getTargetPath();
      // bone lengths come from each body; only the pelvis carries height
      if (path === 'scale' || (path === 'translation' && node !== 'pelvis') || node.includes('_leaf')) {
        const s = ch.getSampler(), acc = [s?.getInput(), s?.getOutput()];
        ch.dispose(); s?.dispose();
        for (const x of acc) if (x && x.listParents().every((q) => q.propertyType === 'Root')) x.dispose();
      }
    }
  }
  for (const n of root.listNodes()) if (n.getMesh()) n.setMesh(null);
  for (const m of root.listMeshes()) m.dispose();
  for (const s of root.listSkins()) s.dispose();
  const orphans = () => { for (const x of root.listAccessors()) if (x.listParents().every((q) => q.propertyType === 'Root')) x.dispose(); };
  orphans();
  await anim.transform(resample({ tolerance: 0.0015 }), prune({ keepLeaves: true }), dedup());
  orphans();
  console.log('accessors', root.listAccessors().length);
  console.log('clips', root.listAnimations().map((a) => a.getName()).join(' '));
  await pack(anim);
  console.log('accessors after pack', root.listAccessors().length);
  await io.write('public/agents/anims.glb', anim);
}

// ---------------------------------------------------------------- ground speeds

const rm = await io.read(find(join(tmp, 'ual'), /^UAL1_Standard_RM\.glb$/));
const speeds: Record<string, number> = {};
for (const a of rm.getRoot().listAnimations()) {
  if (!CLIPS.includes(a.getName())) continue;
  for (const ch of a.listChannels()) {
    if (ch.getTargetPath() !== 'translation' || ch.getTargetNode()?.getName() !== 'root') continue;
    const s = ch.getSampler()!, t = s.getInput()!.getArray()!, v = s.getOutput()!.getArray()!;
    const n = t.length, dur = t[n - 1] - t[0];
    // root is in the Blender z-up frame: x and y are the ground plane
    const dx = v[(n - 1) * 3] - v[0], dy = v[(n - 1) * 3 + 1] - v[1], dz = v[(n - 1) * 3 + 2] - v[2];
    speeds[a.getName()] = Math.round(Math.hypot(dx, dy, dz) / Math.max(1e-3, dur) * 100) / 100;
  }
}
writeFileSync('src/render/agentClips.json', JSON.stringify(speeds, null, 2) + '\n');
console.log('speeds', speeds);
for (const f of ['male.glb', 'female.glb', 'hair.glb', 'anims.glb']) console.log(f, Math.round(statSync(join('public/agents', f)).size / 1024), 'KB');
rmSync(tmp, { recursive: true });
