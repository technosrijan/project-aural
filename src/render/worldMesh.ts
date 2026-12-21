import {
  BufferAttribute, BufferGeometry, Color, DataArrayTexture, Group, Mesh, ShaderMaterial, Vector3, Vector4, type WebGLRenderer,
} from 'three';
import { Mat } from '../sim/map';
import { L, LAYER_COUNT, LAYER_METRES } from '../world/tex';
import { loadSharpTextures, loadWorldTextures } from '../world/worldTextures';
import { HI_LAYERS } from '../world/atlas';
import { addTrunks, buildProps } from '../world/props';
import { buildTownKit } from '../world/townKit';
import { buildLandmarks } from '../world/landmarks';
import { placeCallouts, signBoxes, signBrackets } from '../world/signs';
import { buildSignMesh } from './signMesh';
import { buildFlagMesh } from './flagMesh';
import { buildFireworks, buildLanternMesh, buildPetals, lanternPools } from './festivalMesh';
import { buildSeaMesh } from './seaMesh';
import { appendGeo } from '../world/geo';
import { buildFoliage, greatCherry } from '../world/foliage';
import { buildFoliageMesh } from './foliageMesh';
import { MAP, MAP_BOXES } from '../sim/map';
import { LOOK } from './look';
import { SunShadow } from './sunShadow';
import { bakeMap } from './worldDef';

/**
 * Per material: sRGB tint, texture layer, the layer that shows through chipped paint
 * (-1: none), glow strength. Painted materials take their paint from the plaster or
 * siding layer's alpha, so any painted surface can chip down to brick or bare wood.
 */
interface MatDef { tint: number; layer: L; under: number; glow?: number }
const MATS: Partial<Record<Mat, MatDef>> = {
  [Mat.Floor]: { tint: 0xe2d2b4, layer: L.Flagstone, under: L.Dirt },
  [Mat.Wall]: { tint: 0xecdcbc, layer: L.Plaster, under: L.Brick },
  [Mat.Cover]: { tint: 0xd09a62, layer: L.Wood, under: -1 },
  [Mat.SiteA]: { tint: 0xb2d8cf, layer: L.StoneBase, under: -1 },
  [Mat.SiteB]: { tint: 0xf1bea6, layer: L.StoneBase, under: -1 },
  [Mat.Spawn]: { tint: 0xc9a77f, layer: L.Wood, under: -1 },
  [Mat.Range]: { tint: 0xf2c94a, layer: L.Metal, under: -1 },
  [Mat.Trim]: { tint: 0xe3d5bb, layer: L.Concrete, under: -1 },
  [Mat.Stone]: { tint: 0xeadcc0, layer: L.StoneBase, under: -1 },
  [Mat.Accent]: { tint: 0x2f9e94, layer: L.Siding, under: L.Wood },
  [Mat.Roof]: { tint: 0xf0b49a, layer: L.Roof, under: -1 },
  [Mat.Lamp]: { tint: 0xffd88a, layer: L.Metal, under: -1, glow: 0.9 },
  [Mat.Metal]: { tint: 0x4a4f58, layer: L.Metal, under: -1 },
  [Mat.Facade]: { tint: 0xe9d6b6, layer: L.Plaster, under: L.Brick },
  [Mat.Plank]: { tint: 0xb98a5c, layer: L.Wood, under: -1 },
  [Mat.Shutter]: { tint: 0x3f7fa8, layer: L.Siding, under: L.Wood },
  [Mat.Awning]: { tint: 0xd95a3c, layer: L.Awning, under: -1 },
  [Mat.Window]: { tint: 0xffffff, layer: L.Window, under: -1 },
  [Mat.Door]: { tint: 0x7a4a2e, layer: L.Wood, under: -1 },
  [Mat.Frame]: { tint: 0xf4efe6, layer: L.Plaster, under: L.Wood },
  [Mat.RoofTile]: { tint: 0xf2b296, layer: L.Roof, under: -1 },
  [Mat.Bark]: { tint: 0x7a5a40, layer: L.Wood, under: -1 },
  [Mat.Case]: { tint: 0xdfe4e6, layer: L.Panel, under: -1 },
  [Mat.Vent]: { tint: 0xb9c0c8, layer: L.Grate, under: -1 },
  [Mat.Sign]: { tint: 0x4ff0e0, layer: L.Sign, under: -1 },
  [Mat.Solar]: { tint: 0xffffff, layer: L.Solar, under: -1 },
  [Mat.Hazard]: { tint: 0xffffff, layer: L.Hazard, under: -1 },
};
const N_MATS = 28;
/** festival night: how many lantern light pools the world shader sums */
const NPOOL = 14;

