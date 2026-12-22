import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  RingGeometry,
} from 'three';
import type { Drops } from '../sim/drops';

/**
 * Guns lying on the floor: the third-person model of each gun (they come with the agents,
 * see setGuns), at its real size, lying on its side and bobbing gently, with a soft gold ring
 * under it. One draw per gun on the floor (there are only ever a handful) and one
 * for all the rings.
 */
export class DropView {
  readonly group = new Group();
  private geos: BufferGeometry[] = [];
  private readonly meshes: Mesh[] = [];
  private readonly rings: InstancedMesh;
  private readonly ringMat: MeshBasicMaterial;
  private readonly m = new Matrix4();

  constructor(cap: number) {
    const mat = new MeshBasicMaterial({ vertexColors: true, fog: true });
    for (let i = 0; i < cap; i++) {
      const mesh = new Mesh(new BufferGeometry(), mat);
      mesh.visible = false;
      mesh.scale.setScalar(1.35);
      mesh.name = 'drop';
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    const ring = new RingGeometry(0.32, 0.46, 28);
    ring.rotateX(-Math.PI / 2);
    this.ringMat = new MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, fog: true });
    this.rings = new InstancedMesh(ring, this.ringMat, cap);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.rings.name = 'drop-rings';
    this.group.add(this.rings);
  }

  /** Every gun's third-person model, in catalog order. Lit by a fixed light from above and the side, baked into the colours (the material is unlit). */
  setGuns(guns: BufferGeometry[]): void { this.geos = guns.map(shade); }

  update(now: number, d: Drops | null): void {
    let n = 0;
    const t = now / 1000;
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i];
      const g = d ? this.geos[d.gun[i]] : undefined;
      const on = !!d && !!g && i < d.cap && d.active[i] === 1;
      mesh.visible = on;
      if (!on) continue;
      if (mesh.geometry !== g) mesh.geometry = g;
      const bob = 0.16 + Math.sin(t * 2.2 + i) * 0.04;
      mesh.position.set(d.x[i], d.y[i] + bob, d.z[i]);
      // on its side, turning slowly so its outline catches the eye
      mesh.rotation.set(0, d.yaw[i] + t * 0.6, Math.PI / 2, 'YXZ');
      this.m.makeTranslation(d.x[i], d.y[i] + 0.03, d.z[i]);
      this.rings.setMatrixAt(n++, this.m);
    }
    this.rings.count = n;
    this.rings.visible = n > 0;
    if (n) { this.rings.instanceMatrix.needsUpdate = true; this.ringMat.opacity = 0.38 + 0.18 * Math.sin(t * 3.4); }
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/** Multiplies vertex colours by a simple light: brighter on top, darker underneath. */
function shade(g: BufferGeometry): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (!ng.getAttribute('normal')) ng.computeVertexNormals();
  const nrm = ng.getAttribute('normal'), col = ng.getAttribute('color');
  const out = new Float32Array(col.count * 3);
  for (let i = 0; i < col.count; i++) {
    // light from up, a little toward x (the gun lies on its side, so +x faces up on the floor)
    const l = 0.55 + 0.35 * Math.max(0, nrm.getX(i) * 0.8 + nrm.getY(i) * 0.4) + 0.12 * Math.max(0, nrm.getZ(i));
    out[i * 3] = col.getX(i) * l * 1.15; out[i * 3 + 1] = col.getY(i) * l * 1.15; out[i * 3 + 2] = col.getZ(i) * l * 1.15;
  }
  ng.setAttribute('color', new Float32BufferAttribute(out, 3));
  return ng;
}
