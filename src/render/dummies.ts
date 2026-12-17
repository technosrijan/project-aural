import {
  BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Float32BufferAttribute,
  InstancedBufferAttribute, InstancedMesh, Matrix4, SphereGeometry,
} from 'three';
import { characterMaterial } from './charMat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY } from '../sim/body';

const BASE = new Color(1, 1, 1);
const HOVER = new Color(1.35, 1.45, 1.6);
const HIT = new Color(2.2, 0.6, 0.5);

function paint(g: BufferGeometry, hex: number, glow: number): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  const n = ng.getAttribute('position').count, c = new Color(hex);
  const col = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new Float32BufferAttribute(col, 3));
  ng.setAttribute('aGlow', new Float32BufferAttribute(gl, 1));
  return ng;
}

/** All dummies in one instanced draw call. Colour flags hover (crosshair on it) and hits. */
export class DummyView {
  readonly mesh: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly c = new Color();
  private readonly hitUntil: Float64Array;

  constructor(count: number) {
    // drawn exactly as the hit shape: capsule from the feet to BODY.top, head sphere
    const body = new CapsuleGeometry(BODY.radius, BODY.top - 2 * BODY.radius, 4, 10);
    body.translate(0, BODY.top / 2, 0);
    const head = new SphereGeometry(BODY.headRadius, 12, 8);
    head.translate(0, BODY.headY, 0);
    // training robot: slate body, a glowing band for eyes, a chest light and a base ring
    const band = new CylinderGeometry(BODY.headRadius * 1.02, BODY.headRadius * 1.02, 0.045, 14, 1, true);
    band.translate(0, BODY.headY, 0);
    const chest = new CylinderGeometry(0.06, 0.06, 0.02, 10);
    chest.rotateX(Math.PI / 2); chest.translate(0, 1.18, -BODY.radius + 0.005);
    const ring = new CylinderGeometry(BODY.radius + 0.02, BODY.radius + 0.02, 0.04, 16, 1, true);
    ring.translate(0, 0.9, 0);
    const g = mergeGeometries([
      paint(body, 0x56657a, 0), paint(head, 0x3b4656, 0), paint(band, 0x58e1ff, 1),
      paint(chest, 0x58e1ff, 1), paint(ring, 0x2b333e, 0),
    ])!;
    const mat = characterMaterial({ rim: 0.4, rimColor: 0xdff4ff });
    this.mesh = new InstancedMesh(g, mat, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.mesh.instanceColor.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'dummies';
    this.hitUntil = new Float64Array(count);
  }

  flash(i: number, now: number): void { if (i >= 0 && i < this.hitUntil.length) this.hitUntil[i] = now + 110; }

  /** xyz: interpolated feet positions (3 floats each, from `offset`). hover: index under the crosshair or -1. */
  update(xyz: Float32Array, offset: number, hover: number, now: number): void {
    const n = this.mesh.count;
    for (let i = 0; i < n; i++) {
      const k = (offset + i) * 3;
      this.m.makeTranslation(xyz[k], xyz[k + 1], xyz[k + 2]);
      this.mesh.setMatrixAt(i, this.m);
      this.c.copy(now < this.hitUntil[i] ? HIT : i === hover ? HOVER : BASE);
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
