import { Color, MeshLambertMaterial } from 'three';

/**
 * Lambert with three additions, for characters and the gun:
 *  - per-vertex glow (attribute aGlow, 0..1): visor and armour strips light up in
 *    their own colour, which is what makes enemies readable at a distance
 *  - a rim light from behind the silhouette, so a dark body still separates from
 *    a dark wall
 *  - optional walk animation in the vertex shader (attributes aBone per vertex and
 *    aAnim per instance), so legs and arms swing without any skinning
 */
export interface CharMatOpts {
  rim: number;
  rimColor: number;
  glow: number;
  animated: boolean;
}

export function characterMaterial(o: Partial<CharMatOpts> = {}): MeshLambertMaterial {
  const opts: CharMatOpts = { rim: 0.35, rimColor: 0xfff2dc, glow: 1.6, animated: false, ...o };
  const m = new MeshLambertMaterial({ vertexColors: true });
  const rimColor = new Color(opts.rimColor);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: opts.rim };
    sh.uniforms.uRimColor = { value: rimColor };
    sh.uniforms.uGlowK = { value: opts.glow };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aGlow;
varying float vGlow;
${opts.animated ? `attribute float aBone;
attribute vec4 aAnim;
// aAnim.x: gait phase (radians), y: stride 0..1, z: lower-body yaw relative to
// the aim (radians), w: torso lean forward (radians)
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 rotXAbout(vec3 p, float a, float h) {
  p.y -= h; float c = cos(a), s = sin(a);
  return vec3(p.x, p.y * c - p.z * s + h, p.y * s + p.z * c);
}` : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
${opts.animated ? `if (aBone < 2.5 || aBone > 3.5) objectNormal = rotY(objectNormal, aAnim.z);` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vGlow = aGlow;
${opts.animated ? `
{
  float st = aAnim.y;
  float s = sin(aAnim.x) * st, c = cos(aAnim.x) * st;
  bool lower = aBone < 2.5 || aBone > 3.5;
  if (aBone > 0.5 && aBone < 2.5 || aBone > 3.5) {
    float side = (aBone < 1.5 || (aBone > 3.5 && aBone < 4.5)) ? 1.0 : -1.0;
    // knee: bends while the leg swings forward, nearly straight while it pushes
    if (aBone > 3.5) {
      float bend = max(0.0, c * side) * 1.05 + 0.12 * st;
      transformed = rotXAbout(transformed, -bend, 0.47);
    }
    // thigh swings about the hip
    transformed = rotXAbout(transformed, 0.5 * s * side, 0.86);
  }
  // pelvis rides up and down twice a stride, and sways
  float bob = abs(cos(aAnim.x)) * st * 0.045;
  transformed.y += bob;
  if (lower) transformed = rotY(transformed, aAnim.z);
  else {
    // upper body: counter-sway and lean into the run
    transformed = rotXAbout(transformed, aAnim.w, 0.9);
    transformed.x += s * 0.02;
  }
}` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uRim, uGlowK;
uniform vec3 uRimColor;
varying float vGlow;`)
      .replace('#include <opaque_fragment>', `
{
  float rim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += uRimColor * (rim * rim * rim) * uRim;
  outgoingLight = mix(outgoingLight, diffuseColor.rgb * uGlowK, vGlow);
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `char-${opts.animated ? 1 : 0}-${opts.rim}-${opts.glow}-${opts.rimColor}`;
  return m;
}
