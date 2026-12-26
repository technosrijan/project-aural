import { Color, MeshLambertMaterial, type Skeleton } from 'three';
import { LOOK } from './look';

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
  /**
   * stylized light: a soft two-tone ramp instead of a smooth falloff, cool shadows,
   * a little light from above, and the rim kept to the edge of the silhouette
   */
  toon: boolean;
  /**
   * takes the baked light around it (light.ts) instead of the map's overall sky: write the
   * six directions to airOf(material), so it goes blue in a shady lane and warm by a sunlit wall
   */
  air: boolean;
  /** the rim is a line of one width on the screen, not a band as wide as the limb it lies on: a thin outline up close */
  line?: boolean;
}

/** what a material with `air` reads: 18 numbers of light, and how much sun reaches it */
export interface Air { light: Float32Array; sun: { value: number } }
export const airOf = (m: MeshLambertMaterial): Air => m.userData.air as Air;

/** room for this many joints; the largest agent has a few fewer */
export const POSE_JOINTS = 72;
/**
 * How a figure's joints reach the graphics chip. three.js puts them in a small texture for each figure, sent among the
 * draws of the picture, and an Apple chip loses time over every one. Handed over as plain numbers with the draw itself
 * they cost next to nothing, and the picture is the same to the last bit. `s`: the figure's own joints, or null for the
 * texture.
 */
export function posesAsNumbers(m: MeshLambertMaterial, s: Skeleton | null): void {
  if (s && s.bones.length > POSE_JOINTS) s = null;
  if ((m.userData.pose ?? null) === s) return;
  m.userData.pose = s; m.needsUpdate = true;
}

export function characterMaterial(o: Partial<CharMatOpts> = {}): MeshLambertMaterial {
  const opts: CharMatOpts = { rim: 0.35, rimColor: 0xfff2dc, glow: 1.6, animated: false, toon: true, air: false, ...o };
  const m = new MeshLambertMaterial({ vertexColors: true });
  const air: Air = { light: new Float32Array(18), sun: { value: 1 } };
  if (opts.air) {
    const s = LOOK.sky, g = LOOK.ground;
    for (let q = 0; q < 6; q++) { const k = q === 2 ? 1 : q === 3 ? 0 : 0.6; air.light[q * 3] = g.r + (s.r - g.r) * k; air.light[q * 3 + 1] = g.g + (s.g - g.g) * k; air.light[q * 3 + 2] = g.b + (s.b - g.b) * k; }
    m.userData.air = air;
  }
  const rimColor = new Color(opts.rimColor);
  // both can be turned down while it's on screen: a fallen agent's outline and lights go out
  const rim = { value: opts.rim }, glow = { value: opts.glow };
  m.userData.rim = rim; m.userData.glow = glow;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = rim;
    sh.uniforms.uRimColor = { value: rimColor };
    sh.uniforms.uGlowK = glow;
    const pose = m.userData.pose as Skeleton | null | undefined;
    if (pose) {
      if (!pose.boneTexture) pose.computeBoneTexture(); // (it also makes the array both ways read from)
      sh.uniforms.uJoints = { value: pose.boneMatrices!.subarray(0, pose.bones.length * 16) };
      sh.vertexShader = sh.vertexShader.replace('#include <skinning_pars_vertex>', `#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform mat4 uJoints[${POSE_JOINTS}];
mat4 getBoneMatrix(const in float i) { return uJoints[int(i)]; }
#endif`);
    }
    if (opts.air) { sh.uniforms.uAir = { value: air.light }; sh.uniforms.uSunK = air.sun; }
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
varying float vGlow;`);
    if (opts.toon) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', (opts.air ? '#define AIR\nuniform vec3 uAir[6];\nuniform float uSunK;\n' : '') + TOON_LIGHT);
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <opaque_fragment>', `
{
  vec3 vn = normalize(normal);
  float rim = 1.0 - clamp(dot(vn, normalize(vViewPosition)), 0.0, 1.0);
  ${opts.toon ? `
  // painted look: a touch of light from above, and a crisp rim that hugs the outline
  vec3 wn = (vec4(vn, 0.0) * viewMatrix).xyz;
  outgoingLight *= 0.9 + 0.16 * clamp(wn.y, 0.0, 1.0);
  float edge = smoothstep(${opts.line ? '0.52, 0.8' : '0.6, 0.92'}, rim);${opts.line ? `
  // how many pixels to where the surface turns away: past the first few there is no line, so it never fills the gap between arm and body
  float turn = 1.0 - rim;
  edge *= 1.0 - smoothstep(4.0, 8.0, turn / max(fwidth(turn), 1e-4));
  // a thin brim seen from its edge: its paint looks away from you all over, and all over is no outline
  edge *= smoothstep(-0.3, -0.12, dot(vn, normalize(vViewPosition)));` : `
  // on the stage it is a lamp behind and above, off to one side: it catches shoulders, hair and sleeves, never the underside of a jaw
  edge *= (0.2 + 0.8 * smoothstep(-0.1, 0.75, dot(vn, vec3(-0.62, 0.72, -0.31)))) * smoothstep(-0.45, 0.15, vn.y);`}
${opts.line ? `
  // the line's own colour, whatever it lies on: added to blue or white it would turn pink
  outgoingLight = mix(outgoingLight, uRimColor * 1.15, edge * min(1.0, uRim * 1.05));` : `
  outgoingLight += uRimColor * edge * uRim * 0.85;`}` : `
  outgoingLight += uRimColor * (rim * rim * rim) * uRim;`}
  outgoingLight = mix(outgoingLight, diffuseColor.rgb * uGlowK, max(vGlow, 0.0));
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `char-${opts.animated ? 1 : 0}-${opts.toon ? 1 : 0}-${opts.air ? 1 : 0}-${opts.line ? 1 : 0}-${opts.rim}-${opts.glow}-${opts.rimColor}-${m.userData.pose ? 1 : 0}`;
  return m;
}

/**
 * Lambert's light, restyled: the sun turns on across a narrow soft band instead of a
 * smooth falloff (the two-tone look of hand-painted characters), and the sky light
 * filling the shadow side is cooled so shadows read blue-grey rather than muddy.
 */
const TOON_LIGHT = /* glsl */ `
#define AIR_GAIN 1.12
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float d = dot( geometryNormal, directLight.direction );
  float lit = smoothstep( -0.02, 0.16, d ) * 0.82 + saturate( d ) * 0.18;
#ifdef AIR
  lit *= uSunK;
#endif
  reflectedLight.directDiffuse += lit * directLight.color * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
#ifdef AIR
  vec3 wn = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, w2 = wn * wn;
  vec3 a = w2.x * ( wn.x > 0.0 ? uAir[0] : uAir[1] ) + w2.y * ( wn.y > 0.0 ? uAir[2] : uAir[3] ) + w2.z * ( wn.z > 0.0 ? uAir[4] : uAir[5] );
  reflectedLight.indirectDiffuse += a * PI * AIR_GAIN * BRDF_Lambert( material.diffuseColor );
#else
  reflectedLight.indirectDiffuse += irradiance * vec3( 0.88, 0.93, 1.08 ) * BRDF_Lambert( material.diffuseColor );
#endif
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
