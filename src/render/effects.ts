import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';

/**
 * Shot effects, all pooled, four draw calls in total, nothing allocated per shot:
 *  - tracers: short bright streaks that fly from the muzzle to the hit,
 *  - decals: bullet marks on walls (ring buffer, oldest reused),
 *  - puffs: a quick flash where a shot lands (dust on walls, red on bodies),
 *  - sparks: a few hot streaks off a wall hit.
 */

const Z = new Vector3(0, 0, 1);
const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpP = new Vector3(), tmpS = new Vector3(), tmpD = new Vector3();
const tmpC = new Color();
const HIDE = new Matrix4().makeScale(0, 0, 0);

class Tracers {
  readonly mesh: InstancedMesh;
  private readonly n: number;
  private next = 0;
  private readonly sx: Float32Array; // start
  private readonly dir: Float32Array;
  private readonly len: Float32Array; // full path length
  private readonly born: Float64Array;
  private readonly bright: Float32Array;
  private readonly speed = 420;
  private readonly streak = 7;

  constructor(n = 40) {
    this.n = n;
    const g = new BoxGeometry(1, 1, 1);
    g.translate(0, 0, 0.5); // unit box from z 0 to 1, scaled along its length
    const mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    this.mesh = new InstancedMesh(g, mat, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'tracers';
    this.sx = new Float32Array(n * 3); this.dir = new Float32Array(n * 3);
    this.len = new Float32Array(n); this.born = new Float64Array(n).fill(-1e9); this.bright = new Float32Array(n);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, HIDE);
  }

  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, now: number, bright: number): void {
    const i = this.next; this.next = (this.next + 1) % this.n;
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1;
    this.sx[i * 3] = ax; this.sx[i * 3 + 1] = ay; this.sx[i * 3 + 2] = az;
    this.dir[i * 3] = dx / l; this.dir[i * 3 + 1] = dy / l; this.dir[i * 3 + 2] = dz / l;
    this.len[i] = l; this.born[i] = now; this.bright[i] = bright;
  }

  update(now: number): void {
    for (let i = 0; i < this.n; i++) {
      const age = (now - this.born[i]) / 1000;
      const l = this.len[i];
      const head = Math.min(l, age * this.speed);
      const tail = Math.max(0, head - this.streak);
      if (age < 0 || tail >= l - 0.01 || age > 1) { this.mesh.setMatrixAt(i, HIDE); continue; }
      const d = tmpD.set(this.dir[i * 3], this.dir[i * 3 + 1], this.dir[i * 3 + 2]);
      tmpP.set(this.sx[i * 3], this.sx[i * 3 + 1], this.sx[i * 3 + 2]).addScaledVector(d, tail);
      tmpQ.setFromUnitVectors(Z, d);
      const w = 0.018 + 0.006 * this.bright[i];
      tmpS.set(w, w, head - tail);
      this.mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS));
      const f = this.bright[i];
      this.mesh.setColorAt(i, tmpC.setRGB(1.0 * f, 0.82 * f, 0.45 * f));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

