import { Color, CustomBlending, AddEquation, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';

/**
 * The glass in a gun's sight, with its reticle.
 *
 * A real red dot or prism sight throws its reticle to infinity: move the gun and the mark
 * stays on the target, cut off only by the edge of the glass. This does the same. The
 * reticle is drawn in screen space around the exact middle of the picture, which is where
 * the camera looks and the shot goes, so it can't be off centre; the glass is part of the
 * gun, so recoil and sway move the window and never the aim. The middle comes from the
 * projection itself, never from a count of pixels: the picture's resolution changes while
 * you play (a phone under load draws fewer), and a middle kept in pixels is wrong the
 * moment it does.
 *
 * All sizes are in percent of the screen's height.
 */
export type GlassKind = 'dot' | 'holo' | 'prism' | 'delta';
const KIND: Record<GlassKind, number> = { dot: 0, holo: 1, prism: 2, delta: 3 };

/** Bright green: enemies are outlined in red, and a red mark would vanish on the very thing you aim at. */
export const RETICLE = 0x2dff86;

export interface SightGlass extends ShaderMaterial { set(kind: GlassKind, color: number): void }

/** mark: false leaves the reticle out (a gun on a stand is not aimed at anything) */
export function sightGlass(mark = true): SightGlass {
  const u = { uMark: { value: mark ? 1 : 0 }, uKind: { value: 0 }, uInk: { value: new Color(RETICLE) } };
  const m = new ShaderMaterial({
    uniforms: u,
    transparent: true, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
varying vec2 vLens;
varying float vRound;
varying vec3 vMid;      // where on the screen, from its middle, in percent of its height (over w)
attribute vec2 aSheet;
attribute vec4 aData;
void main() { vRound = aData.g * 2.0; vLens = aSheet * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vMid = vec3(gl_Position.x * 50.0 * projectionMatrix[1][1] / projectionMatrix[0][0], gl_Position.y * 50.0, gl_Position.w); }`,
    fragmentShader: /* glsl */ `
varying vec2 vLens;
varying float vRound;   // 1 a round glass, 0 a square-shouldered window
varying vec3 vMid;
uniform float uMark;
uniform int uKind;
uniform vec3 uInk;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
void main() {
  vec2 p = vMid.xy / vMid.z;
  float px = max(abs(dFdy(p.y)), 1e-3);   // one pixel, in the same units
  float d = 1e3;
  if (uKind == 0) {            // a dot
    d = length(p) - 0.42;
  } else if (uKind == 1) {     // holographic: a broken ring, four ticks and a point
    float r = length(p), a = abs(p.x) < abs(p.y) ? abs(p.x) : abs(p.y);
    d = min(max(abs(r - 3.3) - 0.15, 0.55 - a), length(p) - 0.3);
    vec2 q = abs(p.x) > abs(p.y) ? abs(p) : abs(p.yx);
    d = min(d, seg(q, vec2(3.3, 0.0), vec2(4.3, 0.0)) - 0.17);
  } else if (uKind == 2) {     // prism: a chevron whose tip is the aim, wings to the side, nothing over the target's body
    vec2 q = vec2(abs(p.x), p.y);
    d = seg(q, vec2(0.0, -0.24), vec2(2.1, -2.34)) - 0.24;
    d = min(d, seg(q, vec2(6.0, 0.0), vec2(9.5, 0.0)) - 0.10);
  } else {                     // delta: a solid arrowhead inside a wide open arc
    vec2 q = vec2(abs(p.x), p.y);
    d = max(dot(q, normalize(vec2(1.0, 0.52))), -1.9 - p.y);
    float r = length(p);
    d = min(d, max(abs(r - 5.4) - 0.16, abs(p.y) - 2.7));
    d = min(d, seg(q, vec2(5.4, 0.0), vec2(7.2, 0.0)) - 0.14);
  }
  float aa = 0.75 * px;
  float ink = 1.0 - smoothstep(-aa, aa, d);
  float halo = exp(-max(d, 0.0) * 2.6) * 0.28;
  float back = (1.0 - smoothstep(0.0, 0.32, d)) * 0.45;   // a dark edge, so the mark reads on a bright wall
  // the glass: clear in the middle, coated and darker toward its rim, a soft sheen up and to the left
  vec2 q2 = vLens * vLens;
  float r = mix(sqrt(sqrt(sqrt(dot(q2 * q2, q2 * q2)))) * 0.985, length(vLens), vRound);
  float rim = smoothstep(0.80, 1.0, r);
  float sheen = smoothstep(0.55, 1.0, r) * (1.0 - smoothstep(0.96, 1.0, r)) * smoothstep(0.1, 0.9, dot(normalize(vLens + 1e-4), normalize(vec2(-0.7, 0.75))));
  float a = 0.045 + rim * 0.62;
  vec3 c = vec3(0.006, 0.016, 0.02) * a + vec3(0.42, 0.62, 0.78) * sheen * 0.2 + vec3(0.30, 0.16, 0.42) * smoothstep(0.86, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r)) * 0.16;
  float cover = (1.0 - smoothstep(0.86, 0.96, r)) * uMark;
  back *= cover; ink *= cover; halo *= cover;
  c *= 1.0 - back; a = a + back * (1.0 - a);
  c += uInk * halo;
  c = mix(c, uInk * 1.25 + 0.04, ink); a = a + ink * (1.0 - a);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  }) as SightGlass;
  m.set = (kind, color) => { u.uKind.value = KIND[kind]; u.uInk.value.setHex(color); };
  return m;
}
