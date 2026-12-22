import { Color, MeshStandardMaterial, type Texture } from 'three';
import { SLOT, SLOT_COUNT, finishWear, slotTable, type SlotName } from '../arsenal/palette';

/**
 * The first-person gun shader. Physically based light, but drawn the way a painter
 * would: every face is a flat, clean colour looked up from a small slot table
 * (palette.ts), so a finish is just new numbers in that table, and the detail comes from
 * the model itself. Each vertex carries four baked numbers (scripts/guns, aData):
 *   r  its material slot
 *   g  a shade that lightens or darkens it (0..2)
 *   b  how close it is to the crest of a rounded edge: painted a touch lighter, and
 *      polished on bare metal, which is what draws the guns' outlines
 *   a  how much sky it sees, so parts darken where they meet
 * No textures and no noise: it costs less than the shader it replaced and stays sharp
 * at any distance.
 */
export interface GunMaterial extends MeshStandardMaterial {
  /** Paints the material with a gun's finish (0 = the gun's default look). */
  setFinish(gun: number, finish?: number): void;
  /** Recolours some slots, whatever the finish (the player's gloves and sleeves). */
  setSlots(colors: Partial<Record<SlotName, number>>): void;
}

/** decal: the marks lying on the gun's skin, cut out of the decal sheet's alpha. */
export function gunMaterial(env: Texture, decal: Texture | null = null): GunMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1, envMap: env, envMapIntensity: 0.75, transparent: !!decal, depthWrite: !decal }) as GunMaterial;
  const uPal = { value: Array.from({ length: SLOT_COUNT * 4 }, () => 0) };
  const uMat = { value: Array.from({ length: SLOT_COUNT * 4 }, () => 0) };
  const uDecal = { value: decal };
  const c = new Color();
  m.setFinish = (gun: number, finish = 0) => {
    const t = slotTable(gun, finish);
    const wear = 0.75 + finishWear(gun, finish) * 0.7;
    for (let i = 0; i < SLOT_COUNT; i++) {
      c.setHex(t[i].color);
      uPal.value[i * 4] = c.r; uPal.value[i * 4 + 1] = c.g; uPal.value[i * 4 + 2] = c.b; uPal.value[i * 4 + 3] = t[i].glow;
      uMat.value[i * 4] = t[i].rough; uMat.value[i * 4 + 1] = t[i].metal;
      // how much an edge's crest catches: bare metal most, rubber least, glowing parts not at all
      uMat.value[i * 4 + 2] = t[i].glow > 0 ? 0 : (t[i].metal > 0.8 ? 0.55 : t[i].rough > 0.85 ? 0.14 : 0.36) * wear;
    }
  };
  m.setSlots = (colors) => {
    for (const k of Object.keys(colors) as SlotName[]) {
      c.setHex(colors[k]!);
      uPal.value[SLOT[k] * 4] = c.r; uPal.value[SLOT[k] * 4 + 1] = c.g; uPal.value[SLOT[k] * 4 + 2] = c.b;
    }
  };
  m.setFinish(0);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPal = uPal; sh.uniforms.uMat = uMat; sh.uniforms.uDecal = uDecal;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aData;
uniform vec4 uPal[${SLOT_COUNT}];
uniform vec4 uMat[${SLOT_COUNT}];
varying vec4 vAlbedo;
varying vec3 vRME;
varying vec2 vEdgeAo;
${decal ? 'attribute vec2 aSheet;\nvarying vec2 vSheet;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
int si = int(aData.r * 255.0 + 0.5);
vAlbedo = vec4(uPal[si].rgb * aData.g * 2.0, uPal[si].a);
vRME = uMat[si].xyz;
vEdgeAo = aData.ba;
${decal ? 'vSheet = aSheet;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vAlbedo;
varying vec3 vRME;
varying vec2 vEdgeAo;
${decal ? 'uniform sampler2D uDecal;\nvarying vec2 vSheet;' : ''}`)
      .replace('#include <color_fragment>', `
float gAo = vEdgeAo.y;
float gEdge = vEdgeAo.x * vRME.z;
diffuseColor.rgb = mix(vAlbedo.rgb, min(vAlbedo.rgb * 1.5 + 0.1, vec3(1.0)), gEdge) * (0.25 + 0.75 * gAo);
${decal ? 'diffuseColor.a = texture2D(uDecal, vSheet).a;' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRME.x * (1.0 - 0.35 * gEdge);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRME.y;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= gAo;
reflectedLight.indirectSpecular *= gAo * gAo;
reflectedLight.directSpecular *= smoothstep(0.1, 0.6, gAo);`)
      .replace('#include <opaque_fragment>', `
{
  float rim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += vec3(0.86, 0.93, 1.0) * (rim * rim * rim) * 0.16 * gAo;
  outgoingLight = mix(outgoingLight, vAlbedo.rgb * 1.9 + 0.12, vAlbedo.a);
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'aural-gun-v2' + (decal ? '-decal' : '');
  return m;
}
