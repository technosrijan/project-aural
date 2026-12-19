/**
 * Turns a built gun (src/arsenal/models) into what the game draws: shared vertices
 * welded, and two baked values per vertex in aDetail:
 *   x  shade x ambient occlusion (0..1.5, stored /1.5): how much sky each vertex sees,
 *      ray-cast against the whole gun, so parts shadow each other where they meet
 *   y  edge wear: chamfers and sharp exposed edges, where paint rubs off to metal
 * Used by bakeGuns.ts and renderGun.ts (node only).
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Ray, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';

const RAYS = 40;

/** Directions spread over the upper half of a sphere (Fibonacci), cosine-weighted. */
function hemi(n: number): Vector3[] {
  const out: Vector3[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const r = Math.sqrt(t), a = i * ga;
    out.push(new Vector3(r * Math.cos(a), Math.sqrt(1 - t), r * Math.sin(a)));
  }
  return out;
}
const DIRS = hemi(RAYS);

export function weldAndBake(parts: Map<string, BufferGeometry>): Map<string, BufferGeometry> {
  // everything together for the occlusion rays (hands included: they shade the gun too)
  const all = mergeGeometries([...parts.values()].map((g) => {
    const c = new BufferGeometry();
    c.setAttribute('position', g.getAttribute('position'));
    return c;
  }), false)!;
  const bvh = new MeshBVH(all);
  const mesh = new Mesh(all, new MeshBasicMaterial({ side: DoubleSide }));
  (mesh.geometry as any).boundsTree = bvh;
  const ray = new Ray(), t = new Vector3(), b = new Vector3(), d = new Vector3(), up = new Vector3();

  const out = new Map<string, BufferGeometry>();
  for (const [name, g0] of parts) {
    const g = mergeVertices(g0, 1e-5);
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), shade = g.getAttribute('aShade'), slot = g.getAttribute('aSlot');
    const n = pos.count;
    const detail = new Uint8Array(n * 2), slots = new Uint8Array(n);
    const p = new Vector3(), nn = new Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i); nn.fromBufferAttribute(nor, i).normalize();
      // tangent frame around the normal
      up.set(Math.abs(nn.y) < 0.9 ? 0 : 1, Math.abs(nn.y) < 0.9 ? 1 : 0, 0);
      t.crossVectors(up, nn).normalize(); b.crossVectors(nn, t);
      let open = 0;
      for (const h of DIRS) {
        d.set(0, 0, 0).addScaledVector(t, h.x).addScaledVector(nn, h.y).addScaledVector(b, h.z);
        ray.origin.copy(p).addScaledVector(nn, 0.0004);
        ray.direction.copy(d);
        const hit = bvh.raycastFirst(ray, DoubleSide);
        if (!hit || hit.distance > 0.06) open++;
        else open += Math.min(1, hit.distance / 0.06) * 0.6;
      }
      const ao = 0.35 + 0.65 * Math.pow(open / RAYS, 0.85);
      const ax = Math.max(Math.abs(nn.x), Math.abs(nn.y), Math.abs(nn.z));
      // chamfers and rounded edges wear first, but only where the edge is exposed
      const edge = Math.min(1, Math.max(0, (0.985 - ax) / 0.2));
      const wear = edge * Math.max(0, (open / RAYS - 0.5) * 2);
      detail[i * 2] = Math.round(Math.min(1, (shade.getX(i) * ao) / 1.5) * 255);
      detail[i * 2 + 1] = Math.round(Math.min(1, wear) * 255);
      slots[i] = Math.round(slot.getX(i));
    }
    const o = new BufferGeometry();
    o.setIndex(g.getIndex());
    o.setAttribute('position', pos);
    o.setAttribute('normal', nor);
    o.setAttribute('aSlot', new BufferAttribute(slots, 1));
    o.setAttribute('aDetail', new BufferAttribute(detail, 2, true));
    out.set(name, o);
  }
  mesh.geometry.dispose();
  return out;
}
