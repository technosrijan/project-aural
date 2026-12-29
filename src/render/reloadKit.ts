import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bend, bones, skin, BONES, type Pose, type Rigid, type Skin } from './handPose';
import { CHAMBERS, RING } from '../arsenal/reloads';

/**
 * What only a reload shows (public/guns/reload.glb, drawn in scripts/guns/reload.py): two gloves whose
 * fingers bend, the ends of the magazines that sit inside the guns and the mouths they go into, loose
 * shells and rounds, a revolver's loader and crane. It arrives after the gun and the hands, and until then a
 * reload is played with the sculpted hands. The gloves are bent on the CPU, about 2,700 points each, and only
 * while a reload has them off the gun.
 */
export class ReloadKit {
  readonly root = new Group();
  ready = false;
  private readonly shapes = new Map<string, BufferGeometry>();
  private readonly fits = new Map<string, Matrix4>();
  private skin!: Skin;
  private readonly gloves: Mesh[] = [];
  private readonly rows = new Float64Array(BONES * 12);
  /** loose things on screen, reused from one reload to the next */
  private readonly pool: Mesh[] = [];
  private used = 0;

  constructor(private readonly mat: Material, private readonly gunMat: Material) { this.root.visible = false; }

  async load(): Promise<void> {
    const base = (import.meta as any).env?.BASE_URL ?? '/';
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}guns/reload.glb`);
    gltf.scene.updateMatrixWorld(true);
    for (const node of gltf.scene.children) node.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const g = m.geometry, data = g.getAttribute('color');
      g.setAttribute('aData', data); g.deleteAttribute('color');
      (m.material as Material).dispose();
      this.shapes.set(node.name, g); this.fits.set(node.name, m.matrixWorld.clone());
    });
    this.glovesFrom(this.shapes.get('hand')!, this.fits.get('hand')!);
    this.shapes.delete('hand');
    this.shapes.set('load', this.ring(this.shapes.get('cart')!));
    this.fits.set('load', new Matrix4());
    this.ready = true;
  }

  private glovesFrom(g: BufferGeometry, fit: Matrix4): void {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), N = p.count;
    const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), e = fit.elements;
    for (let i = 0; i < N; i++) {
      // the file is quantized; its scale is the same along every axis, so directions stay as they are
      pos[i * 3] = p.getX(i) * e[0] + e[12]; pos[i * 3 + 1] = p.getY(i) * e[5] + e[13]; pos[i * 3 + 2] = p.getZ(i) * e[10] + e[14];
      nor[i * 3] = n.getX(i); nor[i * 3 + 1] = n.getY(i); nor[i * 3 + 2] = n.getZ(i);
    }
    this.skin = skin(pos, nor, (i) => uv.getX(i), (i) => uv.getY(i));
    for (let h = 0; h < 2; h++) {
      const b = new BufferGeometry();
      b.setAttribute('position', new BufferAttribute(pos.slice(), 3).setUsage(DynamicDrawUsage));
      b.setAttribute('normal', new BufferAttribute(nor.slice(), 3).setUsage(DynamicDrawUsage));
      b.setAttribute('aData', g.getAttribute('aData')); b.setIndex(g.index);
      const m = new Mesh(b, this.mat);
      m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false;
      this.gloves.push(m); this.root.add(m);
    }
  }

  /** The loader's rounds as one mesh: a round, set out in a ring. */
  private ring(one: BufferGeometry): BufferGeometry {
    const p = one.getAttribute('position'), n = one.getAttribute('normal'), a = one.getAttribute('aData'), ix = one.index!, e = this.fits.get('cart')!.elements, N = p.count;
    const pos = new Float32Array(N * 3 * CHAMBERS), nor = new Float32Array(N * 3 * CHAMBERS), dat = new Float32Array(N * 4 * CHAMBERS), idx = new Uint16Array(ix.count * CHAMBERS);
    for (let c = 0; c < CHAMBERS; c++) {
      const t = 2 * Math.PI * c / CHAMBERS, x = Math.cos(t) * RING, y = Math.sin(t) * RING;
      for (let i = 0; i < N; i++) {
        const o = (c * N + i) * 3;
        pos[o] = p.getX(i) * e[0] + e[12] + x; pos[o + 1] = p.getY(i) * e[5] + e[13] + y; pos[o + 2] = p.getZ(i) * e[10] + e[14];
        nor[o] = n.getX(i); nor[o + 1] = n.getY(i); nor[o + 2] = n.getZ(i);
        dat.set([a.getX(i), a.getY(i), a.getZ(i), a.getW(i)], (c * N + i) * 4);
      }
      for (let i = 0; i < ix.count; i++) idx[c * ix.count + i] = ix.getX(i) + c * N;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('aData', new BufferAttribute(dat, 4)); g.setIndex(new BufferAttribute(idx, 1));
    return g;
  }

  has(what: string): boolean { return this.shapes.has(what); }

  /** A new frame: nothing out yet. */
  begin(): void { this.used = 0; for (const g of this.gloves) g.visible = false; }
  /** Anything not asked for this frame is put away. */
  end(): void { for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false; this.root.visible = this.used > 0 || this.gloves.some((g) => g.visible); }

  /** A loose thing at a place in front of the eye. */
  put(what: string, at: Matrix4): void {
    const g = this.shapes.get(what);
    if (!g) return;
    let m = this.pool[this.used];
    if (!m) { m = new Mesh(g, this.gunMat); m.matrixAutoUpdate = false; m.frustumCulled = false; this.pool.push(m); this.root.add(m); }
    m.geometry = g; m.visible = true; m.matrix.multiplyMatrices(at, this.fits.get(what)!); this.used++;
  }

  /** A bent hand at a place in front of the eye; the right one is the left one's mirror. */
  glove(right: boolean, at: Matrix4, pose: Pose): void {
    const m = this.gloves[right ? 1 : 0], p = m.geometry.getAttribute('position') as BufferAttribute, n = m.geometry.getAttribute('normal') as BufferAttribute;
    bend(this.skin, bones(pose, this.rows), p.array as Float32Array, n.array as Float32Array);
    p.needsUpdate = n.needsUpdate = true;
    m.matrix.copy(at); if (right) m.matrix.scale(FLIP);
    m.visible = true;
  }

  /** Draws everything once far out of sight, so the first reload has nothing left to send to the graphics chip. */
  prime(): void {
    this.begin();
    const far = new Matrix4().makeTranslation(0, -500, 0);
    for (const w of this.shapes.keys()) this.put(w, far);
    for (const g of this.gloves) { g.matrix.copy(far); g.visible = true; }
    this.end();
  }

  get triangles(): number { return this.gloves.reduce((s, g) => s + (g.visible ? g.geometry.index!.count / 3 : 0), 0); }
}
const FLIP = new Vector3(-1, 1, 1);

/** a place told in plain numbers, as three.js wants it */
export function matrixOf(r: Rigid, out: Matrix4): Matrix4 { return out.compose(P.set(r.p[0], r.p[1], r.p[2]), Q.set(r.q[0], r.q[1], r.q[2], r.q[3]), ONE); }
const P = new Vector3(), ONE = new Vector3(1, 1, 1), Q = new Quaternion();
