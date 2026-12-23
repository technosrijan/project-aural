import { Group, Matrix4, Vector3, type WebGLRenderer } from 'three';
import { decalSheet } from './decalSheet';
import { gunLibrary, partMesh } from './gunLibrary';
import { gunMaterial, type GunMaterial } from './gunMaterial';
import { gunStudio } from './gunStudio';
import { sightGlass } from './sightGlass';

/**
 * The gun an agent holds in the lobby: the one you see in your own hands in a match, in full detail and
 * with its finish. A match draws the small third-person guns instead. Its frame is theirs: the grip at the
 * origin, the muzzle toward +z.
 */
export class HeldGun {
  readonly root = new Group();
  private readonly mat: GunMaterial;
  private readonly decal: GunMaterial;
  private readonly glass = sightGlass(false);
  private want = -1;
  private gun = -1;
  private finish = -1;

  constructor(renderer: WebGLRenderer) {
    this.mat = gunMaterial(gunStudio(renderer));
    this.decal = gunMaterial(gunStudio(renderer), decalSheet());
    this.root.matrixAutoUpdate = false;
    this.root.visible = false;
  }

  /** whether it is on show (its file has arrived) */
  get ready(): boolean { return this.gun >= 0 && this.gun === this.want; }

  /** at: where a third-person gun would sit; size: how much smaller those are drawn */
  show(id: number, finish: number, at: Matrix4, size: number): void {
    if (id === this.want && finish === this.finish) return;
    this.want = id; this.finish = finish;
    void gunLibrary.load(id).then((a) => {
      if (this.want !== id || this.finish !== finish) return;
      if (this.gun !== id) {
        this.root.clear();
        for (const name of ['body', 'mag', 'action', 'decal', 'lens']) {
          const p = a.parts.get(name);
          if (!p) continue;
          const { holder, mesh } = partMesh(p, name === 'lens' ? this.glass : name === 'decal' ? this.decal : this.mat);
          mesh.renderOrder = name === 'lens' ? 2 : name === 'decal' ? 1 : 0;
          if (name === 'action') { mesh.position.x -= a.pivot[0]; mesh.position.y -= a.pivot[1]; mesh.position.z -= a.pivot[2]; holder.position.set(...a.pivot); }
          this.root.add(holder);
        }
        const g = a.points.gripR, k = new Vector3(size, size, size);
        this.root.matrix.copy(at).multiply(new Matrix4().makeRotationY(Math.PI).scale(k)).multiply(new Matrix4().makeTranslation(-g[0], -g[1], -g[2]));
        this.root.matrixWorldNeedsUpdate = true;
        this.gun = id;
      }
      this.mat.setFinish(id, finish); this.decal.setFinish(id, finish);
      this.root.visible = true;
    }).catch(() => { if (this.want === id) this.want = this.gun; });
  }
}
