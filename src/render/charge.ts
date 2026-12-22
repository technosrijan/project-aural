import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Mesh,
  MeshBasicMaterial, RingGeometry, ShaderMaterial, SphereGeometry, TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LOOK } from './look';

/**
 * The Strike charge on the ground (dropped or planted): a resonator, a glowing core held in three
 * white shells over a hexagonal foot, with sound coils round it. The core swells with every beep and
 * sends a ring out along the floor, faster as the fuse runs down, so its state reads across a site.
 * One draw for the device, one for the ring, and only while there is something to show.
 */
export class ChargeView {
  readonly mesh: Mesh;
  readonly blast: Mesh;
  private readonly ring: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly ringMat: MeshBasicMaterial;
  private readonly blastMat: ShaderMaterial;
  private blastAt = -1;
  private phase = 0;
  private lastNow = 0;
  /** true on the frame a planted charge beeps */
  beeped = false;

  constructor() {
    const parts: BufferGeometry[] = [];
    /** glow 1: part of the lit core. turn: about the upright axis, after it is moved out. */
    const add = (g: BufferGeometry, hex: number, x: number, y: number, z: number, glow = 0, turn = 0) => {
      g.translate(x, y, z); if (turn) g.rotateY(turn);
      const ng = g.index ? g.toNonIndexed() : g;
      ng.deleteAttribute('uv');
      ng.computeVertexNormals();
      const c = new Color(hex), n = ng.getAttribute('position').count, a = new Float32Array(n * 4), pos = ng.getAttribute('position');
      // darker toward the floor, where it sits in its own shade
      for (let i = 0; i < n; i++) { const ao = glow ? 1 : 0.55 + 0.45 * Math.min(1, pos.getY(i) / 0.2); a[i * 4] = c.r * ao; a[i * 4 + 1] = c.g * ao; a[i * 4 + 2] = c.b * ao; a[i * 4 + 3] = glow; }
      ng.setAttribute('aCol', new Float32BufferAttribute(a, 4));
      parts.push(ng);
    };
    const DARK = 0x23272f, STEEL = 0x59616e, BONE = 0xd9d3c4, AMBER = 0xf0a63a;
    // the foot: two hexagonal steps and three splayed pads
    add(new CylinderGeometry(0.2, 0.23, 0.05, 6), DARK, 0, 0.035, 0);
    add(new CylinderGeometry(0.15, 0.19, 0.04, 6), STEEL, 0, 0.08, 0);
    for (let k = 0; k < 3; k++) {
      const t = (k * Math.PI * 2) / 3;
      add(new BoxGeometry(0.09, 0.03, 0.1), DARK, 0, 0.018, 0.235, 0, t);
      add(new BoxGeometry(0.05, 0.012, 0.06), AMBER, 0, 0.038, 0.24, 0, t);
      // the shells round the core, each an upright with a lip top and bottom
      add(new BoxGeometry(0.105, 0.27, 0.028), BONE, 0, 0.245, 0.128, 0, t);
      add(new BoxGeometry(0.06, 0.2, 0.012), DARK, 0, 0.245, 0.147, 0, t);
      add(new BoxGeometry(0.03, 0.12, 0.008), AMBER, 0, 0.245, 0.154, 0.8, t);
      add(new BoxGeometry(0.12, 0.035, 0.05), STEEL, 0, 0.115, 0.13, 0, t);
      add(new BoxGeometry(0.12, 0.035, 0.05), STEEL, 0, 0.375, 0.13, 0, t);
    }
    // the core, and the coils round it
    add(new CylinderGeometry(0.075, 0.075, 0.28, 14), 0xffffff, 0, 0.24, 0, 1);
    for (const y of [0.16, 0.245, 0.33]) add(new TorusGeometry(0.086, 0.011, 6, 18).rotateX(Math.PI / 2), STEEL, 0, y, 0);
    // the cap, with its carrying handle
    add(new CylinderGeometry(0.115, 0.15, 0.045, 6), DARK, 0, 0.412, 0);
    add(new CylinderGeometry(0.075, 0.09, 0.02, 6), AMBER, 0, 0.443, 0);
    for (const e of [-1, 1]) add(new BoxGeometry(0.022, 0.07, 0.03), STEEL, e * 0.062, 0.475, 0);
    add(new BoxGeometry(0.146, 0.022, 0.034), BONE, 0, 0.515, 0);
    const sky = LOOK.sky.clone(), ground = LOOK.ground.clone();
    this.mat = new ShaderMaterial({
      uniforms: {
        uSun: { value: LOOK.sun }, uDir: { value: LOOK.sunDir }, uSky: { value: sky }, uGround: { value: ground },
        uGlow: { value: new Color() }, uFog: { value: LOOK.fog }, uFogR: { value: [LOOK.fogNear, LOOK.fogFar] },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aCol; varying vec4 vCol; varying vec3 vN; varying float vD;
        void main() { vCol = aCol; vN = normalize(mat3(modelMatrix) * normal); vec4 m = modelViewMatrix * vec4(position, 1.0); vD = -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uDir, uSky, uGround, uGlow, uFog; uniform vec2 uFogR;
        varying vec4 vCol; varying vec3 vN; varying float vD;
        void main() {
          vec3 n = normalize(vN), lit = mix(uGround, uSky, n.y * 0.5 + 0.5) + uSun * max(dot(n, uDir), 0.0) * 0.6;
          vec3 c = mix(vCol.rgb * max(lit, vec3(0.32)), uGlow, vCol.a);
          c = mix(c, uFog, smoothstep(uFogR.x, uFogR.y, vD));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(mergeGeometries(parts), this.mat);
    this.mesh.name = 'charge';
    this.mesh.visible = false;
    this.ringMat = new MeshBasicMaterial({ color: 0xff7a3c, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
    this.ring = new Mesh(new RingGeometry(0.95, 1, 48).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.position.y = 0.02;
    this.ring.renderOrder = 3;
    this.mesh.add(this.ring);
    // the shock front: a thin shell, bright only where you look along it, so it never paints over the picture
    this.blastMat = new ShaderMaterial({
      uniforms: { uA: { value: 0 } }, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */ `varying vec3 vN, vV; void main() { vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
      fragmentShader: /* glsl */ `
        uniform float uA; varying vec3 vN, vV;
        void main() {
          float e = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          gl_FragColor = vec4(vec3(1.5, 0.72, 0.3) * uA * (pow(e, 3.5) + 0.05), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.blast = new Mesh(new SphereGeometry(1, 32, 18), this.blastMat);
    this.blast.name = 'blast';
    this.blast.visible = false;
  }

  /** show: draw it at x,y,z. fuseLeft: seconds to the blast (planted), or -1. */
  update(now: number, show: boolean, x: number, y: number, z: number, fuseLeft: number): void {
    this.mesh.visible = show;
    this.beeped = false;
    if (show) {
      this.mesh.position.set(x, y + 0.012, z);
      // a beep: the core flares and dies away, faster near the end
      const hz = fuseLeft < 0 ? 0.6 : fuseLeft < 5 ? 5 : fuseLeft < 15 ? 2.5 : 1.2;
      this.phase += Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000)) * hz;
      if (this.phase >= 1) { this.phase %= 1; this.beeped = fuseLeft >= 0; }
      const t = this.phase, flare = Math.exp(-t * 3.2), planted = fuseLeft >= 0;
      const g = this.mat.uniforms.uGlow.value as Color;
      if (planted) g.setRGB(0.9 + 2.4 * flare, 0.1 + 0.42 * flare, 0.03 + 0.12 * flare); else g.setRGB(0.9 + 0.9 * flare, 0.42 + 0.45 * flare, 0.08 + 0.1 * flare);
      this.ring.visible = planted;
      if (planted) { this.ring.scale.setScalar(0.3 + 1.5 * (1 - (1 - t) * (1 - t))); this.ringMat.opacity = 0.7 * (1 - t); }
    }
    this.lastNow = now;
    if (this.blastAt >= 0) {
      const t = (now - this.blastAt) / 900;
      if (t >= 1) { this.blastAt = -1; this.blast.visible = false; }
      else {
        const s = 2 + 12 * (1 - (1 - t) * (1 - t));
        this.blast.scale.setScalar(s);
        this.blastMat.uniforms.uA.value = (1 - t) * (1 - t);
        this.blast.visible = true;
      }
    }
  }

  explode(now: number, x: number, y: number, z: number): void {
    this.blastAt = now;
    this.blast.position.set(x, y + 0.5, z);
  }
}
