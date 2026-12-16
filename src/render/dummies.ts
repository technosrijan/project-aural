import {
  CapsuleGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  MeshLambertMaterial, SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Target dummy dimensions (metres), shared with the hit test. */
export const DUMMY = {
  radius: 0.32,
  height: 1.72,       // feet to top of body capsule
  headRadius: 0.13,
  headY: 1.6,
  chestY: 1.25,
};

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
    const body = new CapsuleGeometry(DUMMY.radius, DUMMY.height - 2 * DUMMY.radius - 0.28, 4, 10);
    body.translate(0, (DUMMY.height - 0.28) / 2, 0);
    const head = new SphereGeometry(DUMMY.headRadius, 12, 8);
    head.translate(0, DUMMY.headY, 0);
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

  flash(i: number, now: number): void { this.hitUntil[i] = now + 110; }

  /** xz: interpolated positions (x, z pairs). hover: index under the crosshair or -1. */
  update(xz: Float32Array, hover: number, now: number): void {
    const n = this.mesh.count;
    for (let i = 0; i < n; i++) {
      this.m.makeTranslation(xz[i * 2], 0, xz[i * 2 + 1]);
      this.mesh.setMatrixAt(i, this.m);
      this.c.copy(now < this.hitUntil[i] ? HIT : i === hover ? HOVER : BASE);
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
