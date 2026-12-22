import {
  BufferGeometry, Color, CustomBlending, DataTexture, DynamicDrawUsage, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, RGBAFormat, ShaderMaterial, Vector3,
} from 'three';
import { Cell, FX_GRID, FX_SIZE, fxSheet } from './fxSheet';
import { airLight } from './light';
import { LOOK } from './look';

/**
 * Everything that flies when guns go off. Every piece is a particle in one pool, drawn in
 * one call: glowing and solid ones together, because the blend is "add my colour, then
 * cover this much of what's behind" and a glow simply covers nothing. A particle is
 * written once, when it's born; the graphics chip moves it from there, so a full fight
 * costs the processor next to nothing. Bullet holes are a second pool that stays put.
 */

const STRIDE = 20, MAXP = 420;
const VERT = /* glsl */ `
precision highp float;
attribute vec4 aPos;   // where it's born, when
attribute vec4 aVel;   // its speed, how long it lives
attribute vec4 aShape; // size at birth and at death, picture, turn
attribute vec4 aCol;   // colour, how solid
attribute vec4 aPhys;  // gravity, drag, streak (seconds it trails behind; -1: a beam along aVel), glow 0..1
uniform float uTime;
varying vec2 vUv; varying vec4 vCol; varying float vGlow;
vec3 travel(float t) {
  float k = aPhys.y > 0.01 ? (1.0 - exp(-aPhys.y * t)) / aPhys.y : t;
  return aPos.xyz + aVel.xyz * k - vec3(0.0, 0.5 * aPhys.x * t * t, 0.0);
}
void main() {
  float t = uTime - aPos.w, u = t / aVel.w;
  if (t < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float size = mix(aShape.x, aShape.y, 1.0 - (1.0 - u) * (1.0 - u));
  vec3 w;
  vec2 q = position.xy; // -1..1
  if (aPhys.z != 0.0) {
    // a streak or a beam: from a to b, turned to face you, never thinner than about a pixel
    vec3 b = aPhys.z < 0.0 ? aPos.xyz + aVel.xyz : travel(t), a = aPhys.z < 0.0 ? aPos.xyz : travel(max(0.0, t - aPhys.z));
    vec3 mid = mix(a, b, q.x * 0.5 + 0.5), d = b - a, side = cross(d, cameraPosition - mid);
    float far = distance(cameraPosition, mid);
    w = mid + side / max(1e-5, length(side)) * q.y * max(size, far * 0.0011);
  } else {
    float c = cos(aShape.w), s = sin(aShape.w);
    vec2 o = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * size;
    w = travel(t) + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  float cell = floor(aShape.z);
  vUv = (vec2(mod(cell, ${FX_GRID}.0), floor(cell / ${FX_GRID}.0)) + q * 0.5 + 0.5) / ${FX_GRID}.0;
  // solid things hold, then go; glows die off fast
  float fade = mix(1.0 - smoothstep(0.35, 1.0, u), (1.0 - u) * (1.0 - u), aPhys.w);
  vCol = vec4(aCol.rgb, aCol.a * fade);
  vGlow = aPhys.w;
}
`;
const FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D uSheet;
varying vec2 vUv; varying vec4 vCol; varying float vGlow;
void main() {
  vec2 s = texture2D(uSheet, vUv).rg;
  float a = s.r * vCol.a;
  if (a < 0.004) discard;
  // a glow burns white in its middle; a solid piece takes the sheet's own light and shade
  vec3 c = mix(vCol.rgb * (0.55 + 0.75 * s.g), vCol.rgb + vec3(1.0, 0.92, 0.78) * s.g * 1.3, vGlow);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vGlow));
}
`;

let sheet: DataTexture | null = null;
/** the effects' picture sheet, made once and shared with the gun in your hands */
export function fxTexture(): DataTexture {
  if (sheet) return sheet;
  sheet = new DataTexture(fxSheet(), FX_SIZE, FX_SIZE, RGBAFormat);
  sheet.magFilter = LinearFilter; sheet.minFilter = LinearMipmapLinearFilter; sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}

/** glow: 1 adds light, 0 covers what's behind. trail: seconds of path a streak shows, -1 a beam along its speed. */
interface Bit {
  x: number; y: number; z: number; vx?: number; vy?: number; vz?: number;
  life: number; s0: number; s1?: number; cell: Cell; turn?: number;
  r: number; g: number; b: number; a?: number; fall?: number; drag?: number; trail?: number; glow?: number;
}

class Pool {
  readonly mesh: Mesh;
  private readonly buf = new Float32Array(MAXP * STRIDE);
  private readonly ib = new InstancedInterleavedBuffer(this.buf, STRIDE, 1);
  private readonly mat: ShaderMaterial;
  private next = 0;
  private lo = MAXP; private hi = -1;
  private until = 0;
  /** seconds, counted from when the pool was made, so it stays exact on the graphics chip */
  private readonly t0 = performance.now();
  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ib.setUsage(DynamicDrawUsage);
    ['aPos', 'aVel', 'aShape', 'aCol', 'aPhys'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(this.ib, 4, i * 4)));
    for (let i = 0; i < MAXP; i++) { this.buf[i * STRIDE + 3] = -1e6; this.buf[i * STRIDE + 7] = 1; }
    g.instanceCount = MAXP;
    this.mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 }, uSheet: { value: fxTexture() } },
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: 2,
    });
    this.mesh = new Mesh(g as BufferGeometry, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'particles';
  }
  add(p: Bit, now: number): void {
    const i = this.next; this.next = (this.next + 1) % MAXP;
    const o = i * STRIDE, d = this.buf, t = (now - this.t0) / 1000;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = t;
    d[o + 4] = p.vx ?? 0; d[o + 5] = p.vy ?? 0; d[o + 6] = p.vz ?? 0; d[o + 7] = p.life;
    d[o + 8] = p.s0; d[o + 9] = p.s1 ?? p.s0; d[o + 10] = p.cell + 0.5; d[o + 11] = p.turn ?? 0;
    d[o + 12] = p.r; d[o + 13] = p.g; d[o + 14] = p.b; d[o + 15] = p.a ?? 1;
    d[o + 16] = p.fall ?? 0; d[o + 17] = p.drag ?? 0; d[o + 18] = p.trail ?? 0; d[o + 19] = p.glow ?? 0;
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
    this.until = Math.max(this.until, now + p.life * 1000);
  }
  /** stops the clock at this moment, for pictures (tests) */
  hold = 0;
  update(real: number): void {
    const now = this.hold || real;
    this.mat.uniforms.uTime.value = (now - this.t0) / 1000;
    this.mesh.visible = now < this.until;
    if (this.hi >= 0) {
      this.ib.clearUpdateRanges();
      this.ib.addUpdateRange(this.lo * STRIDE, (this.hi - this.lo + 1) * STRIDE);
      this.ib.needsUpdate = true;
      this.lo = MAXP; this.hi = -1;
    }
  }
  clear(): void { for (let i = 0; i < MAXP; i++) this.buf[i * STRIDE + 3] = -1e6; this.lo = 0; this.hi = MAXP - 1; this.until = 0; }
}

const Z = new Vector3(0, 0, 1);
const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpR = new Quaternion(), tmpP = new Vector3(), tmpS = new Vector3(), tmpD = new Vector3();

/** Bullet holes: they stay until the pool comes round again. */
class Holes {
  readonly mesh: InstancedMesh;
  private next = 0;
  private readonly look: InstancedBufferAttribute;
  constructor(n = 96) {
    const g = new PlaneGeometry(1, 1);
    this.look = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute('aLook', this.look);
    const mat = new ShaderMaterial({
      uniforms: { uSheet: { value: fxTexture() } }, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
attribute vec4 aLook; varying vec2 vUv; varying vec3 vC;
void main() {
  vUv = (vec2(mod(floor(aLook.w), ${FX_GRID}.0), floor(aLook.w / ${FX_GRID}.0)) + uv) / ${FX_GRID}.0;
  vC = aLook.rgb;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `
