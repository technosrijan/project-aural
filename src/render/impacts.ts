import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';

/** A ring buffer of small markers where shots hit the world. One draw call. */
export class ImpactView {
  readonly mesh: InstancedMesh;
  private next = 0;
  private readonly m = new Matrix4();
  constructor(count = 48) {
    this.mesh = new InstancedMesh(new BoxGeometry(0.06, 0.06, 0.06), new MeshBasicMaterial({ color: 0x1b1d22 }), count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'impacts';
  }
  add(p: Vector3): void {
    this.m.makeTranslation(p.x, p.y, p.z);
    this.mesh.setMatrixAt(this.next, this.m);
    this.next = (this.next + 1) % this.mesh.instanceMatrix.count;
    if (this.mesh.count < this.mesh.instanceMatrix.count) this.mesh.count++;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
