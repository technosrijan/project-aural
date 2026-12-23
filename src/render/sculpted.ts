import { Bone, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Skeleton, SkinnedMesh, Vector3 } from 'three';

/**
 * Our own agents, sculpted in code (scripts/agents) and packed small: a skeleton with each agent's own
 * proportions, and the figure at three levels of detail: a full one for the lobby, a lighter one for
 * matches, and a sparse one for across the map. One draw call each. The colour is on the corners.
 */
interface Head {
  name: string;
  bones: { n: string; p: number; t: [number, number, number]; q: [number, number, number, number] }[];
  /** what stands above the first bone (the pack's z-up turned to y-up) */
  root: number[];
  bind: number[][];
  /** how high the bare skull reaches, in metres */
  top: number;
  lo: number; size: number;
  lods: { points: number; corners: number }[];
}
export interface Sculpted { template: Group; full: BufferGeometry; far: BufferGeometry; top: number; pelvis: number }

export async function loadSculpted(url: string): Promise<Sculpted> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(url + ' ' + res.status);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return readSculpted(buf);
}

export function readSculpted(buf: ArrayBuffer): Sculpted {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head;
  let o = 4 + n;
  const geos = head.lods.map(({ points, corners }) => {
    const g = new BufferGeometry(), p16 = new Uint16Array(buf, o, points * 4); o += points * 8;
    const pos = new Float32Array(points * 3);
    for (let i = 0; i < points; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = head.lo + (p16[i * 4 + k] / 65535) * head.size;
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, o, points * 4), 4, true)); o += points * 4;
    // paint is stored as the eye sees it, and used as light
    const c8 = new Uint8Array(buf, o, points * 4), col = new Uint16Array(points * 4), glow = new Uint8Array(points * 4); o += points * 4;
    for (let i = 0; i < points; i++) { for (let k = 0; k < 3; k++) col[i * 4 + k] = LINEAR[c8[i * 4 + k]]; col[i * 4 + 3] = 65535; glow[i * 4] = c8[i * 4 + 3]; }
    g.setAttribute('color', new BufferAttribute(col, 4, true));
    g.setAttribute('aGlow', new BufferAttribute(glow, 4, true));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(buf, o, points * 4), 4)); o += points * 4;
    g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buf, o, points * 4), 4, true)); o += points * 4;
    g.setIndex(new BufferAttribute(new Uint16Array(buf, o, corners), 1)); o += corners * 2 + (corners % 2) * 2;
    return g;
  });
  const bones = head.bones.map((b) => { const x = new Bone(); x.name = b.n; x.position.fromArray(b.t); x.quaternion.fromArray(b.q); return x; });
  const arm = new Group(); arm.name = 'armature';
  new Matrix4().fromArray(head.root).decompose(arm.position, arm.quaternion, arm.scale);
  head.bones.forEach((b, i) => (b.p < 0 ? arm : bones[b.p]).add(bones[i]));
  const mesh = new SkinnedMesh(geos[1]);
  mesh.name = head.name; mesh.frustumCulled = false;
  const template = new Group();
  template.add(arm, mesh);
  mesh.bind(new Skeleton(bones, head.bind.map((m) => new Matrix4().fromArray(m))), new Matrix4());
  const pel = head.bones.findIndex((b) => b.n === 'pelvis');
  return { template, full: geos[0], far: geos[2] ?? geos[1], top: head.top, pelvis: new Vector3().fromArray(head.bones[pel].t).length() };
}

const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => Math.round(new Color().setRGB(i / 255, 0, 0, 'srgb').r * 65535));