const vert = /* glsl */ `
attribute vec2 aLight;
attribute float aMat;
uniform mat4 uShadowM;
varying vec3 vSh;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vLight;
flat varying int vMat;
flat varying int vTone;
void main() {
  vPos = position;
  vN = normal;
  vUv = uv;
  vLight = aLight;
  int am = int(aMat + 0.5);
  vMat = am & 31;
  vTone = am >> 5;
  // pushed out along the normal a little so surfaces don't shadow themselves
  vSh = (uShadowM * vec4(position + normal * 0.07, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const K = MAP.look;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
const f1 = (x: number) => x.toFixed(2);
/** an sRGB hex as a linear rgb triple, for colours written into the shader */
const hexRGB = (h: number) => { const c = new Color(h); return [c.r, c.g, c.b]; };
const LS = LAYER_METRES.map((m) => (2 / m).toFixed(4)).join(', ');
const HI_IDX = Array.from({ length: LAYER_COUNT }, (_, l) => HI_LAYERS.indexOf(l).toFixed(1)).join(', ');

/** bare earth where the paving gives way: whole tiles drop out along a ragged edge, earth (and grass) beyond */
function groundGlsl(): string {
  if (!K.ground.length) return '';
  const dists = K.ground.map((r) => `gin = max(gin, -rect(vPos.xz, vec2(${f1(r[0])}, ${f1(r[1])}), vec2(${f1(r[2])}, ${f1(r[3])})));`).join('\n      ');
  const cell = K.floor === 'terracotta' ? '0.4' : '0.5';
  return `    {
      float gin = -1e3;
      ${dists}
      if (gin > -1.0) {
        float n = texture(uTex, vec3(vPos.xz * 0.09, ${L.Plaster}.0)).a;
        float keep = hash12(floor(vPos.xz / ${cell}) + 17.0);
        float gW = step(keep * 1.5, gin + (n - 0.5) * 1.6);
        vec3 earth = tex(uv, ${L.Dirt}.0, false).rgb * ${v3(K.groundTint)};
        ${K.groundGrass > 0 ? `float gn = texture(uTex, vec3(vPos.xz * 0.05, ${L.Siding}.0)).a;
        vec3 grass = tex(uv, ${L.Grass}.0, false).rgb;
        grass = mix(vec3(dot(grass, vec3(0.33))), grass, 0.7) * vec3(0.9, 0.95, 0.78);
        earth = mix(earth, grass, smoothstep(0.42, 0.62, gn) * smoothstep(0.6, 2.0, gin) * ${f1(K.groundGrass)});` : ''}
        // a packed, lighter track down the middle of each patch
        earth *= 1.0 + 0.07 * smoothstep(1.6, 3.4, gin);
        albedo = mix(albedo, earth, gW);
      }
    }`;
}

/** patterned tile runners: cream tiles with a teal four-point star and a copper ring, a copper band around the edge */
function rugGlsl(): string {
  if (!K.rugs.length) return '';
  const copper = v3(hexRGB(K.inlay)), cream = v3(hexRGB(0xf3dcb4)), teal = v3(hexRGB(0x2a8a84)), grout = v3(hexRGB(0xd4b68e));
  return K.rugs.map((r) => `    {
      float rd = rect(vPos.xz, vec2(${f1(r[0])}, ${f1(r[1])}), vec2(${f1(r[2])}, ${f1(r[3])}));
      float fwR = max(fwidth(rd), 0.002);
      if (rd < fwR) {
        vec2 f = fract((vPos.xz - vec2(${f1(r[0] + 0.2)}, ${f1(r[1] + 0.2)})) / 0.8) - 0.5;
        float ax = abs(f.x), ay = abs(f.y);
        // a four-point star with curved sides, and a small cream diamond in its heart
        float star = sqrt(ax) + sqrt(ay) - 0.62;
        float fs = clamp(fwidth(star), 0.002, 0.03);
        float heart = ax + ay - 0.07;
        float fh = max(fwidth(heart), 0.002);
        float ring = abs(max(ax, ay) - 0.43) * 0.8 - 0.018;
        float gl = (0.5 - max(ax, ay)) * 0.8 - 0.005;
        float fr = max(fwidth(ring), 0.001);
        vec3 rc = ${cream} * (0.94 + 0.1 * tex(uv, ${L.Tile}.0, false).a);
        rc = mix(rc, ${copper} * 0.95, smoothstep(fr, -fr, ring));
        rc = mix(rc, ${teal}, smoothstep(fs, -fs, star) * smoothstep(-fh, fh, heart));
        rc = mix(rc, ${grout}, smoothstep(fr, -fr, gl));
        rc = mix(rc, ${copper} * (0.9 + 0.2 * tex(vPos.xz * 0.5, ${L.Metal}.0, true).r), smoothstep(-0.2 - fwR, -0.2 + fwR, rd));
        albedo = mix(albedo, rc, smoothstep(fwR, -fwR, rd));
      }
    }`).join('\n');
}

const frag = /* glsl */ `
precision highp sampler2DArray;
precision highp sampler2DShadow;
uniform sampler2DArray uTex;
// the sharp set: big-surface layers at twice the resolution, once they have loaded
uniform sampler2DArray uTexHi;
uniform float uHiOn;
uniform sampler2DShadow uShadow;
uniform float uShadowOn, uShTexel, uShBias;
// a muzzle flash lighting the walls and floor around it for a frame or two
uniform vec4 uFlash;
varying vec3 vSh;
uniform vec3 uTint[${N_MATS}];
uniform float uLayer[${N_MATS}];
uniform float uUnder[${N_MATS}];
uniform float uGlow[${N_MATS}];
uniform vec3 uSunDir, uSun, uSky, uGround, uBounce, uFog;
uniform float uFogNear, uFogFar, uBaked;
${K.festival ? `uniform vec4 uPool[${NPOOL}];` : ''}
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vLight;
flat varying int vMat;
flat varying int vTone;
uniform vec3 uPal[8];

