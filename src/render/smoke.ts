import {
  CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RingGeometry,
  ShaderMaterial, Vector3,
} from 'three';
import { SMOKE_LIFT, type Smokes } from '../sim/smoke';

const VERT = /* glsl */ `
attribute vec2 aSmoke; // x: opacity 0..1, y: seed
varying vec3 vN;
varying vec3 vW;
varying float vFade;
varying float vSeed;
varying float vLump;
uniform float uTime;

float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash(i), n100 = hash(i + vec3(1,0,0)), n010 = hash(i + vec3(0,1,0)), n110 = hash(i + vec3(1,1,0));
  float n001 = hash(i + vec3(0,0,1)), n101 = hash(i + vec3(1,0,1)), n011 = hash(i + vec3(0,1,1)), n111 = hash(i + vec3(1,1,1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

void main() {
  vSeed = aSmoke.y;
  vFade = aSmoke.x;
  vec3 p = position;
  // slow churning lumps so the edge never reads as a perfect ball
  float t = uTime * 0.25 + vSeed * 17.0;
  float l = noise(p * 2.1 + vec3(t, t * 0.7, -t)) * 0.65 + noise(p * 4.3 - vec3(t)) * 0.35;
  vLump = l;
  p *= 0.9 + l * 0.22;
  // flatten the bottom a little so it sits on the floor
  if (p.y < -0.4) p.y = mix(p.y, -0.4, 0.5);
  vec4 w = instanceMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vN;
varying vec3 vW;
varying float vFade;
varying float vSeed;
varying float vLump;
uniform vec3 uColor;
uniform vec3 uShade;
uniform float uTime;

float bayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float i = q.x + q.y * 4.0;
  // 4x4 ordered dither thresholds
  return mod(i * 7.0 + floor(i / 4.0) * 5.0, 16.0) / 16.0;
}

float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void main() {
  // fading out: dither away pixels instead of blending, so the smoke stays opaque and needs no sorting
  if (bayer(gl_FragCoord.xy) > vFade) discard;
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  float sun = clamp(dot(n, normalize(vec3(-0.45, 1.0, 0.3))) * 0.5 + 0.5, 0.0, 1.0);
  // billowing: soft mottling over the surface, lighter on top, a pale rim where the puff turns away
  float mott = vnoise(vW * 1.3 + vec3(0.0, -uTime * 0.12, vSeed * 9.0)) * 0.6 + vnoise(vW * 3.1 - vec3(uTime * 0.05)) * 0.4;
  float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
  float up = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  float body = (0.74 + 0.26 * vLump) * (0.86 + 0.24 * mott) * (0.9 + 0.14 * up);
  vec3 c = mix(uShade, uColor, sun) * body;
  c = mix(c, uColor * 1.12, smoothstep(0.55, 1.0, rim) * 0.45);
  // from inside, everything is the same flat grey
  if (!gl_FrontFacing) c = uShade * 1.05;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

const mat4 = new Matrix4();
const q = new Quaternion();
const sv = new Vector3();
const pv = new Vector3();
const cv = new Vector3();
/** puffs in one smoke: offset x, y, z and radius, as fractions of the smoke's radius (none reaches past it) */
const PUFFS: readonly (readonly [number, number, number, number])[] = [
  [0, -0.04, 0, 0.8], [0.42, -0.12, 0.1, 0.56], [-0.36, -0.1, 0.28, 0.6], [-0.1, -0.12, -0.44, 0.55],
  [0.18, 0.28, -0.12, 0.6], [-0.22, 0.24, 0.12, 0.55],
];

/**
 * Draws smokes (up to 8, one instanced draw), canisters in flight and the landing
 * marker while you hold a smoke ready.
 */
export class SmokeView {
  readonly group = new Group();
  private readonly balls: InstancedMesh;
  private readonly attr: InstancedBufferAttribute;
  private readonly cans: InstancedMesh;
  private readonly mat: ShaderMaterial;
  private readonly marker: Group;
  private readonly area: Mesh;

  constructor(private readonly smokes: Smokes, color = 0xb2bac6) {
    const geo = new IcosahedronGeometry(1, 2);
    this.attr = new InstancedBufferAttribute(new Float32Array(smokes.cap * PUFFS.length * 2), 2);
    this.attr.setUsage(DynamicDrawUsage);
    geo.setAttribute('aSmoke', this.attr);
    const c = new MeshBasicMaterial({ color }).color;
    this.mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide,
      uniforms: { uTime: { value: 0 }, uColor: { value: c.clone() }, uShade: { value: c.clone().multiplyScalar(0.62) } },
    });
    this.balls = new InstancedMesh(geo, this.mat, smokes.cap * PUFFS.length);
    this.balls.instanceMatrix.setUsage(DynamicDrawUsage);
    this.balls.frustumCulled = false;
    this.balls.count = 0;
    this.group.add(this.balls);

    this.cans = new InstancedMesh(new CylinderGeometry(0.06, 0.06, 0.24, 8), new MeshLambertMaterial({ color: 0x3fd0c0 }), smokes.cap);
    this.cans.instanceMatrix.setUsage(DynamicDrawUsage);
    this.cans.frustumCulled = false;
    this.cans.count = 0;
    this.group.add(this.cans);

    this.marker = new Group();
    const ringMat = new MeshBasicMaterial({ color: 0x5ff2e0, transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide });
    const dot = new Mesh(new RingGeometry(0.18, 0.3, 24), ringMat);
    dot.rotation.x = -Math.PI / 2;
    this.marker.add(dot);
    this.area = new Mesh(new RingGeometry(0.94, 1, 48), new MeshBasicMaterial({
      color: 0x5ff2e0, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide,
    }));
    this.area.rotation.x = -Math.PI / 2;
    this.area.scale.setScalar(smokes.def.radius);
    this.marker.add(this.area);
    this.marker.visible = false;
    this.group.add(this.marker);
  }

  get meshes(): (InstancedMesh | Group)[] { return [this.group]; }

  /** Makes everything visible for one compile at load, then hides it again. */
  warm(fn: () => void): void {
    this.balls.count = 1; this.cans.count = 1; this.marker.visible = true;
    fn();
    this.balls.count = 0; this.cans.count = 0; this.marker.visible = false;
  }

  /**
   * t: sim time in ticks (fractional, interpolated). Returns how deep the camera
   * is inside a smoke (0 outside, 1 at the centre), for the veil.
   */
  update(t: number, now: number, eye: Vector3): number {
    const sm = this.smokes, d = sm.def;
    this.mat.uniforms.uTime.value = now / 1000;
    let n = 0, c = 0, veil = 0;
    const arr = this.attr.array as Float32Array;
    for (let i = 0; i < sm.cap; i++) {
      if (sm.endTick[i] < t) continue;
      if (sm.canister(i, t, pv)) {
        q.setFromAxisAngle(sv.set(1, 0, 0), t * 0.4 + i);
        mat4.compose(pv, q, sv.set(1, 1, 1));
        this.cans.setMatrixAt(c++, mat4);
        continue;
      }
      const s = sm.size(i, t);
      if (s <= 0) continue;
      const r = d.radius * s;
      pv.set(sm.x[i], sm.y[i] + SMOKE_LIFT, sm.z[i]);
      const op = sm.opacity(i, t);
      // a cluster of puffs, turned a little per smoke, so the cloud has a lumpy outline instead of one ball
      const turn = i * 1.7;
      for (let k = 0; k < PUFFS.length; k++) {
        const [px, py, pz, pr] = PUFFS[k];
        const c0 = Math.cos(turn), s0 = Math.sin(turn);
        q.setFromAxisAngle(sv.set(0, 1, 0), turn + k);
        mat4.compose(cv.set(pv.x + (px * c0 - pz * s0) * r, pv.y + py * r, pv.z + (px * s0 + pz * c0) * r), q, sv.set(r * pr, r * pr * 0.92, r * pr));
        this.balls.setMatrixAt(n, mat4);
        arr[n * 2] = op; arr[n * 2 + 1] = ((i * 0.137 + k * 0.29) % 1);
        n++;
      }
      const depth = 1 - eye.distanceTo(pv) / (r * 0.9);
      if (depth > 0) veil = Math.max(veil, Math.min(1, depth * 2.2) * op);
    }
    this.balls.count = n;
    this.cans.count = c;
    if (n) { this.balls.instanceMatrix.needsUpdate = true; this.attr.needsUpdate = true; }
    if (c) this.cans.instanceMatrix.needsUpdate = true;
    return veil;
  }

  /** Landing marker for a held smoke; pass null to hide. */
  aim(at: Vector3 | null): void {
    if (!at) { this.marker.visible = false; return; }
    this.marker.visible = true;
    this.marker.position.set(at.x, at.y + 0.04, at.z);
  }
}
