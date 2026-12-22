import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';
import { Cell, FX_GRID } from './fxSheet';
import { fxTexture } from './effects';

/**
 * The flash on your own gun: a burst seen from behind, two crossed tongues of flame
 * running out along the barrel and a soft glow round it all, one small mesh. Every shot
 * takes another burst, turn and length, so a spray flickers instead of blinking.
 */
export class MuzzleFlash {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private until = 0; private at = 0;
  private life = 46;
  /** keeps the flash up, for pictures (tests) */
  hold = false;
  constructor() {
    const pos: number[] = [], uv: number[] = [], kind: number[] = [], idx: number[] = [];
    const quad = (p: number[][], k: number) => {
      const b = pos.length / 3;
      p.forEach((v, i) => { pos.push(...v); uv.push(i === 0 || i === 3 ? 0 : 1, i < 2 ? 0 : 1); kind.push(k); });
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    quad([[-0.17, -0.17, 0.01], [0.17, -0.17, 0.01], [0.17, 0.17, 0.01], [-0.17, 0.17, 0.01]], 2);
    // tongues: the root at the muzzle, the tip down the barrel
    for (const a of [0.5, 0.5 + Math.PI / 2]) { const x = Math.cos(a) * 0.05, y = Math.sin(a) * 0.05; quad([[-x, -y, 0.02], [-x, -y, -0.34], [x, y, -0.34], [x, y, 0.02]], 1); }
    quad([[-0.085, -0.085, 0], [0.085, -0.085, 0], [0.085, 0.085, 0], [-0.085, 0.085, 0]], 0);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(kind), 1));
    g.setIndex(idx);
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
      uniforms: { uSheet: { value: fxTexture() }, uStar: { value: 4 }, uTurn: { value: 0 }, uLong: { value: 1 }, uFade: { value: 1 } },
      vertexShader: /* glsl */ `
attribute float aKind; varying vec2 vUv; varying vec3 vC; varying float vHot;
uniform float uStar, uTurn, uLong, uFade;
void main() {
  vec3 p = position;
  float cell = aKind < 0.5 ? uStar : aKind < 1.5 ? ${Cell.Jet}.0 : ${Cell.Glow}.0;
  if (aKind < 0.5) { float c = cos(uTurn), s = sin(uTurn); p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
  else if (aKind < 1.5) p.z *= uLong;
  vUv = (vec2(mod(cell, ${FX_GRID}.0), floor(cell / ${FX_GRID}.0)) + mix(vec2(0.01), vec2(0.99), uv)) / ${FX_GRID}.0;
  vC = (aKind < 0.5 ? vec3(1.6, 0.8, 0.24) : aKind < 1.5 ? vec3(1.5, 0.66, 0.18) : vec3(0.42, 0.2, 0.06)) * uFade;
  vHot = aKind > 1.5 ? 0.0 : uFade * 1.4;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: /* glsl */ `
precision mediump float;
uniform sampler2D uSheet; varying vec2 vUv; varying vec3 vC; varying float vHot;
void main() {
  vec2 s = texture2D(uSheet, vUv).rg;
  gl_FragColor = vec4(vC + vec3(1.0, 0.93, 0.8) * s.g * vHot, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = s.r;
}`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
  }
  /** size: the gun's own flash; rnd: 0..1 */
  fire(now: number, size: number, rnd: () => number): void {
    if (size <= 0) return;
    const u = this.mesh.material.uniforms;
    this.at = now; this.life = 40 + 14 * rnd(); this.until = now + this.life;
    u.uStar.value = Cell.FlashA + Math.floor(rnd() * 2.999); u.uTurn.value = rnd() * Math.PI * 2; u.uLong.value = 0.7 + 0.7 * rnd();
    this.mesh.scale.setScalar(size * (0.85 + 0.35 * rnd()));
  }
  update(now: number): void {
    this.mesh.visible = this.hold || now < this.until;
    if (this.mesh.visible) this.mesh.material.uniforms.uFade.value = this.hold ? 1 : 1 - 0.75 * (now - this.at) / this.life;
  }
}