precision mediump float;
uniform sampler2D uSheet; varying vec2 vUv; varying vec3 vC;
void main() {
  vec2 s = texture2D(uSheet, vUv).rg;
  gl_FragColor = vec4(vC * s.g * 1.35, s.r);
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new InstancedMesh(g, mat, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.look.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'decals';
  }
  add(px: number, py: number, pz: number, nx: number, ny: number, nz: number, size: number, cell: Cell, c: Color, turn: number): void {
    const i = this.next;
    tmpQ.setFromUnitVectors(Z, tmpD.set(nx, ny, nz)).multiply(tmpR.setFromAxisAngle(Z, turn));
    tmpP.set(px + nx * 0.006, py + ny * 0.006, pz + nz * 0.006);
    this.mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS.set(size, size, 1)));
    this.look.setXYZW(i, c.r, c.g, c.b, cell + 0.5);
    this.next = (this.next + 1) % this.mesh.instanceMatrix.count;
    if (this.mesh.count < this.mesh.instanceMatrix.count) this.mesh.count++;
    this.mesh.instanceMatrix.needsUpdate = true; this.look.needsUpdate = true;
  }
  clear(): void { this.mesh.count = 0; this.next = 0; }
}

/** what a bullet hit, for how it bursts, marks and sounds */
export const enum Surface { Stone = 0, Wood = 1, Metal = 2, Glass = 3, Soft = 4 }

