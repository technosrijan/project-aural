import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';

/** Anything that can say whether a body-sized capsule at a spot would touch the map. */
export interface Solid { overlapsCapsule(pos: Vector3, radius: number, height: number): boolean }
const probe = new Vector3();

/**
 * The Duel fence: four glowing walls around the arena, brightest at the foot and
 * near you, with slow upward bands so it reads as a barrier and not as a wall of
 * the map. One additive draw call, no depth writes, only shown in a Duel.
 * Where the fence runs into or along a building it is left out, so it never
 * flickers on a wall it lies flat against or shows through one.
 */
export class ArenaFence {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private key = '';

  constructor() {
    this.mat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uEye: { value: [0, 0, 0] } },
      vertexShader: /* glsl */ `
        attribute float aU;
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          vUv = vec2(aU, uv.y);
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uEye;
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          float foot = pow(1.0 - vUv.y, 2.2);
          float bands = smoothstep(0.55, 1.0, sin((vUv.y * 9.0 - uTime * 0.9) * 6.2831) * 0.5 + 0.5) * (1.0 - vUv.y);
          float ticks = smoothstep(0.92, 1.0, abs(fract(vUv.x * 0.8) * 2.0 - 1.0));
          float near = 1.0 - smoothstep(3.0, 16.0, distance(vW.xz, uEye.xz));
          float a = (foot * 0.55 + bands * 0.22 + ticks * 0.18 * (1.0 - vUv.y)) * (0.35 + 0.65 * near);
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * a, a);
        }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    this.mesh = new Mesh(new BufferGeometry(), this.mat);
    this.mesh.name = 'arena-fence';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** show: a Duel is on. r: x0, z0, x1, z1. eye: your position. now: ms. */
  update(now: number, show: boolean, r: ArrayLike<number>, ex: number, ey: number, ez: number, solid?: Solid): void {
    this.mesh.visible = show;
    if (!show) return;
    const key = `${r[0]}|${r[1]}|${r[2]}|${r[3]}`;
    if (key !== this.key) { this.key = key; this.build(r[0], r[1], r[2], r[3], solid); }
    this.mat.uniforms.uTime.value = (now / 1000) % 1000;
    const e = this.mat.uniforms.uEye.value as number[];
    e[0] = ex; e[1] = ey; e[2] = ez;
  }

  private build(x0: number, z0: number, x1: number, z1: number, solid?: Solid): void {
    const H = 4, y0 = -0.5, STEP = 0.5;
    const pos: number[] = [], uv: number[] = [], au: number[] = [];
    // walls in order round the rect, in half-metre pieces; aU runs in metres so the ticks are evenly spaced.
    // A piece is left out where a body standing on it would touch the map (a wall on or next to the line).
    const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
    let run = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / STEP));
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n;
        const px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0, qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1;
        if (solid) {
          probe.set((px + qx) / 2, 0.35, (pz + qz) / 2);
          if (solid.overlapsCapsule(probe, 0.3, 2.2)) continue;
        }
        const u0 = run + len * t0, u1 = run + len * t1;
        const quad = [[px, y0, pz, u0, 0], [qx, y0, qz, u1, 0], [qx, y0 + H, qz, u1, 1], [px, y0 + H, pz, u0, 1]];
        for (const k of [0, 1, 2, 0, 2, 3]) { const q = quad[k]; pos.push(q[0], q[1], q[2]); au.push(q[3]); uv.push(0, q[4]); }
      }
      run += len;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setAttribute('aU', new Float32BufferAttribute(au, 1));
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }
}
