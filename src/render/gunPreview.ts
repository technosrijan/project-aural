import {
  Box3, DirectionalLight, Euler, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3,
} from 'three';
import { gunLibrary, partMesh } from './gunLibrary';
import { gunMaterial, type GunMaterial } from './gunMaterial';
import { gunStudio } from './gunStudio';
import { finished } from './finished';
import type { GameRenderer } from './gameRenderer';
import { decalSheet } from './decalSheet';
import { sightGlass, type SightGlass } from './sightGlass';

/** The turn: a slow swing past the side views, where a gun reads best. */
const turn = (t: number, out: Euler): Euler => out.set(0.12 + 0.05 * Math.sin(t * 0.7), Math.PI / 2 + 0.95 * Math.sin(t * 0.45), 0);

/** How much of the glow behind it a gun may fill at any point of its turn: 1 is the glow's dark rim (.lb-gun-view in lobby.css). */
export const FILL = 0.72;

/**
 * How far back the camera stands so that every one of these points stays inside the glow, an ellipse filling the
 * window, through the whole turn.
 */
export function standBack(points: Vector3[], fov: number, aspect: number, fill = FILL): number {
  const th = Math.tan((fov * Math.PI) / 360), e = new Euler(), v = new Vector3();
  let d = 0.3;
  for (const pitch of [0.07, 0.17]) for (let k = -6; k <= 6; k++) {
    e.set(pitch, Math.PI / 2 + (0.95 * k) / 6, 0);
    for (const p of points) { v.copy(p).applyEuler(e); d = Math.max(d, v.z + Math.hypot(v.x / aspect, v.y) / (th * fill)); }
  }
  return d;
}

/**
 * A gun turning slowly on a stand, for the armory (and later the inspect screen).
 * Drawn by the game's own renderer over the finished frame, through the frame's own (antialiased) picture,
 * so it costs one small extra pass while it shows, no memory and no second WebGL context.
 */
export class GunPreview {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(24, 2, 0.05, 10);
  private readonly mat: GunMaterial;
  private readonly decalMat: GunMaterial;
  private readonly glass: SightGlass = finished(sightGlass(false));
  private readonly spin = new Group();
  private readonly holder = new Group();
  private gun = -1;
  private finish = 0;
  private want = -1;
  private t = 0;
  private readonly box = new Box3();
  private readonly center = new Vector3();
  /** the corners of the gun's parts, round the middle it turns about */
  private corners: Vector3[] = [];
  private fitted = 0;

  constructor(private readonly gfx: GameRenderer) {
    this.mat = finished(gunMaterial(gunStudio(gfx.renderer)));
    this.decalMat = finished(gunMaterial(gunStudio(gfx.renderer), decalSheet()));
    this.mat.envMapIntensity = this.decalMat.envMapIntensity = 1;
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
      // Centre the gun on the stand. It is measured as it was made, whichever way the last one had turned the stand.
      this.holder.position.set(0, 0, 0);
      this.spin.rotation.set(0, 0, 0);
      this.spin.updateMatrixWorld(true);
      const parts = this.holder.children.map((o) => new Box3().setFromObject(o));
      this.box.makeEmpty();
      for (const b of parts) this.box.union(b);
      this.box.getCenter(this.center);
      this.holder.position.copy(this.center).negate();
      this.corners = parts.flatMap(({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z).sub(this.center)))));
      this.fitted = 0;
      this.gun = gun; this.finish = finish;
      this.t = 0;
    }).catch(() => undefined);
  }

  /** Draws into the screen rectangle r (backing-store px, from the top left of the canvas). */
  render(r: { x: number; y: number; w: number; h: number }, dt: number): void {
    if (r.w < 8 || r.h < 8) return;
    this.t += dt;
    turn(this.t, this.spin.rotation);
    const aspect = r.w / r.h;
    if (aspect !== this.fitted) {
      this.fitted = this.camera.aspect = aspect;
      this.camera.position.set(0, 0, standBack(this.corners, this.camera.fov, aspect));
      this.camera.updateProjectionMatrix();
    }
    this.holder.visible = this.gun >= 0 && this.want === this.gun;
    this.gfx.inset(this, r, 0x27313f);
  }
}
