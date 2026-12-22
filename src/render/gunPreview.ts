import {
  Box3, Color, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3, type WebGLRenderer,
} from 'three';
import { gunLibrary, partMesh } from './gunLibrary';
import { gunMaterial, type GunMaterial } from './gunMaterial';
import { gunStudio } from './gunStudio';
import { decalSheet } from './decalSheet';
import { sightGlass, type SightGlass } from './sightGlass';

/**
 * A gun turning slowly on a stand, for the armory (and later the inspect screen).
 * Drawn by the game's own renderer into a rectangle of the screen after the frame,
 * so it costs one small extra pass and no second WebGL context.
 */
export class GunPreview {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(24, 2, 0.05, 10);
  private readonly mat: GunMaterial;
  private readonly decalMat: GunMaterial;
  private readonly glass: SightGlass = sightGlass();
  private readonly spin = new Group();
  private readonly holder = new Group();
  private gun = -1;
  private finish = 0;
  private want = -1;
  private t = 0;
  private readonly box = new Box3();
  private readonly size = new Vector3();
  private readonly center = new Vector3();
  private readonly oldClear = new Color();

  constructor(renderer: WebGLRenderer) {
    this.mat = gunMaterial(gunStudio(renderer));
    this.decalMat = gunMaterial(gunStudio(renderer), decalSheet());
    this.mat.envMapIntensity = this.decalMat.envMapIntensity = 1;
    this.glass.frame(1, 1);
    this.scene.add(new HemisphereLight(0xdfe8f5, 0x3a3226, 2.1));
    const key = new DirectionalLight(0xfff2de, 4.4); key.position.set(-1, 1.4, 1.2); this.scene.add(key);
    const rim = new DirectionalLight(0x9fdcff, 2.2); rim.position.set(1.2, 0.6, -1.4); this.scene.add(rim);
    this.spin.add(this.holder);
    this.scene.add(this.spin);
  }

  /** Shows a gun (id), or nothing (-1). Loads it if needed. */
  show(gun: number, finish = 0): void {
    this.want = gun;
    if (gun < 0) { this.holder.clear(); this.gun = -1; return; }
    if (gun === this.gun && finish === this.finish) return;
    void gunLibrary.load(gun).then((a) => {
      if (this.want !== gun) return;
      this.holder.clear();
      for (const name of ['body', 'mag', 'action', 'decal', 'lens']) {
        const p = a.parts.get(name);
        if (!p) continue;
        const { holder, mesh } = partMesh(p, name === 'lens' ? this.glass : name === 'decal' ? this.decalMat : this.mat);
        mesh.renderOrder = name === 'lens' ? 2 : name === 'decal' ? 1 : 0;
        if (name === 'action') { mesh.position.x -= a.pivot[0]; mesh.position.y -= a.pivot[1]; mesh.position.z -= a.pivot[2]; holder.position.set(...a.pivot); }
        this.holder.add(holder);
      }
      this.mat.setFinish(gun, finish); this.decalMat.setFinish(gun, finish);
      // centre the gun on the stand and frame it by its length
      this.holder.position.set(0, 0, 0);
      this.holder.updateMatrixWorld(true);
      this.box.setFromObject(this.holder);
      this.box.getCenter(this.center); this.box.getSize(this.size);
      this.holder.position.copy(this.center).multiplyScalar(-1);
      this.gun = gun; this.finish = finish;
      this.t = 0;
    }).catch(() => undefined);
  }

  /** Draws into the screen rectangle r (backing-store px, from the top left of the canvas; canvasH likewise). */
  render(renderer: WebGLRenderer, r: { x: number; y: number; w: number; h: number }, canvasH: number, dt: number): void {
    if (r.w < 8 || r.h < 8) return;
    this.t += dt;
    // a slow turn that swings past the side views, where a gun reads best
    this.spin.rotation.set(0.12 + 0.05 * Math.sin(this.t * 0.7), Math.PI / 2 + 0.95 * Math.sin(this.t * 0.45), 0);
    const len = Math.max(this.size.z, this.size.y * 2.2, 0.2);
    this.camera.aspect = r.w / r.h;
    const vfov = this.camera.fov * Math.PI / 180;
    const th = Math.tan(vfov / 2);
    const dist = Math.max((len * 0.55) / (th * this.camera.aspect), (this.size.y * 0.8) / th, (len * 0.3) / th);
    this.camera.position.set(0, 0.02, dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    const y = canvasH - r.y - r.h;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    renderer.setScissor(r.x, y, r.w, r.h);
    renderer.setViewport(r.x, y, r.w, r.h);
    renderer.getClearColor(this.oldClear);
    const oldA = renderer.getClearAlpha();
    renderer.setClearColor(0x27313f, 1);
    renderer.clear(true, true, false);
    renderer.setClearColor(this.oldClear, oldA);
    if (this.gun >= 0 && this.want === this.gun) renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    const full = renderer.domElement;
    renderer.setViewport(0, 0, full.width, full.height);
    renderer.autoClear = ac;
  }
}
