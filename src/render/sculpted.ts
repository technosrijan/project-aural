import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, Group, LinearMipmapLinearFilter, Matrix4, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, SRGBColorSpace, Texture, Vector3, VectorKeyframeTrack, type KeyframeTrack } from 'three';

/**
 * Our own agents, sculpted in code or remade from a painted 3D model (scripts/agents), and packed small: a skeleton with each agent's own
 * proportions, and the figure at three levels of detail: a full one for the lobby, a lighter one for
 * matches, and a sparse one for across the map. One draw call each. A sculpted one has its colour on the corners; a painted one carries one picture inside its file.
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
  /** a painted model's picture (WebP): where in the file it starts, and how long it is; every corner then has a place in it */
  picture?: [number, number];
  /** its own movement: per bone how many turns and where they start; hips: the pelvis's place, the same way; pace: ground speed it matches (m/s) */
  clips: { name: string; dur: number; turns: [number, number, number][]; hips: [number, number]; pace?: number }[];
}
export interface Sculpted { picture: Texture | null; template: Group; full: BufferGeometry; far: BufferGeometry; top: number; pelvis: number; clips: AnimationClip[]; pace: Record<string, number> }

export async function loadSculpted(url: string): Promise<Sculpted> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(url + ' ' + res.status);
  const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), s = readSculpted(buf);
  if (s.paint) s.picture = await pictureOf(s.paint);
  return s;
}

/** A model's picture, ready for the graphics chip: smaller copies of it are used further away. */
async function pictureOf(webp: Uint8Array<ArrayBuffer>): Promise<Texture> {
  const t = new Texture(await createImageBitmap(new Blob([webp], { type: 'image/webp' }), { colorSpaceConversion: 'none' }));
  t.flipY = false; t.colorSpace = SRGBColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function readSculpted(buf: ArrayBuffer): Sculpted & { paint: Uint8Array<ArrayBuffer> | null } {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head;
  let o = 4 + n;
  const data = o;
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
    if (head.picture) { g.setAttribute('uv', new BufferAttribute(new Uint16Array(buf, o, points * 2), 2, true)); o += points * 4; }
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
  const times = (k: number, dur: number) => Float32Array.from({ length: k }, (_, i) => (k > 1 ? (i / (k - 1)) * dur : 0)), pace: Record<string, number> = {};
  const clips = (head.clips ?? []).map((c) => {
    const tracks: KeyframeTrack[] = c.turns.map(([b, k, at]) => {
      const q = new Int16Array(buf.slice(data + at, data + at + k * 8));
      return new QuaternionKeyframeTrack(head.bones[b].n + '.quaternion', times(k, c.dur) as unknown as number[], Float32Array.from(q, (v) => v / 32767) as unknown as number[]);
    });
    const [k, at] = c.hips;
    tracks.push(new VectorKeyframeTrack('pelvis.position', times(k, c.dur) as unknown as number[], new Float32Array(buf.slice(data + at, data + at + k * 12)) as unknown as number[]));
    if (c.pace) pace[c.name] = c.pace;
    return new AnimationClip(c.name, c.dur, tracks);
  });
  const paint = head.picture ? new Uint8Array(buf, data + head.picture[0], head.picture[1]) : null;
  return { picture: null, paint, template, clips, pace, full: geos[0], far: geos[2] ?? geos[1], top: head.top, pelvis: new Vector3().fromArray(head.bones[pel].t).length() };
}

const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => Math.round(new Color().setRGB(i / 255, 0, 0, 'srgb').r * 65535));
