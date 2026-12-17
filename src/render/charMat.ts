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
attribute vec2 aAnim;` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vGlow = aGlow;
${opts.animated ? `
{
  // aAnim.x: gait phase (radians), aAnim.y: stride 0..1
  float s = sin(aAnim.x) * aAnim.y;
  if (aBone > 0.5 && aBone < 2.5) {
    // legs swing about the hip
    float a = (aBone < 1.5 ? 0.55 : -0.55) * s;
    vec3 p = transformed - vec3(0.0, 0.86, 0.0);
    transformed = vec3(p.x, p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a)) + vec3(0.0, 0.86, 0.0);
  }
  // a little bob and torso counter-sway
  transformed.y += abs(cos(aAnim.x)) * aAnim.y * 0.035;
  if (aBone > 2.5) transformed.x += s * 0.02;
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
