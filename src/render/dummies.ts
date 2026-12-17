import {
  CapsuleGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  MeshLambertMaterial, SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY } from '../sim/body';

const BASE = new Color(0x4f6d8f);
const HOVER = new Color(0x7aa7d6);
const HIT = new Color(0xe0453a);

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
    body.deleteAttribute('uv'); head.deleteAttribute('uv');
    const g = mergeGeometries([body, head])!;
    const mat = new MeshLambertMaterial({ color: 0xffffff });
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