function spotTexture(inner: string, outer: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, inner); grd.addColorStop(0.35, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

class Decals {
  readonly mesh: InstancedMesh;
  private next = 0;
  constructor(n = 64) {
    const mat = new MeshBasicMaterial({
      map: spotTexture('rgba(18,18,20,0.95)', 'rgba(18,18,20,0)'), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), mat, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'decals';
  }
  add(px: number, py: number, pz: number, nx: number, ny: number, nz: number, size: number): void {
    const n = tmpD.set(nx, ny, nz);
    tmpQ.setFromUnitVectors(Z, n);
    tmpP.set(px + nx * 0.006, py + ny * 0.006, pz + nz * 0.006);
    tmpS.set(size, size, 1);
    this.mesh.setMatrixAt(this.next, tmpM.compose(tmpP, tmpQ, tmpS));
    this.next = (this.next + 1) % this.mesh.instanceMatrix.count;
    if (this.mesh.count < this.mesh.instanceMatrix.count) this.mesh.count++;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

class Puffs {
  readonly mesh: InstancedMesh;
  private next = 0;
  private readonly n: number;
  private readonly at: Float32Array;
  private readonly born: Float64Array;
  private readonly col: Float32Array;
  private readonly cam = new Quaternion();
  constructor(n = 24) {
    this.n = n;
    const mat = new MeshBasicMaterial({ map: spotTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true,
      blending: AdditiveBlending, depthWrite: false, fog: false });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), mat, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'puffs';
    this.at = new Float32Array(n * 3); this.born = new Float64Array(n).fill(-1e9); this.col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, HIDE);
  }
  add(x: number, y: number, z: number, r: number, g: number, b: number, now: number): void {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.at[i * 3] = x; this.at[i * 3 + 1] = y; this.at[i * 3 + 2] = z;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.born[i] = now;
  }
  update(now: number, camQ: Quaternion): void {
    this.cam.copy(camQ);
    for (let i = 0; i < this.n; i++) {
      const t = (now - this.born[i]) / 110;
      if (t < 0 || t >= 1) { this.mesh.setMatrixAt(i, HIDE); continue; }
      const s = 0.12 + 0.22 * t, f = (1 - t) * (1 - t);
      tmpP.set(this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]);
      tmpS.set(s, s, s);
      this.mesh.setMatrixAt(i, tmpM.compose(tmpP, this.cam, tmpS));
      this.mesh.setColorAt(i, tmpC.setRGB(this.col[i * 3] * f, this.col[i * 3 + 1] * f, this.col[i * 3 + 2] * f));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** Hot sparks that fly off a wall hit and fall: short streaks along their velocity. */
class Sparks {
  readonly mesh: InstancedMesh;
  private readonly n: number;
  private next = 0;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly t: Float32Array;
  private last = 0;
  private seed = 3;
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647 * 2 - 1; }

  constructor(n = 48) {
    this.n = n;
    const g = new BoxGeometry(1, 1, 1);
    g.translate(0, 0, 0.5);
    const mat = new MeshBasicMaterial({ color: 0xffc46a, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    this.mesh = new InstancedMesh(g, mat, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'sparks';
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.t = new Float32Array(n).fill(9);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, HIDE);
  }

  /** count sparks at a hit point, thrown off the surface normal */
  add(x: number, y: number, z: number, nx: number, ny: number, nz: number, count: number): void {
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.n;
      const sp = 3 + Math.abs(this.rnd()) * 4;
      let dx = nx + this.rnd() * 0.8, dy = ny + this.rnd() * 0.8 + 0.3, dz = nz + this.rnd() * 0.8;
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      this.p[i * 3] = x + nx * 0.02; this.p[i * 3 + 1] = y + ny * 0.02; this.p[i * 3 + 2] = z + nz * 0.02;
      this.v[i * 3] = dx * sp; this.v[i * 3 + 1] = dy * sp; this.v[i * 3 + 2] = dz * sp;
      this.t[i] = 0;
    }
  }

  update(now: number): void {
    const dt = this.last > 0 ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    for (let i = 0; i < this.n; i++) {
      if (this.t[i] > 0.22) { if (this.t[i] < 8) { this.mesh.setMatrixAt(i, HIDE); this.t[i] = 9; } continue; }
      this.t[i] += dt;
      const o = i * 3;
      this.v[o + 1] -= 14 * dt;
      this.p[o] += this.v[o] * dt; this.p[o + 1] += this.v[o + 1] * dt; this.p[o + 2] += this.v[o + 2] * dt;
      const vx = this.v[o], vy = this.v[o + 1], vz = this.v[o + 2], sp = Math.hypot(vx, vy, vz) || 1;
      const d = tmpD.set(vx / sp, vy / sp, vz / sp);
      tmpQ.setFromUnitVectors(Z, d);
      const life = 1 - this.t[i] / 0.22;
      const w = 0.012 * life + 0.003;
      tmpS.set(w, w, sp * 0.022);
      tmpP.set(this.p[o], this.p[o + 1], this.p[o + 2]).addScaledVector(d, -sp * 0.022);
      this.mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Effects {
  /** Textures to upload at load, so the first bullet mark doesn't stall a frame. */
  get textures() { return [(this.decals.mesh.material as MeshBasicMaterial).map!, (this.puffs.mesh.material as MeshBasicMaterial).map!]; }
  readonly tracers = new Tracers();
  readonly decals = new Decals();
  readonly puffs = new Puffs();
  readonly sparks = new Sparks();
  readonly meshes = [this.decals.mesh, this.tracers.mesh, this.puffs.mesh, this.sparks.mesh];
  update(now: number, camQ: Quaternion): void {
    this.tracers.update(now);
    this.sparks.update(now);
    this.puffs.update(now, camQ);
  }
}
