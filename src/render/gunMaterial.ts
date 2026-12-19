import { Color, MeshStandardMaterial, type Texture } from 'three';
import { SLOT_COUNT, finishWear, slotTable } from '../arsenal/palette';

/**
 * The first-person gun shader: physically based, with every vertex's colour,
 * roughness, metalness and glow looked up from a small slot table (palette.ts), so
 * a finish is just new numbers in that table. On top of the baked occlusion and
 * edge wear (bake time), the fragment adds fine surface grain: a speckled coat on
 * paint and polymer, brushed streaks on bare metal, stipple on grips, and paint
 * chipped back to bright metal on worn edges, in a noise pattern so it reads as
 * use, not as an outline.
 */
export interface GunMaterial extends MeshStandardMaterial {
  /** Paints the material with a gun's finish (0 = the gun's default look). */
  setFinish(gun: number, finish?: number): void;
}

export function gunMaterial(env: Texture): GunMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1, envMap: env, envMapIntensity: 0.75 }) as GunMaterial;
  const uPal = { value: Array.from({ length: SLOT_COUNT }, () => [0, 0, 0, 0]).flat() };
  const uMat = { value: Array.from({ length: SLOT_COUNT }, () => [0, 0, 0, 0]).flat() };
  const uWear = { value: 0.35 };
  const c = new Color();
  m.setFinish = (gun: number, finish = 0) => {
    const t = slotTable(gun, finish);
    for (let i = 0; i < SLOT_COUNT; i++) {
      c.setHex(t[i].color);
      uPal.value[i * 4] = c.r; uPal.value[i * 4 + 1] = c.g; uPal.value[i * 4 + 2] = c.b; uPal.value[i * 4 + 3] = t[i].glow;
      uMat.value[i * 4] = t[i].rough; uMat.value[i * 4 + 1] = t[i].metal;
      // surface kind: 0 paint (can chip), 1 bare metal, 2 grip stipple, 3 glass or glow, 4 cloth and other (never chips)
      uMat.value[i * 4 + 2] = t[i].glow > 0 || i === 7 ? 3 : i === 5 ? 2 : t[i].metal > 0.8 ? 1 : i <= 4 ? 0 : 4;
    }
    uWear.value = finishWear(gun, finish);
  };
  m.setFinish(0);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPal = uPal; sh.uniforms.uMat = uMat; sh.uniforms.uWear = uWear;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aSlot;
attribute vec2 aDetail;
uniform vec4 uPal[${SLOT_COUNT}];
uniform vec4 uMat[${SLOT_COUNT}];
varying vec4 vAlbedo;
varying vec3 vRMK;
varying vec2 vDetail;
varying vec3 vObj;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
int si = int(aSlot + 0.5);
vAlbedo = uPal[si];
vRMK = uMat[si].xyz;
vDetail = vec2(aDetail.x * 1.5, aDetail.y);
vObj = position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uWear;
varying vec4 vAlbedo;
varying vec3 vRMK;
varying vec2 vDetail;
varying vec3 vObj;
float gHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x), mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x), mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float gKind; float gChip;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
gKind = vRMK.z;
float grain = gNoise(vObj * 900.0);
float broad = gNoise(vObj * 60.0);
// paint chipped back to metal on worn edges, in patches
gChip = 0.0;
if (gKind < 0.5) gChip = smoothstep(0.72, 0.86, vDetail.y * uWear * 1.7 + broad * 0.4 - 0.12);
diffuseColor.rgb = vAlbedo.rgb * (0.94 + 0.12 * grain) * vDetail.x;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.56, 0.58) * vDetail.x, gChip);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vRMK.x;
if (gKind > 0.5 && gKind < 1.5) {
  // brushed metal: streaks along the barrel axis
  roughnessFactor *= 0.8 + 0.4 * gNoise(vec3(vObj.x * 1400.0, vObj.y * 1400.0, vObj.z * 30.0));
} else if (gKind > 1.5 && gKind < 2.5) {
  roughnessFactor = clamp(roughnessFactor - 0.2 + 0.35 * grain, 0.3, 1.0);
} else if (gKind < 3.5) roughnessFactor *= 0.9 + 0.2 * grain;
roughnessFactor = mix(roughnessFactor, 0.32, gChip);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = mix(vRMK.y, 1.0, gChip);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (gKind > 1.5 && gKind < 2.5) {
  // grip stipple: tilt the normal by the noise's slope
  vec3 q = vObj * 2600.0;
  float n0 = gNoise(q), nx = gNoise(q + vec3(0.5, 0.0, 0.0)), ny = gNoise(q + vec3(0.0, 0.5, 0.0));
  normal = normalize(normal + vec3(nx - n0, ny - n0, 0.0) * 0.9);
}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  float ao = clamp(vDetail.x, 0.0, 1.0);
  reflectedLight.indirectDiffuse *= ao;
  reflectedLight.indirectSpecular *= ao * ao;
}`)
      .replace('#include <opaque_fragment>', `
{
  float rim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += vec3(1.0, 0.95, 0.86) * (rim * rim * rim) * 0.2 * (1.0 - metalnessFactor * 0.6) * clamp(vDetail.x, 0.0, 1.0);
  outgoingLight = mix(outgoingLight, vAlbedo.rgb * 2.4, vAlbedo.a);
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'aural-gun-v1';
  return m;
}