const float LSCALE[${LAYER_COUNT}] = float[${LAYER_COUNT}](${LS});
const float HIIDX[${LAYER_COUNT}] = float[${LAYER_COUNT}](${HI_IDX});

float rect(vec2 p, vec2 a, vec2 b) {
  vec2 d = max(a - p, p - b);
  return max(d.x, d.y);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// stencil letters in a -1..1 box: distance to the stroke's centre line
float glyphA(vec2 q) {
  return min(min(seg(q, vec2(-0.62, -0.95), vec2(0.0, 0.95)), seg(q, vec2(0.62, -0.95), vec2(0.0, 0.95))), seg(q, vec2(-0.33, -0.2), vec2(0.33, -0.2)));
}
float glyphB(vec2 q) {
  float d = seg(q, vec2(-0.5, -0.95), vec2(-0.5, 0.95));
  d = min(d, seg(q, vec2(-0.5, 0.95), vec2(0.15, 0.95)));
  d = min(d, seg(q, vec2(-0.5, 0.0), vec2(0.2, 0.0)));
  d = min(d, seg(q, vec2(-0.5, -0.95), vec2(0.2, -0.95)));
  vec2 u = q - vec2(0.15, 0.475); if (u.x > 0.0) d = min(d, abs(length(u) - 0.475));
  vec2 l = q - vec2(0.2, -0.475); if (l.x > 0.0) d = min(d, abs(length(l) - 0.475));
  return d;
}
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sunShadow() {
  vec3 c = vSh;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  c.z -= uShBias;
  float o = uShTexel;
  // hardware 2x2 filtering on each tap: a soft but clean edge, like a painted shadow
  float s = texture(uShadow, c) * 2.0;
  s += texture(uShadow, c + vec3(o, o * 0.4, 0.0));
  s += texture(uShadow, c + vec3(-o * 0.4, o, 0.0));
  s += texture(uShadow, c + vec3(-o, -o * 0.4, 0.0));
  s += texture(uShadow, c + vec3(o * 0.4, -o, 0.0));
  return s / 6.0;
}
vec4 tex(vec2 uv, float layer, bool box) {
  vec2 u = box ? uv : uv * LSCALE[int(layer)];
  // gradients taken before the branch, so mip selection is right at material edges
  vec2 gx = dFdx(u), gy = dFdy(u);
  float hi = HIIDX[int(layer)];
  if (uHiOn > 0.5 && hi >= 0.0) return textureGrad(uTexHi, vec3(u, hi), gx, gy);
  return textureGrad(uTex, vec3(u, layer), gx, gy);
}

// wall paint by area, so each part of the map reads at a glance
vec3 zoneTint(vec3 p) {
  if (p.z > ${f1(K.attackZ)}) return ${v3(K.walls.attack)};
  if (p.z < ${f1(K.defendZ)}) return ${v3(K.walls.defend)};
  if (p.x < ${f1(K.aX)}) return ${v3(K.walls.a)};
  if (p.x > ${f1(K.bX)}) return ${v3(K.walls.b)};
  return ${v3(K.walls.mid)};
}
// shutters, doors and awnings: a colour that pops against the area's walls
vec3 accentTint(vec3 p) {
  if (p.z > ${f1(K.attackZ)}) return ${v3(K.accents.attack)};
  if (p.z < ${f1(K.defendZ)}) return ${v3(K.accents.defend)};
  if (p.x < ${f1(K.aX)}) return ${v3(K.accents.a)};
  if (p.x > ${f1(K.bX)}) return ${v3(K.accents.b)};
  return ${v3(K.accents.mid)};
}

void main() {
  vec3 N = normalize(vN);
  int m = vMat;
  vec3 tint = uTint[m];
  float layer = uLayer[m], under = uUnder[m];
  bool box = m == ${Mat.Cover} || m == ${Mat.Window} || m == ${Mat.Shutter} || m == ${Mat.Awning} || m == ${Mat.Case} || m == ${Mat.Vent} || m == ${Mat.Sign} || m == ${Mat.Solar} || m == ${Mat.Hazard};
  // the floor inlays and the site letters, painted over the floor below
  float inlay = 0.0, grateK = 0.0;
  vec2 grateUv = vec2(0.0);
  bool vertical = abs(N.y) < 0.5;
  vec2 uv = vUv;
  float wearBias = 0.0;

  // each house its own paint, leaning toward the area's colour so areas still read
  if (m == ${Mat.Wall}) tint = mix(zoneTint(vPos + N * 0.6), uPal[vTone], ${f1(K.paletteMix)});
  // site boxes and platforms: painted masonry in the site colour
  if (m == ${Mat.SiteA} || m == ${Mat.SiteB}) { layer = ${L.Plaster}.0; under = ${L.StoneBase}.0; }
  if (m == ${Mat.Shutter} || m == ${Mat.Awning}) tint = accentTint(vPos);
  if (m == ${Mat.Door}) tint = accentTint(vPos) * 0.75;
  if (m == ${Mat.Facade}) {
    // skyline: each building its own colour, with windows on a grid
    vec2 cell = floor(vPos.xz / 9.0);
    float h = hash12(cell);
    tint = mix(${v3(K.skyline[0])}, h > 0.5 ? ${v3(K.skyline[1])} : ${v3(K.skyline[2])}, fract(h * 7.0));
    if (vertical && vPos.y > 1.0) {
      vec2 w = vec2(vUv.x * 2.0, vPos.y) / vec2(3.0, 3.4);
      vec2 f = fract(w);
      if (f.x > 0.3 && f.x < 0.7 && f.y > 0.25 && f.y < 0.8) {
        layer = ${L.Window}.0; under = -1.0; box = true;
        uv = vec2((f.x - 0.3) / 0.4, (f.y - 0.25) / 0.55);
        tint = vec3(1.0);
      }
    }
  }
  bool street = m == ${Mat.Floor} && N.y > 0.5;
  float fwInlay = 0.0;
  if (street) {
    // streets: inlay strips every 8 m both ways, a grate where two cross (concrete maps only)
    ${K.floor === 'concrete' ? `vec2 g8 = vPos.xz / 8.0, c8 = abs(fract(g8 + 0.5) - 0.5) * 8.0;
    float ci = min(c8.x, c8.y); fwInlay = max(fwidth(ci), 0.004);
    inlay = smoothstep(0.065 + fwInlay, 0.065 - fwInlay, ci);
    if (max(c8.x, c8.y) < 0.38) { grateK = 1.0; grateUv = (fract(g8 + 0.5) - 0.5) * 8.0 / 0.76 + 0.5; }` : ''}
    // spawn rooms: wooden decking
    if (vPos.z > ${f1(K.deck[1])} && vPos.z < ${f1(K.deck[3])} && vPos.x > ${f1(K.deck[0])} && vPos.x < ${f1(K.deck[2])}) { layer = ${L.Wood}.0; tint = vec3(0.80, 0.68, 0.58); under = -1.0; inlay = 0.0; grateK = 0.0; }
  }

  vec4 t = tex(uv, layer, box);
  if (m == ${Mat.Sign}) {
    // a lit sign: the glyphs glow in the sign's colour on a dark panel
    vec3 col = mix(vec3(0.05, 0.06, 0.07), tint * 2.2, t.r);
    float dist = length(vPos - cameraPosition);
    gl_FragColor = vec4(mix(col, uFog, smoothstep(uFogNear, uFogFar, dist) * 0.85), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  if (layer == ${L.Cobble}.0 || layer == ${L.Flagstone}.0) {
    // ground stones: keep the shapes, soften the grout so the floor sits back behind the walls
    vec3 avg = textureLod(uTex, vec3(0.5, 0.5, layer), 9.0).rgb;
    t.rgb = mix(avg, t.rgb, layer == ${L.Cobble}.0 ? 0.5 : 0.62);
  }
  vec3 albedo = t.rgb * tint;

  if (under >= 0.0) {
    float y = vPos.y;
    if (m == ${Mat.Floor}) {
      // ground: dirt and grass patches worn into the paving, mostly near walls
      float n = texture(uTex, vec3(vPos.xz * 0.035, ${L.Plaster}.0)).a;
      float d = smoothstep(0.36, 0.26, n) * 0.35;
      vec3 dirt = tex(uv, ${L.Dirt}.0, false).rgb * vec3(1.0, 0.95, 0.88);
      vec3 grass = tex(uv, ${L.Grass}.0, false).rgb;
      grass = mix(vec3(dot(grass, vec3(0.33))), grass, 0.75) * vec3(0.92, 0.95, 0.8);
      vec3 ground = dirt;
      albedo = mix(albedo, ground, d);
    } else {
      // chipped paint: more wear low down and at random patches; a dark lip at each chip edge
      float mask = layer == ${L.Plaster}.0 || layer == ${L.Siding}.0 ? t.a : tex(uv, ${L.Plaster}.0, false).a;
      float big = texture(uTex, vec3(vPos.xz * 0.05 + vPos.y * 0.03, ${L.Siding}.0)).a;
      // clean paint with a little wear: scuffed low down and the odd patch, never all over
      // clean modern paint: only the odd scuffed patch
      float wear = 0.01 + 0.08 * smoothstep(0.74, 0.9, big) + wearBias;
      vec3 bare = tex(uv, under, false).rgb;
      float paint = smoothstep(wear - 0.012, wear + 0.012, mask);
      // a painted light rim on the paint's edge, like a brush catching the chip
      float lip = smoothstep(wear + 0.05, wear + 0.012, mask) * paint;
      albedo = mix(bare * 0.92, albedo * (1.0 + 0.1 * lip), paint);
    }
  }

  if (street) {
    vec3 metal = ${v3(hexRGB(K.inlay))} * (0.9 + 0.25 * tex(vPos.xz * 0.5, ${L.Metal}.0, true).r);
    albedo = mix(albedo, metal, inlay);
    if (grateK > 0.0) albedo = tex(grateUv, ${L.Grate}.0, true).rgb * ${v3(hexRGB(K.inlay))} * 1.2;
${groundGlsl()}
${rugGlsl()}
    // bomb sites: clean tiles in the site colour, a hazard border and a big painted letter,
    // every edge blended over a pixel so none of them steps
    float dA = rect(vPos.xz, vec2(${f1(K.siteRectA[0])}, ${f1(K.siteRectA[1])}), vec2(${f1(K.siteRectA[2])}, ${f1(K.siteRectA[3])}));
    float dB = rect(vPos.xz, vec2(${f1(K.siteRectB[0])}, ${f1(K.siteRectB[1])}), vec2(${f1(K.siteRectB[2])}, ${f1(K.siteRectB[3])}));
    float d = min(dA, dB);
    float fw = max(fwidth(d), 0.002);
    if (d < fw) {
      bool isA = dA < dB;
      vec3 site = tex(uv, ${L.Tile}.0, false).rgb * (isA ? ${v3(K.cobbleA)} : ${v3(K.cobbleB)});
      vec2 c = isA ? vec2(${f1((K.siteRectA[0] + K.siteRectA[2]) / 2)}, ${f1((K.siteRectA[1] + K.siteRectA[3]) / 2)})
                   : vec2(${f1((K.siteRectB[0] + K.siteRectB[2]) / 2)}, ${f1((K.siteRectB[1] + K.siteRectB[3]) / 2)});
      // read from the attackers' side (south), so up the letter is -z
      vec2 q = vec2(vPos.x - c.x, c.y - vPos.z) / 3.0;
      float gd = isA ? glyphA(q) : glyphB(q);
      float gw = max(fwidth(gd), 0.002);
      float letterW = smoothstep(0.16 + gw, 0.16 - gw, gd) * 0.85;
      site = mix(site, vec3(0.95, 0.94, 0.9) * (0.88 + 0.12 * tex(uv, ${L.Tile}.0, false).a), letterW);
      float borderW = smoothstep(-0.6 - fw, -0.6 + fw, d);
      float hazW = smoothstep(-0.45 - fw, -0.45 + fw, d);
      site = mix(site, (isA ? ${v3(K.borderA)} : ${v3(K.borderB)}) * (0.9 + 0.2 * tex(uv, ${L.Metal}.0, false).r), borderW);
      ${K.monastery || K.siteTrim === 'brass' ? 'site = mix(site, vec3(0.86, 0.66, 0.27) * (0.85 + 0.3 * tex(uv, ' + L.Metal + '.0, false).r), hazW * (1.0 - smoothstep(-0.3 - fw, -0.3 + fw, d)));' : 'site = mix(site, tex(uv, ' + L.Hazard + '.0, false).rgb, hazW);'}
      albedo = mix(albedo, site, smoothstep(fw, -fw, d));
    }
  }
  // walls: metal cladding along the foot, with a trim on top
  if (vertical && m == ${Mat.Wall} && vPos.y < 1.12) {
    vec2 pu = vec2(dot(vPos.xz, vec2(-N.z, N.x)), vPos.y) * 0.5;
    vec3 clad = tex(pu, ${L.Panel}.0, true).rgb * ${v3(hexRGB(K.cladding))};
    albedo = vPos.y > 1.04 ? ${v3(hexRGB(K.inlay))} * 1.05 : clad;
  }
  // fine grain up close: the surface's own texture again at a finer scale, so it stays crisp at arm's length
  if (!box) {
    float nearK = 1.0 - smoothstep(3.0, 12.0, length(vPos - cameraPosition));
    if (nearK > 0.0) albedo *= 1.0 + (tex(uv * 3.7, layer, false).a - 0.5) * 0.16 * nearK;
  }
  // painted gradient: walls a little darker toward the ground, as a painter would
  if (vertical) albedo *= mix(0.84, 1.03, smoothstep(0.0, 3.2, vPos.y));
  // a broad painted wash across every surface so no repeat of a texture reads twice
  if (!box) {
    float wash = textureLod(uTex, vec3(vPos.xz * 0.013 + vec2(vPos.y * 0.011), ${L.Plaster}.0), 5.0).a;
    albedo *= 0.93 + 0.12 * smoothstep(0.2, 0.8, wash);
  }

  float ao = mix(1.0, vLight.x, uBaked);
  float ndl = max(dot(N, uSunDir), 0.0);
  float sunVis = uShadowOn > 0.5 ? (ndl > 0.0 ? sunShadow() : 0.0) : mix(1.0, vLight.y, uBaked);
  vec3 skyL = mix(uGround, uSky, N.y * 0.5 + 0.5) * (ao * (0.45 + 0.55 * ao));
  vec3 light = uSun * (ndl * sunVis) + skyL + uBounce * (1.0 - abs(N.y)) * ao;
  if (uFlash.w > 0.001) {
    vec3 fl = uFlash.xyz - vPos;
    float fd = dot(fl, fl);
    light += vec3(1.0, 0.72, 0.38) * uFlash.w * max(0.25, dot(N, fl * inversesqrt(fd + 1e-4))) / (1.0 + fd * 0.6);
  }
${K.festival ? `  // festival night: warm light from the paper lanterns over the lanes
  {
    vec3 pl = vec3(0.0);
    for (int i = 0; i < ${NPOOL}; i++) {
      vec3 d = uPool[i].xyz - vPos;
      float dd = dot(d, d), k = max(0.0, 1.0 - dd * (1.0 / 72.0));
      if (k > 0.0) pl += vec3(uPool[i].w * k * k * (0.3 + 0.7 * max(0.0, dot(N, d * inversesqrt(dd + 1e-4)))));
    }
    light += vec3(1.0, 0.5, 0.24) * pl * ao;
  }` : ''}
  vec3 col = albedo * light + tint * uGlow[m];
${K.festival ? `  // lit windows: most rooms have a lamp on behind the glass
  if (layer == ${L.Window}.0) {
    vec2 wc = floor(vec2(dot(vPos.xz, vec2(0.37, 0.61)), vPos.y) / vec2(1.6, 2.4));
    float on = step(0.28, hash12(wc + 3.1));
    float g = smoothstep(0.2, 0.65, dot(t.rgb, vec3(0.33)));
    col = mix(col, t.rgb * vec3(1.5, 0.95, 0.5) * (0.7 + 0.5 * hash12(wc)) + vec3(0.18, 0.08, 0.02), g * on);
  }` : ''}

  float dist = length(vPos - cameraPosition);
  col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist) * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** the lantern pools: the great tree, the stone lanterns, then points along the strings */
function festivalPools(): Vector4[] {
  const L = MAP.geom?.layout;
  const extra: [number, number, number, number][] = [];
  let c: [number, number] = [0, 0];
  for (const m of L?.landmarks ?? []) {
    const x = (m.r[0] + m.r[2]) / 2, z = (m.r[1] + m.r[3]) / 2;
    if (m.kind === 'sakura') { extra.push([x, m.h + 3.2, z, 2.6]); c = [x, z]; }
  }
  for (const m of L?.landmarks ?? []) if (m.kind === 'toro' && extra.length < 6) extra.push([(m.r[0] + m.r[2]) / 2, m.h - 0.3, (m.r[1] + m.r[3]) / 2, 0.9]);
  return lanternPools(L?.flags ?? [], extra, NPOOL, c).map((p) => new Vector4(...p));
}

export interface WorldMesh {
  mesh: Group;
  /** resolves with the bake time in ms when the baked light is in */
  baked: Promise<number>;
  /** resolves when the painted textures are in (false if they failed to load) */
  textures: Promise<boolean>;
  /** start loading the sharp texture set (once play starts); safe to call again */
  sharpen(): void;
  /** wind: seconds since start */
  tick(t: number): void;
  /** a muzzle flash at (x, y, z) lighting the map; intensity 0 turns it off */
  flash(x: number, y: number, z: number, intensity: number): void;
  triangles: number;
}

/**
 * The whole static map, its dressing and the skyline as one mesh: one draw call.
 * Geometry is built at once with flat light; a worker bakes ambient occlusion and
 * sun shadows per vertex, and the light fades in when it arrives.
 */
export function buildWorldMesh(renderer: WebGLRenderer): WorldMesh {
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const w = bakeMap({ skipLight: true });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(w.position, 3));
  g.setAttribute('normal', new BufferAttribute(w.normal, 3));
  g.setAttribute('uv', new BufferAttribute(w.uv, 2));
  const lightAttr = new BufferAttribute(w.light, 2);
  g.setAttribute('aLight', lightAttr);
  g.setAttribute('aMat', new BufferAttribute(w.mat, 1));
  g.setIndex(new BufferAttribute(w.index, 1));
  g.computeBoundingSphere();

  const tint: Color[] = [], layer: number[] = [], under: number[] = [], glow: number[] = [];
  for (let i = 0; i < N_MATS; i++) {
    const m = MATS[i as Mat] ?? { tint: 0xff00ff, layer: L.Plaster, under: -1 };
    // the map picks its own floor and site colours
    // the map's own wall under-paint: red brick in the hill town, sandstone blocks in the market
    // poured concrete, painted, with nothing showing through (the modern set)
    if (i === Mat.Wall && K.wallUnder === 'none') { tint.push(new Color(K.mats[i] ?? m.tint)); layer.push(L.Concrete); under.push(-1); glow.push(0); continue; }
    if (i === Mat.Wall && K.wallUnder === 'stone') { tint.push(new Color(K.mats[i] ?? m.tint)); layer.push(m.layer); under.push(L.StoneBase); glow.push(0); continue; }
    if (i === Mat.Floor) { tint.push(new Color(K.floorTint)); layer.push(K.floor === 'terracotta' ? L.Terracotta : L.Concrete); under.push(L.Dirt); glow.push(0); continue; }
    const hex = i === Mat.Floor ? K.floorTint : i === Mat.SiteA ? K.siteA : i === Mat.SiteB ? K.siteB : K.mats[i] ?? m.tint;
    tint.push(new Color(hex)); layer.push(m.layer); under.push(m.under); glow.push(m.glow ?? 0);
  }
  // until the painted textures arrive: one plain white layer
  const blank = new DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1);
  blank.needsUpdate = true;
  const mat = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTex: { value: blank },
      uTexHi: { value: blank },
      uHiOn: { value: 0 },
      uTint: { value: tint },
      uLayer: { value: layer },
      uUnder: { value: under },
      uGlow: { value: glow },
      uPal: { value: Array.from({ length: 8 }, (_, i) => { const c = K.palette[i % K.palette.length]; return new Color().setRGB(c[0], c[1], c[2]); }) },
      uSunDir: { value: new Vector3().copy(LOOK.sunDir) },
      uSun: { value: LOOK.sun },
      uSky: { value: LOOK.sky },
      uGround: { value: LOOK.ground },
      uBounce: { value: LOOK.bounce },
      uFog: { value: LOOK.fog },
      uFogNear: { value: LOOK.fogNear },
      uFogFar: { value: LOOK.fogFar },
      uBaked: { value: 0 },
      uShadow: { value: null },
      uShadowM: { value: null },
      uShadowOn: { value: 0 },
      uShTexel: { value: 0 },
      uShBias: { value: 0 },
      uFlash: { value: new Vector4(0, 0, 0, 0) },
      ...(K.festival ? { uPool: { value: festivalPools() } } : {}),
    },
  });
  const textures = loadWorldTextures(maxAnisotropy).then((t) => {
    mat.uniforms.uTex.value = t;
    // leaves need their cut-outs for the shadow pass
    drawShadow();
    return true;
  })
    .catch((e) => { console.error('world textures', e); return false; });
  // the sharp set loads once play starts (never on the menu, where a map switch reloads the
  // page mid-download), a moment after so it never holds up the first frames
  let sharpAsked = false;
  const sharpen = () => {
    if (sharpAsked) return;
    sharpAsked = true;
    void textures.then((ok) => {
      if (!ok) return;
      setTimeout(() => {
        loadSharpTextures(maxAnisotropy).then((hi) => { mat.uniforms.uTexHi.value = hi; mat.uniforms.uHiOn.value = 1; })
          .catch((e) => console.warn('sharp textures', e));
      }, 1500);
    });
  };
  const world = new Mesh(g, mat);
  world.matrixAutoUpdate = false;
  world.name = 'world';

  // hand-placed scenery: same material, its own light (a rough ambient term per vertex)
  const pr = buildProps(MAP_BOXES), pg = pr.geo;
  const plates = MAP.geom ? placeCallouts(MAP.geom) : [];
  const kit = MAP.geom ? buildTownKit(MAP_BOXES, MAP.geom, { roofs: K.roofs, modern: K.modern, monastery: K.monastery, festival: K.festival }, signBoxes(plates)) : null;
  const fol = buildFoliage(K.foliage ?? (K.roofs === 'flat' && !K.monastery ? 'palm' : 'olive'), kit?.foliage);
  addTrunks(pg, fol.trunks);
  for (const m of MAP.geom?.layout.landmarks ?? []) if (m.kind === 'sakura') greatCherry(fol.geo, (m.r[0] + m.r[2]) / 2, (m.r[1] + m.r[3]) / 2, m.h);
  if (kit) appendGeo(pg, kit.geo);
  if (MAP.geom) { buildLandmarks(MAP.geom.layout, { roofs: K.roofs, backdrop: K.backdrop }, pg); signBrackets(plates, pg); }
  const gp = new BufferGeometry();
  gp.setAttribute('position', new BufferAttribute(Float32Array.from(pg.pos), 3));
  gp.setAttribute('normal', new BufferAttribute(Float32Array.from(pg.nor), 3));
  gp.setAttribute('uv', new BufferAttribute(Float32Array.from(pg.uv), 2));
  gp.setAttribute('aLight', new BufferAttribute(Float32Array.from(pg.light), 2));
  gp.setAttribute('aMat', new BufferAttribute(Float32Array.from(pg.mat), 1));
  gp.setIndex(new BufferAttribute(Uint32Array.from(pg.idx), 1));
  gp.computeBoundingSphere();
  const props = new Mesh(gp, mat);
  props.matrixAutoUpdate = false;
  props.name = 'props';
  const foliage = buildFoliageMesh(fol.geo, mat.uniforms);
  const mesh = new Group();
  mesh.add(world, props, foliage.mesh);
  if (MAP.geom?.layout.flags?.length) mesh.add(K.festival ? buildLanternMesh(MAP.geom.layout.flags) : buildFlagMesh(MAP.geom.layout.flags));
  if (K.festival) {
    const tree = MAP.geom?.layout.landmarks?.find((m) => m.kind === 'sakura');
    const c: [number, number] = tree ? [(tree.r[0] + tree.r[2]) / 2, (tree.r[1] + tree.r[3]) / 2] : [0, 0];
    mesh.add(buildFireworks(c));
    if (tree) mesh.add(buildPetals(c[0], c[1], tree.h));
  }
  if (K.backdrop === 'sea') mesh.add(buildSeaMesh(K.light));
  const signs = buildSignMesh(plates, K.signs ?? { bg: 0xf3ede2, fg: 0x1f5a5c, edge: 0x1f5a5c }, maxAnisotropy);
  if (signs) mesh.add(signs);
  mesh.matrixAutoUpdate = false;

  // the sun's view of the arena (the skyline outside it is always lit)
  const shadow = new SunShadow(2048, LOOK.sunDir, { min: new Vector3(-48, -1, -80), max: new Vector3(48, 16, 88) });
  const cam = shadow.camera;
  const u = mat.uniforms;
  u.uShadow.value = shadow.target.depthTexture;
  u.uShadowM.value = shadow.matrix;
  u.uShTexel.value = 1 / shadow.size;
  u.uShBias.value = 0.04 / (cam.far - cam.near);
  u.uShadowOn.value = 1;
  // uniforms must be set first: the leaf depth pass reads uShadowM
  const drawShadow = () => {
    try { shadow.render(renderer, [world, props], foliage); }
    catch (e) { console.error('sun shadow', e); u.uShadowOn.value = 0; }
  };
  drawShadow();

  const apply = (light: Float32Array) => {
    if (light.length !== w.light.length) return false;
    (lightAttr.array as Float32Array).set(light);
    lightAttr.needsUpdate = true;
    const u = mat.uniforms.uBaked;
    const t0 = performance.now();
    const fade = () => { u.value = Math.min(1, (performance.now() - t0) / 400); if (u.value < 1) requestAnimationFrame(fade); };
    fade();
    return true;
  };
  const baked = new Promise<number>((resolve) => {
    let done = false;
    const onMain = () => { if (done) return; done = true; setTimeout(() => { const b = bakeMap(); apply(b.light); resolve(b.ms); }, 0); };
    try {
      const worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module', name: MAP.id });
      // the worker says 'ready' once it is listening, and the bake is asked for only after that;
      // if it never answers, the main thread bakes instead
      const giveUp = setTimeout(() => { worker.terminate(); onMain(); }, 12000);
      worker.onmessage = (e: MessageEvent<'ready' | { light: Float32Array; ms: number }>) => {
        if (e.data === 'ready') { worker.postMessage(0); return; }
        clearTimeout(giveUp); worker.terminate();
        if (done) return;
        if (apply(e.data.light)) { done = true; resolve(e.data.ms); } else onMain();
      };
      worker.onerror = () => { clearTimeout(giveUp); worker.terminate(); onMain(); };
    } catch {
      onMain();
    }
  });
  return { mesh, baked, textures, sharpen, triangles: w.triangleCount + pg.triangles + fol.geo.triangles, tick: (t: number) => { foliage.uTime.value = t; },
    flash: (x: number, y: number, z: number, k: number) => { (mat.uniforms.uFlash.value as Vector4).set(x, y, z, k); } };
}
