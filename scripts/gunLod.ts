/**
 * The small third-person version of a gun, for the guns agents hold: the body,
 * magazine and action welded together and simplified to a few hundred triangles,
 * painted with the gun's default finish (colour times baked shade per vertex, plus a
 * glow flag for trim), flat-shaded, moved so the grip sits at the origin with the
 * muzzle toward +z (what agents.ts expects), and scaled to the agents' proportions.
 */
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { slotTable } from '../src/arsenal/palette';

export const TP_SCALE = 0.72;
export const TP_TRIS = 700;

export async function thirdPersonLod(parts: Map<string, BufferGeometry>, gun: number, gripR: number[]): Promise<BufferGeometry> {
  await MeshoptSimplifier.ready;
  const tab = slotTable(gun, 0), col = new Color();
  const pos: number[] = [], rgb: number[] = [], glow: number[] = [], idx: number[] = [];
  const key = new Map<string, number>();
  for (const name of ['body', 'mag', 'action']) {
    const g = parts.get(name);
    if (!g) continue;
    const p = g.getAttribute('position'), s = g.getAttribute('aSlot'), d = g.getAttribute('aDetail'), ix = g.getIndex()!;
    const local: number[] = [];
    for (let i = 0; i < p.count; i++) {
      // weld by position only, so the simplifier sees one connected surface
      const k = `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
      let v = key.get(k);
      if (v === undefined) {
        v = pos.length / 3;
        key.set(k, v);
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        const t = tab[Math.round(s.getX(i))];
        col.setHex(t.color);
        const sh = Math.min(1.2, d.getX(i) * 1.5);
        rgb.push(col.r * sh, col.g * sh, col.b * sh);
        glow.push(t.glow);
      }
      local.push(v);
    }
    for (let i = 0; i < ix.count; i++) idx.push(local[ix.getX(i)]);
  }
  const positions = new Float32Array(pos);
  const [simple] = MeshoptSimplifier.simplify(new Uint32Array(idx), positions, 3, Math.min(idx.length, TP_TRIS * 3), 0.05, ['Prune']);
  // kept indexed (small on the wire); the game draws it flat-shaded
  const used = new Map<number, number>();
  const order: number[] = [];
  const index = new Uint32Array(simple.length);
  for (let i = 0; i < simple.length; i++) {
    const v = simple[i];
    let u = used.get(v);
    if (u === undefined) { u = order.length; used.set(v, u); order.push(v); }
    index[i] = u;
  }
  const P = new Float32Array(order.length * 3), C = new Float32Array(order.length * 3), G = new Float32Array(order.length);
  order.forEach((v, i) => {
    P.set(positions.subarray(v * 3, v * 3 + 3), i * 3);
    C[i * 3] = rgb[v * 3]; C[i * 3 + 1] = rgb[v * 3 + 1]; C[i * 3 + 2] = rgb[v * 3 + 2];
    G[i] = glow[v];
  });
  const out = new BufferGeometry();
  out.setIndex(new BufferAttribute(order.length > 65535 ? index : new Uint16Array(index), 1));
  out.setAttribute('position', new BufferAttribute(P, 3));
  out.setAttribute('color', new Float32BufferAttribute(C, 3));
  out.setAttribute('aGlow', new Float32BufferAttribute(G, 1));
  // grip to the origin, muzzle to +z, agent scale
  const g = new Vector3(gripR[0], gripR[1], gripR[2]);
  const m = new Matrix4().makeTranslation(-g.x, -g.y, -g.z)
    .premultiply(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)))
    .premultiply(new Matrix4().makeScale(TP_SCALE, TP_SCALE, TP_SCALE));
  out.applyMatrix4(m);
  out.computeVertexNormals();
  return out;
}
