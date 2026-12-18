import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh,
  MeshBasicMaterial, SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The Strike charge on the ground (dropped or planted): one small merged mesh with
 * a light strip that pulses faster as the fuse runs down, and the blast when it
 * goes off. One draw call each, and only while there is something to show.
 */
export class ChargeView {
  readonly mesh: Mesh;
  readonly blast: Mesh;
  private readonly mat: MeshBasicMaterial;
  private readonly blastMat: MeshBasicMaterial;
  private blastAt = -1;
  private readonly base = new Color(1, 1, 1);

  constructor() {
    const parts: BufferGeometry[] = [];
    const add = (g: BufferGeometry, hex: number, x: number, y: number, z: number) => {
      g.translate(x, y, z);
      const ng = g.index ? g.toNonIndexed() : g;
      ng.deleteAttribute('uv'); ng.deleteAttribute('normal');
      const c = new Color(hex), n = ng.getAttribute('position').count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      ng.setAttribute('color', new Float32BufferAttribute(a, 3));
      parts.push(ng);
    };
    add(new BoxGeometry(0.42, 0.16, 0.3), 0x2a2d33, 0, 0.08, 0);
    add(new BoxGeometry(0.36, 0.03, 0.24), 0x4a4f58, 0, 0.175, 0);
    add(new BoxGeometry(0.3, 0.035, 0.05), 0xff5a3c, 0, 0.2, 0.06); // light strip
    add(new BoxGeometry(0.1, 0.05, 0.08), 0xffc04a, -0.1, 0.205, -0.07); // keypad
    add(new CylinderGeometry(0.012, 0.012, 0.3, 6), 0x1b1d21, 0.15, 0.33, -0.09); // aerial
    add(new BoxGeometry(0.03, 0.03, 0.03), 0xff3b2f, 0.15, 0.49, -0.09);
    this.mat = new MeshBasicMaterial({ vertexColors: true, fog: true });
    this.mesh = new Mesh(mergeGeometries(parts), this.mat);
    this.mesh.name = 'charge';
    this.mesh.visible = false;
    this.blastMat = new MeshBasicMaterial({ color: 0xffb070, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    this.blast = new Mesh(new SphereGeometry(1, 20, 12), this.blastMat);
    this.blast.name = 'blast';
    this.blast.visible = false;
  }

  /** show: draw it at x,y,z. fuseLeft: seconds to the blast (planted), or -1. */
  update(now: number, show: boolean, x: number, y: number, z: number, fuseLeft: number): void {
    this.mesh.visible = show;
    if (show) {
      this.mesh.position.set(x, y + 0.02, z);
      // the strip blinks, faster near the end
      const hz = fuseLeft < 0 ? 0.6 : fuseLeft < 5 ? 6 : fuseLeft < 15 ? 2.5 : 1.2;
      const on = Math.sin(now / 1000 * hz * Math.PI * 2) > 0 ? 1.35 : 0.85;
      this.mat.color.copy(this.base).multiplyScalar(on);
    }
    if (this.blastAt >= 0) {
      const t = (now - this.blastAt) / 900;
      if (t >= 1) { this.blastAt = -1; this.blast.visible = false; }
      else {
        const s = 2 + 12 * (1 - (1 - t) * (1 - t));
        this.blast.scale.setScalar(s);
        this.blastMat.opacity = 0.85 * (1 - t);
        this.blast.visible = true;
      }
    }
  }

  explode(now: number, x: number, y: number, z: number): void {
    this.blastAt = now;
    this.blast.position.set(x, y + 0.5, z);
  }
}
