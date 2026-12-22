import {
  BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Float32BufferAttribute,
  InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, SphereGeometry, Vector2,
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
    // a training robot, its outline kept to the hit shape: a weighted foot, a stem, a padded body with a
    // target on its chest, shoulder pads, and a head with a glowing band to aim for
    const r = BODY.radius, H = BODY.headY, hr = BODY.headRadius;
    const turned = (pts: [number, number][], seg = 18) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);
    const disc = (rad: number, z: number, y = 1.08) => { const g = new CylinderGeometry(rad, rad, 0.012, 20); g.rotateX(Math.PI / 2); g.translate(0, y, z); return g; };
    const at = (g: BufferGeometry, x: number, y: number, z: number, rz = 0) => { if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };
    const visor = new CylinderGeometry(hr * 1.03, hr * 1.03, 0.05, 18, 1, true); visor.translate(0, H + 0.012, 0);
    const g = mergeGeometries([
      paint(turned([[0, 0], [r, 0], [r, 0.05], [r - 0.05, 0.1], [0.09, 0.13], [0.075, 0.2], [0.075, 0.5], [0.12, 0.56]]), 0x2b333e, 0),
      paint(turned([[r + 0.004, 0.018], [r + 0.004, 0.036]]), 0x58e1ff, 1),
      paint(turned([[0.12, 0.54], [0.2, 0.6], [0.255, 0.7], [0.27, 0.78]]), 0x3b4656, 0),
      paint(turned([[0.268, 0.78], [0.292, 0.8], [r, 0.92], [r, 1.12], [0.285, 1.24], [0.24, 1.33], [0.15, 1.395], [0.085, 1.41]]), 0xe9e2d2, 0),
      paint(turned([[r + 0.006, 0.86], [r + 0.006, 0.9]]), 0xf0803a, 0),
      paint(turned([[0.08, 1.4], [0.062, 1.42], [0.062, 1.5]], 12), 0x2b333e, 0),
      paint(at(new CapsuleGeometry(0.075, 0.1, 3, 10), 0.27, 1.25, 0, 0.5), 0xf0803a, 0), paint(at(new CapsuleGeometry(0.075, 0.1, 3, 10), -0.27, 1.25, 0, -0.5), 0xf0803a, 0),
      // the target: the way a bot faces is -z
      paint(disc(0.135, -r - 0.002), 0x2b333e, 0), paint(disc(0.112, -r - 0.006), 0xf4efe4, 0), paint(disc(0.074, -r - 0.01), 0xf0803a, 0), paint(disc(0.034, -r - 0.014), 0x58e1ff, 1),
      paint(at(new SphereGeometry(hr, 18, 12), 0, H, 0), 0x3b4656, 0), paint(visor, 0x58e1ff, 1),
      paint(turned([[hr * 0.62, H + hr * 0.8], [hr * 0.5, H + hr * 0.9], [0, H + hr * 1.02]], 14), 0xf0803a, 0),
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