const air = new Float32Array(18), here = new Color(), tint = new Color();

export class Effects {
  /** Textures to upload at load, so the first shot doesn't stall a frame. */
  get textures() { return [fxTexture()]; }
  readonly holes = new Holes();
  readonly bits = new Pool();
  readonly meshes = [this.holes.mesh, this.bits.mesh];
  private seed = 3;
  /** is this point in the sun? (set by the game) */
  sunny: (x: number, y: number, z: number) => boolean = () => false;
  /** 0..1 */
  private r01(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** -1..1 */
  private r11(): number { return this.r01() * 2 - 1; }

  update(now: number): void { this.bits.update(now); }
  clear(): void { this.holes.clear(); this.bits.clear(); }

  /** The light falling on dust and chips at a point facing n, into `here`. */
  private lightAt(x: number, y: number, z: number, nx: number, ny: number, nz: number): Color {
    if (!airLight(x + nx * 0.3, y + ny * 0.3, z + nz * 0.3, air)) return here.setRGB(0.7, 0.68, 0.64);
    const at = (c: number) => {
      const X = nx >= 0 ? air[c] : air[3 + c], Y = ny >= 0 ? air[6 + c] : air[9 + c], Zz = nz >= 0 ? air[12 + c] : air[15 + c], up = air[6 + c];
      return (X * nx * nx + Y * ny * ny + Zz * nz * nz) * 0.7 + up * 0.3;
    };
    here.setRGB(at(0), at(1), at(2)).lerp(LOOK.sky, 0.15);
    if (this.sunny(x + nx * 0.2, y + ny * 0.2, z + nz * 0.2)) { const s = LOOK.sun, k = 0.35 + 0.35 * Math.max(0, nx * LOOK.sunDir.x + ny * LOOK.sunDir.y + nz * LOOK.sunDir.z); here.r += s.r * k; here.g += s.g * k; here.b += s.b * k; }
    return here;
  }

  /** A bullet's path: a short bright line racing from the muzzle to where it lands. */
  tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, now: number, bright: number): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    if (l < 1.5) return;
    const sp = 360, k = sp / l;
    this.bits.add({ x: ax, y: ay, z: az, vx: dx * k, vy: dy * k, vz: dz * k, life: Math.max(0.02, l / sp), s0: 0.016 + 0.01 * bright, cell: Cell.Streak,
      r: 1.6 * bright, g: 0.95 * bright, b: 0.36 * bright, a: 1, trail: 0.026, glow: 1 }, now);
  }

  /** The line a sniper's shot leaves hanging in the air for a moment. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, now: number, r: number, g: number, b: number): void {
    this.bits.add({ x: ax, y: ay, z: az, vx: bx - ax, vy: by - ay, vz: bz - az, life: 0.42, s0: 0.022, s1: 0.045, cell: Cell.Streak, r, g, b, a: 0.55, trail: -1, glow: 1 }, now);
  }

  /** Someone else's muzzle flash. dx..dz: which way the gun points. */
  muzzle(x: number, y: number, z: number, dx: number, dy: number, dz: number, size: number, quiet: boolean, now: number): void {
    const B = this.bits;
    if (!quiet) {
      B.add({ x: x + dx * 0.05, y: y + dy * 0.05, z: z + dz * 0.05, life: 0.055, s0: 0.3 * size, s1: 0.36 * size, cell: (Cell.FlashA + Math.floor(this.r01() * 3)) as Cell, turn: this.r01() * 6.3, r: 1.5, g: 0.72, b: 0.2, glow: 1 }, now);
      B.add({ x, y, z, vx: dx * 0.62 * size, vy: dy * 0.62 * size, vz: dz * 0.62 * size, life: 0.05, s0: 0.1 * size, cell: Cell.Jet, r: 1.4, g: 0.6, b: 0.16, trail: -1, glow: 1 }, now);
      B.add({ x, y, z, life: 0.07, s0: 0.55 * size, cell: Cell.Glow, r: 0.5, g: 0.26, b: 0.08, a: 0.7, glow: 1 }, now);
    }
    this.lightAt(x, y, z, 0, 1, 0);
    B.add({ x: x + dx * 0.1, y, z: z + dz * 0.1, vx: dx * 1.1 + this.r11() * 0.2, vy: 0.35, vz: dz * 1.1 + this.r11() * 0.2, life: 0.55, s0: 0.05, s1: 0.26, cell: (Cell.PuffA + Math.floor(this.r01() * 3)) as Cell, turn: this.r01() * 6.3, r: here.r * 0.8, g: here.g * 0.8, b: here.b * 0.82, a: 0.26, drag: 3 }, now);
  }

  /** The wisp that curls off your own muzzle; amount grows with the spray. */
  wisp(x: number, y: number, z: number, amount: number, now: number): void {
    this.lightAt(x, y, z, 0, 1, 0);
    this.bits.add({ x, y, z, vx: this.r11() * 0.12, vy: 0.4, vz: this.r11() * 0.12, life: 0.7, s0: 0.02, s1: 0.13, cell: (Cell.PuffA + Math.floor(this.r01() * 3)) as Cell, turn: this.r01() * 6.3,
      r: here.r, g: here.g, b: here.b, a: 0.13 * amount, drag: 1.5 }, now);
  }

  /** A bullet into the world: colour is the surface's own, dist how far from your eye, mark: leave a hole. */
  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: Surface, colour: Color, dist: number, big: number, now: number): void {
    const B = this.bits, L = this.lightAt(x, y, z, nx, ny, nz), near = dist < 32;
    tint.copy(colour).multiply(L);
    const cell = kind === Surface.Metal ? Cell.HoleMetal : kind === Surface.Wood ? Cell.HoleWood : Cell.HoleStone;
    if (kind !== Surface.Glass) this.holes.add(x, y, z, nx, ny, nz, (kind === Surface.Metal ? 0.1 : kind === Surface.Wood ? 0.15 : 0.17) * (0.85 + 0.35 * this.r01()) * big, cell, tint, kind === Surface.Wood ? this.r11() * 0.12 : this.r01() * 6.3);
    // the strike itself: a point of light, so you see where every bullet lands
    B.add({ x: x + nx * 0.03, y: y + ny * 0.03, z: z + nz * 0.03, life: 0.07, s0: (kind === Surface.Metal ? 0.2 : 0.12) * big + dist * 0.003, cell: kind === Surface.Metal ? Cell.FlashC : Cell.Glow, turn: this.r01() * 6.3,
      r: 1.3, g: 0.75, b: 0.3, a: kind === Surface.Metal ? 1 : 0.75, glow: 1 }, now);
    if (kind === Surface.Metal || kind === Surface.Glass) {
      const n = near ? 6 : 3;
      for (let k = 0; k < n; k++) {
        const sp = 2.5 + this.r01() * 5;
        B.add({ x: x + nx * 0.02, y: y + ny * 0.02, z: z + nz * 0.02, vx: (nx + this.r11() * 0.9) * sp, vy: (ny + this.r11() * 0.9 + 0.35) * sp, vz: (nz + this.r11() * 0.9) * sp, life: 0.16 + this.r01() * 0.26, s0: 0.011, s1: 0.004,
          cell: Cell.Streak, r: kind === Surface.Glass ? 0.6 : 1.8, g: kind === Surface.Glass ? 0.9 : 0.95, b: kind === Surface.Glass ? 1.1 : 0.3, fall: 14, drag: 1, trail: 0.028, glow: 1 }, now);
      }
      return;
    }
    // dust thrown straight off the wall, then hanging
    const soft = kind === Surface.Soft ? 1.7 : kind === Surface.Wood ? 0.6 : 1;
    const dr = tint.r * 0.75 + L.r * 0.26, dg = tint.g * 0.75 + L.g * 0.24, db = tint.b * 0.75 + L.b * 0.21;
    for (let k = 0; k < (near ? 3 : 1); k++) {
      const sp = (k === 0 ? 2.6 : 1.1) * (0.7 + 0.6 * this.r01());
      B.add({ x: x + nx * 0.04, y: y + ny * 0.04, z: z + nz * 0.04, vx: (nx + this.r11() * 0.35) * sp, vy: (ny + this.r11() * 0.35) * sp + 0.25, vz: (nz + this.r11() * 0.35) * sp, life: 0.4 + 0.35 * this.r01(), s0: 0.04 * soft, s1: (0.16 + 0.12 * this.r01()) * soft * big,
        cell: (Cell.PuffA + k % 3) as Cell, turn: this.r01() * 6.3, r: dr, g: dg, b: db, a: k === 0 ? 0.62 : 0.4, drag: 6 }, now);
    }
    if (!near) return;
    // chips and splinters
    for (let k = 0; k < (kind === Surface.Soft ? 2 : 4); k++) {
      const sp = 1.6 + this.r01() * 3.4, w = kind === Surface.Wood;
      B.add({ x: x + nx * 0.02, y: y + ny * 0.02, z: z + nz * 0.02, vx: (nx + this.r11() * 0.7) * sp, vy: (ny + this.r11() * 0.6 + 0.4) * sp, vz: (nz + this.r11() * 0.7) * sp, life: 0.35 + this.r01() * 0.35, s0: (w ? 0.012 : 0.013) + this.r01() * 0.012, cell: w ? Cell.Streak : (Cell.ChipA + (k & 1)) as Cell, turn: this.r01() * 6.3,
        r: tint.r * 1.05, g: tint.g, b: tint.b * 0.95, fall: 13, trail: w ? 0.016 : 0 }, now);
    }
    if (kind === Surface.Stone) for (let k = 0; k < 2; k++) {
      const sp = 3 + this.r01() * 4;
      B.add({ x, y, z, vx: (nx + this.r11() * 0.8) * sp, vy: (ny + this.r11() * 0.8 + 0.3) * sp, vz: (nz + this.r11() * 0.8) * sp, life: 0.13 + this.r01() * 0.1, s0: 0.008, cell: Cell.Streak, r: 1.5, g: 0.7, b: 0.22, fall: 12, trail: 0.022, glow: 1 }, now);
    }
  }

  /** A bullet into someone. dx..dz: the way it was flying. */
  body(x: number, y: number, z: number, dx: number, dy: number, dz: number, head: boolean, shield: boolean, kill: boolean, dist: number, now: number): void {
    const B = this.bits, far = 1 + Math.max(0, dist - 15) * 0.02;
    // red for a hit, gold for the head, pale blue while the shield takes it: the same three colours the hit marker uses
    const c = shield && !kill ? [0.06, 0.5, 1.0] : head ? [1.3, 0.55, 0.05] : [0.8, 0.02, 0.02], hot = head || (shield && !kill) ? 0.45 : 0;
    B.add({ x, y, z, vx: -dx * 0.6, vy: -dy * 0.6, vz: -dz * 0.6, life: head || kill ? 0.16 : 0.11, s0: 0.07 * far, s1: (head || kill ? 0.3 : 0.17) * far, cell: head ? Cell.FlashC : Cell.Splash, turn: this.r01() * 6.3, r: c[0], g: c[1], b: c[2], a: 0.95, glow: hot }, now);
    if (head || (shield && !kill)) B.add({ x, y, z, life: 0.2, s0: 0.05 * far, s1: 0.34 * far, cell: Cell.Ring, r: c[0], g: c[1], b: c[2], a: 0.85, glow: hot }, now);
    const n = kill ? 9 : head ? 6 : 4;
    for (let k = 0; k < n; k++) {
      const sp = 1.6 + this.r01() * 3.2, fwd = k % 3 === 0 ? 0.9 : -0.7;
      B.add({ x, y, z, vx: (dx * fwd + this.r11() * 0.8) * sp, vy: (dy * fwd + this.r11() * 0.7 + 0.45) * sp, vz: (dz * fwd + this.r11() * 0.8) * sp, life: 0.24 + this.r01() * 0.24, s0: (0.013 + 0.008 * this.r01()) * far, s1: 0.004,
        cell: Cell.Streak, r: c[0], g: c[1], b: c[2], a: 0.95, fall: 11, trail: 0.03, glow: hot }, now);
    }
    if (kill) {
      // the last hit rings: light, a wave opening round it, and splinters carried on by the shot. All of it is
      // gone in a third of a second, so it never hides whoever comes next
      B.add({ x, y, z, life: 0.13, s0: 0.5 * far, s1: 0.95 * far, cell: Cell.Glow, r: 1.6, g: head ? 1.05 : 0.5, b: head ? 0.4 : 0.42, a: 0.95, glow: 1 }, now);
      for (let k = 0; k < (head ? 2 : 1); k++) B.add({ x, y, z, life: 0.24 + k * 0.1, s0: 0.1 * far, s1: (0.85 + k * 0.45) * far, cell: Cell.Ring, r: head ? 1.5 : 1.35, g: head ? 0.85 : 0.2, b: head ? 0.2 : 0.18, a: 0.9 - k * 0.35, glow: 0.8 }, now);
      for (let k = 0; k < (head ? 14 : 9); k++) {
        const sp = 2.6 + this.r01() * 4.2;
        B.add({ x, y, z, vx: (dx * 0.8 + this.r11() * 0.75) * sp, vy: (dy * 0.6 + this.r11() * 0.6 + 0.4) * sp, vz: (dz * 0.8 + this.r11() * 0.75) * sp, life: 0.2 + this.r01() * 0.2, s0: (0.022 + 0.02 * this.r01()) * far, s1: 0.004,
          cell: k % 2 ? Cell.ChipA : Cell.ChipB, turn: this.r01() * 6.3, r: 1.5, g: head ? 0.95 : 0.4, b: head ? 0.3 : 0.32, a: 1, drag: 2.5, fall: 7, glow: 0.9 }, now);
      }
    }
    if (!shield || kill) B.add({ x, y, z, vx: dx * 0.8, vy: 0.2, vz: dz * 0.8, life: 0.4, s0: 0.05 * far, s1: 0.24 * far, cell: Cell.PuffB, turn: this.r01() * 6.3, r: 0.42, g: 0.03, b: 0.03, a: 0.42, drag: 4 }, now);
  }

  /** The charge going off: fire, a rolling cloud and burning pieces. (The shock ball itself is charge.ts's.) */
  blast(x: number, y: number, z: number, now: number): void {
    const B = this.bits;
    B.add({ x, y: y + 1, z, life: 0.35, s0: 3, s1: 9, cell: Cell.Glow, r: 1.6, g: 0.8, b: 0.3, glow: 1 }, now);
    B.add({ x, y: y + 0.6, z, life: 0.6, s0: 1, s1: 13, cell: Cell.Ring, r: 1.2, g: 0.7, b: 0.35, a: 0.8, glow: 1 }, now);
    for (let k = 0; k < 26; k++) {
      const a = k * 2.4 + this.r01(), sp = 3 + 8 * this.r01(), up = 1 + 6 * this.r01();
      if (k < 12) B.add({ x, y: y + 0.6, z, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp, life: 0.3 + 0.35 * this.r01(), s0: 0.7, s1: 2.1, cell: (Cell.PuffA + k % 3) as Cell, turn: a, r: 1.7, g: 0.62 + 0.3 * this.r01(), b: 0.14, a: 0.95, drag: 4, glow: 0.75 }, now);
      B.add({ x, y: y + 0.8, z, vx: Math.cos(a) * sp * 0.8, vy: up, vz: Math.sin(a) * sp * 0.8, life: 1.6 + this.r01(), s0: 0.6, s1: 2.6 + this.r01(), cell: (Cell.PuffA + k % 3) as Cell, turn: a, r: 0.13, g: 0.115, b: 0.105, a: 0.62, drag: 2.4, fall: -0.6 }, now);
    }
    for (let k = 0; k < 40; k++) {
      const a = this.r01() * 6.283, sp = 6 + 12 * this.r01();
      B.add({ x, y: y + 0.5, z, vx: Math.cos(a) * sp, vy: 3 + 9 * this.r01(), vz: Math.sin(a) * sp, life: 0.5 + 0.8 * this.r01(), s0: 0.03, s1: 0.008, cell: Cell.Streak, r: 1.9, g: 0.85, b: 0.25, fall: 12, drag: 0.8, trail: 0.04, glow: 1 }, now);
    }
  }

  /** Dust from a landing or a hard stop at someone's feet. */
  thud(x: number, y: number, z: number, amount: number, now: number): void {
    this.lightAt(x, y, z, 0, 1, 0);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * 6.283 + this.r11() * 0.4, sp = 1.4 * amount;
      this.bits.add({ x: x + Math.cos(a) * 0.15, y: y + 0.06, z: z + Math.sin(a) * 0.15, vx: Math.cos(a) * sp, vy: 0.3, vz: Math.sin(a) * sp, life: 0.55, s0: 0.05, s1: 0.22 * amount, cell: (Cell.PuffA + k % 3) as Cell, turn: this.r01() * 6.3,
        r: here.r * 0.75, g: here.g * 0.72, b: here.b * 0.66, a: 0.3, drag: 4 }, now);
    }
  }
}
