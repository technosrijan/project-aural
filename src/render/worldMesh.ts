import {
  BufferAttribute, BufferGeometry, Color, DataArrayTexture, Group, type Camera, type Matrix4, Mesh, type Scene, ShaderMaterial, Sphere, type Texture, Vector3, Vector4, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { Mat, type Box } from '../sim/map';
import { L, LAYER_COUNT, LAYER_METRES } from '../world/tex';
import { ownSet, ownSharp, sharpIndex } from '../world/ownTextures';
import { type Beside, setTextureAnisotropy, loadSharpTextures, loadWorldTextures } from '../world/worldTextures';
import { HI_LAYERS } from '../world/atlas';
import { buildSignMesh } from './signMesh';
import { buildFlagMesh } from './flagMesh';
import { buildFireworks, buildLanternMesh, buildPetals } from './festivalMesh';
import { buildSeaMesh } from './seaMesh';
import { buildFoliageMesh } from './foliageMesh';
import { MAP } from '../sim/map';
import { LOOK } from './look';
import { mark } from '../debug/glitchLog';
import { applySettle } from '../world/coplanar';
import { Skin } from '../world/skin';
import type { Parts } from '../world/rows';
import { SunShadow } from './sunShadow';
import { bakeMap } from './worldDef';
import { staticGeo } from './staticGeo';
import { askLight, loadLight } from './light';
import { enc } from './gi';
import { N_MATS, matLook, wallLook } from './matLook';


const vert = /* glsl */ `
attribute vec4 aGi;    // light from the sky and from sunlit things nearby (square-rooted, 2 at most)
attribute vec4 aFace;  // where on its face: metres from the middle, then the half sizes
attribute float aMat;
uniform mat4 uShadowM;
varying vec3 vSh;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vGi;
varying vec4 vFace;
flat varying int vMat;
flat varying int vTone;
void main() {
  vPos = position;
  vN = normal;
  vUv = uv;
  vGi = aGi.rgb * aGi.rgb * 2.0;
  vFace = aFace * 64.0;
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
/** what the foot of every wall is made of, and how high it stands */
const PLINTH_LAYER: number = K.plinth === 'panel' ? L.Panel : K.plinth === 'wood' ? L.Siding : L.StoneBase;
const PLINTH = K.plinth === 'panel' ? 1.05 : 0.62;
const LS = LAYER_METRES.map((m) => (2 / m).toFixed(4)).join(', ');
const HI_IDX = sharpIndex(MAP.id, HI_LAYERS, LAYER_COUNT).map((i) => i.toFixed(1)).join(', ');

/** bare earth where the paving gives way: whole tiles drop out along a ragged edge, earth (and grass) beyond */
function groundGlsl(): string {
  if (!K.ground.length) return '';
  const dists = K.ground.map((r) => `gin = max(gin, -rect(vPos.xz, vec2(${f1(r[0])}, ${f1(r[1])}), vec2(${f1(r[2])}, ${f1(r[3])})));`).join('\n      ');
  const cell = K.floor === 'terracotta' ? '0.4' : '0.5';
  // a map with little grass has it in a few full tufty patches, not a thin sprinkle everywhere
  const bare = 0.42 + 0.5 * Math.max(0, 1 - K.groundGrass / 0.5) ** 2;
  return `    {
      float gin = -1e3;
      ${dists}
      if (gin > -1.0) {
        float n = texture(uTex, vec3(vPos.xz * 0.09, ${L.Plaster}.0)).a;
        float keep = hash12(floor(vPos.xz / ${cell}) + 17.0);
        float gW = step(keep * 1.5, gin + (n - 0.5) * 1.6);
        vec3 earth = texG(uv, ${L.Dirt}.0, gx, gy).rgb * ${v3(K.groundTint)} * mix(0.92, 1.07, smoothstep(0.3, 0.7, n));
        ${K.groundGrass > 0 ? `float gn = texture(uTex, vec3(vPos.xz * 0.05, ${L.Siding}.0)).a;
        // turned off the streets' own directions, so a metre of lawn repeating never lines up with anything
        const mat2 TURN = mat2(0.82, 0.57, -0.57, 0.82);
        vec3 grass = texG(TURN * uv, ${L.Grass}.0, TURN * gx, TURN * gy).rgb;
        // it grows out over the earth blade by blade: the light tips reach furthest. Far off, where blades are too small to tell, it thins evenly
        float grown = smoothstep(${f1(bare)}, ${f1(bare + 0.2)}, gn) * smoothstep(0.6, 2.0, gin) * 1.2;
        float blade = smoothstep(0.0, 0.16, grown - 1.0 + smoothstep(0.1, 0.42, grass.g));
        blade = mix(blade, min(grown * 0.85, 1.0), smoothstep(5.0, 14.0, viewD));
        earth = mix(earth, grass * mix(vec3(1.72, 1.36, 1.6), vec3(1.42, 1.28, 1.7), smoothstep(0.3, 0.7, n)), blade);` : ''}
        // a packed, lighter track down the middle of each patch
        earth *= 1.0 + 0.07 * smoothstep(1.6, 3.4, gin);
        albedo = mix(albedo, earth, gW);
        paved = 1.0 - gW;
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
        vec3 rc = ${cream} * (0.94 + 0.1 * texG(uv, ${L.Tile}.0, gx, gy).a);
        rc = mix(rc, ${copper} * 0.95, smoothstep(fr, -fr, ring));
        rc = mix(rc, ${teal}, smoothstep(fs, -fs, star) * smoothstep(-fh, fh, heart));
        rc = mix(rc, ${grout}, smoothstep(fr, -fr, gl));
        rc = mix(rc, ${copper} * (0.9 + 0.2 * texG(uv, ${L.Metal}.0, gx, gy).r), smoothstep(-0.2 - fwR, -0.2 + fwR, rd));
        albedo = mix(albedo, rc, smoothstep(fwR, -fwR, rd));
      }
    }`).join('\n');
}

/**
 * The map's one shader does walls, floors and the rooms behind windows. A phone's GPU sets aside room for the greediest
 * path through it at every pixel, so slower phones get it in three parts, each with only its own code (PART), and with
 * fewer readings where that hardly shows (LIGHT): the sun's shadow read in full only along its edges, and the fine grain only within
 * a few steps. Everything else, every texture and line, is the same picture.
 */
const PART_WINDOW = 1, PART_FLOOR = 2, PART_WALL = 3;
const frag = /* glsl */ `
#ifndef PART
#define PART 0
#endif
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
uniform vec3 uSunDir, uSun, uSky, uFog, uZenith, uHorizon;
uniform float uFogNear, uFogFar;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vGi;
varying vec4 vFace;
flat varying int vMat;
flat varying int vTone;
uniform vec3 uPal[8];
// what each house paint lies on: brick, stone, panels (-1: the map's own wall), and how much that lifts it
uniform float uToneL[8], uToneK[8];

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
#ifdef LIGHT
  // two readings, either side: where they agree this is plain sun or plain shade, which is nearly everywhere.
  // Only along a shadow's edge are the four below read too, so it runs as smooth as ever
  float s0 = texture(uShadow, vec3(c.xy - uShTexel * vec2(0.9, 0.45), c.z)), s1 = texture(uShadow, vec3(c.xy + uShTexel * vec2(0.9, 0.45), c.z));
  if (s0 + s1 < 0.001 || s0 + s1 > 1.999) return s0;
#endif
  // a 3 by 3 tent in four reads, each placed so the phone's own 2 by 2 filter does the rest: edges
  // run smooth instead of in steps
  vec2 p = c.xy / uShTexel + 0.5, b = floor(p), f = p - b;
  b = (b - 0.5) * uShTexel;
  vec2 w0 = 3.0 - 2.0 * f, w1 = 1.0 + 2.0 * f, o0 = ((2.0 - f) / w0 - 1.0) * uShTexel, o1 = (f / w1 + 1.0) * uShTexel;
  float s = w0.x * w0.y * texture(uShadow, vec3(b + vec2(o0.x, o0.y), c.z));
  s += w1.x * w0.y * texture(uShadow, vec3(b + vec2(o1.x, o0.y), c.z));
  s += w0.x * w1.y * texture(uShadow, vec3(b + vec2(o0.x, o1.y), c.z));
  s += w1.x * w1.y * texture(uShadow, vec3(b + vec2(o1.x, o1.y), c.z));
  return s * 0.0625;
}
// Every quad of pixels lies in one triangle, and a triangle is one material, so the usual sampling (which
// is quicker on a phone than explicit gradients) picks the right mip wherever only the material decides.
vec4 tex(vec2 uv, float layer, bool box) {
  vec2 u = box ? uv : uv * LSCALE[int(layer)];
  float hi = HIIDX[int(layer)];
  if (uHiOn > 0.5 && hi >= 0.0) return texture(uTexHi, vec3(u, hi));
  return texture(uTex, vec3(u, layer));
}
// for a read that only some pixels of a surface need: the gradients come from outside the branch
vec4 texG(vec2 uv, float layer, vec2 gx, vec2 gy) {
  float k = LSCALE[int(layer)], hi = HIIDX[int(layer)];
  if (uHiOn > 0.5 && hi >= 0.0) return textureGrad(uTexHi, vec3(uv * k, hi), gx * k, gy * k);
  return textureGrad(uTex, vec3(uv * k, layer), gx * k, gy * k);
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

#if PART < 2
// the room behind a pane: a box with a back wall, sides, floor and ceiling, worked out from where the eye
// looks through the glass, so it moves as a real room would. f: metres from the pane's middle, hs: its half sizes
vec3 roomAt(vec2 f, vec2 hs, vec3 rd, float h, float lamp, float day, bool shop) {
  bool big = hs.x > 1.0;
  // each pane's own number, rounded: the last digits differ from pixel to pixel, and would speckle everything picked by it
  h = (floor(h * 251.0) + 0.5) / 251.0;
  // what a shop sells (facade.ts): 0 shelves, 1 a café, 2 a few things on show, 3 heaps and flowers
  int kind = shop ? int(h * 4.0) : -1;
  if (shop) h = fract(h * 4.0);
  vec2 R = hs + vec2(0.5, 0.3);
  float D = shop ? 1.5 : 2.4, h2 = fract(h * 57.3), h3 = fract(h * 311.7);
  float sx = rd.x < 0.0 ? -1.0 : 1.0, sy = rd.y < 0.0 ? -1.0 : 1.0;
  float tz = D / max(-rd.z, 0.02), tx = (sx * R.x - f.x) / (sx * max(abs(rd.x), 1e-3)), ty = (sy * R.y - f.y) / (sy * max(abs(rd.y), 1e-3));
  float t = min(tz, min(tx, ty)), deep = clamp(-rd.z * t / D, 0.0, 1.0);
  vec2 q = f + rd.xy * t;
  vec3 paint = mix(vec3(0.62, 0.52, 0.40), h2 > 0.5 ? vec3(0.36, 0.46, 0.46) : vec3(0.55, 0.36, 0.28), h3);
  vec3 c = paint;
  if (t == ty) c = rd.y < 0.0 ? vec3(0.30, 0.19, 0.11) : big ? mix(vec3(0.5), vec3(1.6, 1.5, 1.3), step(0.8, fract(q.x * 0.55 + h))) : paint * 1.15;
  else if (t == tz) {
    if (kind == 1) {
      // panelled to waist height, a chalked menu, and bottles on one high shelf
      c = q.y < -R.y * 0.1 ? paint * (0.42 + 0.1 * step(0.1, fract(q.x * 3.0))) : paint * 1.1;
      vec2 e = abs(q - vec2((h2 - 0.5) * R.x, R.y * 0.3)) - vec2(0.42, 0.26);
      float inb = max(e.x, e.y);
      if (inb < 0.0) c = inb > -0.04 ? vec3(0.3, 0.18, 0.1) : mix(vec3(0.05, 0.07, 0.06), vec3(0.75), step(0.62, fract((q.y + 0.03) * 9.0)) * step(0.35, hash12(floor(vec2(q.x * 16.0, q.y * 9.0)))) * step(-0.36, e.x));
    } else if (kind == 2) {
      // a plain wall, washed with light from above, a panel of colour on it
      vec3 tone = 0.35 + 0.5 * vec3(fract(h2 * 5.1), fract(h2 * 9.7), fract(h2 * 3.3));
      c = mix(paint * 1.25, tone, step(abs(fract(q.x * 0.5 + h3) - 0.5), 0.16)) * (0.75 + 0.5 * smoothstep(-R.y, R.y, q.y));
    } else if (shop) {
      // shelves of goods along the back
      vec2 g = vec2(q.x * 7.0 + h * 9.0, (q.y + R.y) * 2.6), i = floor(g), k = g - i;
      float r = hash12(i + h * 40.0);
      vec3 goods = 0.3 + 0.55 * vec3(fract(r * 7.1), fract(r * 13.7), fract(r * 29.3));
      c = mix(paint * 0.7, goods * paint * 1.7, step(k.y, 0.35 + r * 0.45) * step(0.1, k.x) * step(k.x, 0.9) * step(0.12, r));
      c *= 1.0 - 0.45 * step(0.9, k.y);
    } else if (!big) {
      // a picture, or a doorway, on the far wall
      vec2 e = abs(q - vec2((h2 - 0.5) * R.x, h3 > 0.5 ? 0.1 : -0.35 * R.y)) - (h3 > 0.5 ? vec2(0.26, 0.2) : vec2(0.32, 0.8 * R.y));
      if (max(e.x, e.y) < 0.0) c = h3 > 0.5 ? (max(e.x, e.y) > -0.04 ? vec3(0.2, 0.13, 0.08) : vec3(0.35, 0.42, 0.5)) : vec3(0.13, 0.09, 0.07);
    }
  }
  // and what stands further forward in it
  if (kind > 0) {
    float dm = kind == 3 ? 0.35 : 0.7, tm = dm / max(-rd.z, 0.02);
    vec2 p = f + rd.xy * tm;
    float fl = p.y + hs.y + 0.12; // above the shop's floor line, roughly
    if (tm < t && abs(p.x) < R.x) {
      if (kind == 1) {
        // round tables with chairs, and shaded lamps over them
        float cx = floor(p.x / 1.15) + 0.5, x = p.x - cx * 1.15;
        if (abs(fl - 0.55) < 0.03 && abs(x) < 0.32 || abs(x) < 0.03 && fl < 0.55) { c = vec3(0.24, 0.13, 0.07); q = p; deep = 0.4; }
        else if (abs(abs(x) - 0.46) < 0.025 && fl < 0.85 || abs(abs(x) - 0.40) < 0.08 && abs(fl - 0.38) < 0.03) { c = vec3(0.16, 0.09, 0.06); q = p; deep = 0.4; }
        float ly = p.y - R.y * 0.52;
        if (abs(x) < 0.012 && ly > 0.0) c = vec3(0.03);
        if (ly < 0.0 && ly > -0.17 && abs(x) < 0.05 - ly * 0.75) return vec3(1.7, 1.05, 0.5) * (0.55 + 0.45 * lamp) * (0.75 - ly * 2.0);
      } else if (kind == 2) {
        // plinths of different heights, one thing on each
        float w = 0.72, i = floor(p.x / w), x = p.x - (i + 0.5) * w, r = hash12(vec2(i, h * 31.0)), top = 0.3 + 0.35 * r;
        vec3 tone = 0.2 + 0.75 * vec3(fract(r * 5.7), fract(r * 11.3), fract(r * 23.9));
        if (abs(x) < 0.19 && fl < top) { c = vec3(0.82, 0.78, 0.7) * (abs(x) > 0.17 ? 0.7 : 1.0); q = p; deep = 0.3; }
        else {
          float y = fl - top;
          float o = r < 0.33 ? length(vec2(x, y - 0.17)) - 0.16 : r < 0.66 ? max(abs(x) - 0.13, abs(y - 0.2) - 0.2) : max(abs(x) - 0.05 - 0.09 * smoothstep(0.0, 0.36, y), abs(y - 0.18) - 0.18);
          if (o < 0.0) { c = tone * (o > -0.025 ? 0.65 : 1.0) * (0.8 + 0.5 * smoothstep(-0.1, 0.1, x + y - 0.15)); q = p; deep = 0.25; }
        }
      } else {
        // tiers of crates, each heaped with one colour
        float k = clamp(floor(fl / 0.3), 0.0, 2.0), y = fl - k * 0.3, w = 0.36, i = floor(p.x / w + k * 0.5), x = p.x / w + k * 0.5 - i - 0.5, r = hash12(vec2(i, k + h * 17.0));
        float heap = 0.12 + 0.13 * sqrt(max(0.0, 1.0 - 5.0 * x * x)) + 0.02 * sin(p.x * 90.0);
        vec3 fruit = r < 0.25 ? vec3(0.85, 0.26, 0.14) : r < 0.5 ? vec3(0.92, 0.66, 0.16) : r < 0.75 ? vec3(0.42, 0.6, 0.2) : vec3(0.82, 0.42, 0.55);
        if (fl < 0.86 && y < heap) { c = y < 0.11 ? vec3(0.42, 0.27, 0.15) * (abs(x) > 0.46 ? 0.5 : 1.0) : fruit * (0.65 + 0.5 * hash12(floor(p * 26.0))); q = p; deep = 0.12; }
      }
    }
  }
  // daylight falls off away from the pane; a lamp hangs from the ceiling of the rooms that are lit
  float glow = lamp / (0.55 + dot(q - vec2(0.0, R.y * 0.6), q - vec2(0.0, R.y * 0.6)) * 0.35);
  c *= day * (0.5 - 0.36 * deep) * (t == ty && rd.y < 0.0 ? 1.5 : 1.0) + glow * vec3(3.0, 1.95, 1.05);
  // curtains drawn back to the sides, or a blind part way down
  if (!shop && !big && h3 < 0.62) {
    float w = hs.x * (0.24 + 0.22 * h2) + 0.03 * sin(f.y * 5.0), x = hs.x - abs(f.x);
    float fold = 0.82 + 0.18 * sin(x * 60.0);
    if (x < w) c = mix(vec3(0.72, 0.68, 0.6), h2 > 0.6 ? vec3(0.62, 0.3, 0.22) : vec3(0.42, 0.52, 0.5), step(0.35, h2)) * fold * (day * 0.62 + lamp * vec3(0.55, 0.36, 0.2));
  } else if (!shop && h3 > (big ? 0.7 : 0.86) && f.y > hs.y * (1.0 - 2.0 * h2 * 0.6)) c = vec3(0.74, 0.7, 0.6) * (0.9 + 0.1 * sin(f.y * 90.0)) * (day * 0.6 + lamp * vec3(0.6, 0.4, 0.22));
  return c;
}
#endif

void main() {
  vec3 N = normalize(vN);
#if PART == 1
  const int m = ${Mat.Window};
#elif PART == 2
  const int m = ${Mat.Floor};
#else
  int m = vMat;
#endif
  vec3 tint = uTint[m];
  float layer = uLayer[m], under = uUnder[m];
  bool box = m == ${Mat.Cover} || m == ${Mat.Window} || m == ${Mat.Shutter} || m == ${Mat.Awning} || m == ${Mat.Case} || m == ${Mat.Vent} || m == ${Mat.Sign} || m == ${Mat.Solar} || m == ${Mat.Hazard};
  bool vertical = abs(N.y) < 0.5;
  vec2 uv = vUv;
  float wearBias = 0.0;

  // each house its own paint, leaning toward the area's colour so areas still read
  if (m == ${Mat.Wall}) tint = mix(zoneTint(vPos + N * 0.6), uPal[vTone], ${f1(K.paletteMix)});
  if (m == ${Mat.Wall} && uToneL[vTone] >= 0.0) { layer = uToneL[vTone]; under = -1.0; tint *= uToneK[vTone]; }
  // site boxes and platforms: painted masonry in the site colour
  if (m == ${Mat.SiteA} || m == ${Mat.SiteB}) { layer = vertical ? ${L.Plaster}.0 : ${L.Flagstone}.0; under = vertical ? ${L.StoneBase}.0 : -1.0; }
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
  float paved = 1.0; // 0 on open ground
#if PART == 1 || PART == 3
  const bool street = false;
#else
  bool street = m == ${Mat.Floor} && N.y > 0.5;
#endif
  if (street) {
    // spawn rooms: wooden decking
    if (vPos.z > ${f1(K.deck[1])} && vPos.z < ${f1(K.deck[3])} && vPos.x > ${f1(K.deck[0])} && vPos.x < ${f1(K.deck[2])}) { layer = ${L.Wood}.0; tint = vec3(0.80, 0.68, 0.58); under = -1.0; }
  }

  // broad, slow noise, read once and used for wear, worn ground and the painted wash
  vec4 macro = textureLod(uTex, vec3(vPos.xz * 0.05 + vPos.y * 0.03, ${L.Plaster}.0), 2.0);
  float viewD = length(vPos - cameraPosition);
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  vec4 t = tex(uv, layer, box);
  // the painted brick is a strong red: on a whole house front it's quietened to a fired-clay brown
  if (m == ${Mat.Wall} && layer == ${L.Brick}.0) { t.rgb = mix(vec3(dot(t.rgb, vec3(0.45, 0.45, 0.1))), t.rgb, 0.5); t.rgb = mix(vec3(0.225, 0.135, 0.105), t.rgb, 0.62); }
  if (m == ${Mat.Sign}) {
    // a lit sign: the glyphs glow in the sign's colour on a dark panel
    vec3 col = mix(vec3(0.05, 0.06, 0.07), tint * 2.2, t.r);
    float dist = length(vPos - cameraPosition);
    gl_FragColor = vec4(mix(col, uFog, smoothstep(uFogNear, uFogFar, dist) * 0.85), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec3 albedo = t.rgb * tint;

  if (under >= 0.0) {
    float y = vPos.y;
    if (m == ${Mat.Floor}) {
      // ground: dirt and grass patches worn into the paving, mostly near walls
      float d = smoothstep(0.36, 0.26, macro.a) * 0.3;
      if (d > 0.004) albedo = mix(albedo, texG(uv, ${L.Dirt}.0, gx, gy).rgb * vec3(1.0, 0.95, 0.88), d);
    } else {
      // chipped paint: more wear low down and at random patches; a dark lip at each chip edge
      float mask = layer == ${L.Plaster}.0 || layer == ${L.Siding}.0 ? t.a : tex(uv, ${L.Plaster}.0, false).a;
      float big = macro.a;
      // clean paint with a little wear: scuffed low down and the odd patch, never all over
      // clean modern paint: only the odd scuffed patch
      float wear = 0.01 + 0.17 * smoothstep(0.66, 0.88, big) + 0.05 * smoothstep(1.6, 0.5, y) * smoothstep(0.5, 0.8, big) + wearBias;
      float paint = smoothstep(wear - 0.012, wear + 0.012, mask);
      // a painted light rim on the paint's edge, like a brush catching the chip
      float lip = smoothstep(wear + 0.05, wear + 0.012, mask) * paint;
      albedo *= 1.0 + 0.1 * lip;
      if (paint < 0.996) albedo = mix(texG(uv, under, gx, gy).rgb * 0.92, albedo, paint);
    }
  }

#if PART == 0 || PART == 2
  if (street) {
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
      vec3 site = texG(uv, ${L.Tile}.0, gx, gy).rgb * (isA ? ${v3(K.cobbleA)} : ${v3(K.cobbleB)});
      vec2 c = isA ? vec2(${f1((K.siteRectA[0] + K.siteRectA[2]) / 2)}, ${f1((K.siteRectA[1] + K.siteRectA[3]) / 2)})
                   : vec2(${f1((K.siteRectB[0] + K.siteRectB[2]) / 2)}, ${f1((K.siteRectB[1] + K.siteRectB[3]) / 2)});
      // read from the attackers' side (south), so up the letter is -z
      vec2 q = vec2(vPos.x - c.x, c.y - vPos.z) / 3.0;
      float gd = isA ? glyphA(q) : glyphB(q);
      float gw = max(fwidth(gd), 0.002);
      float letterW = smoothstep(0.16 + gw, 0.16 - gw, gd) * 0.85;
      site = mix(site, vec3(0.95, 0.94, 0.9) * (0.88 + 0.12 * texG(uv, ${L.Tile}.0, gx, gy).a), letterW);
      float borderW = smoothstep(-0.6 - fw, -0.6 + fw, d);
      float hazW = smoothstep(-0.45 - fw, -0.45 + fw, d);
      site = mix(site, (isA ? ${v3(K.borderA)} : ${v3(K.borderB)}) * (0.9 + 0.2 * texG(uv, ${L.Metal}.0, gx, gy).r), borderW);
      ${!K.modern || K.siteTrim === 'brass' ? 'site = mix(site, vec3(0.86, 0.66, 0.27) * (0.85 + 0.3 * texG(uv, ' + L.Metal + '.0, gx, gy).r), hazW * (1.0 - smoothstep(-0.3 - fw, -0.3 + fw, d)));' : 'site = mix(site, texG(uv, ' + L.Hazard + '.0, gx, gy).rgb, hazW);'}
      albedo = mix(albedo, site, smoothstep(fw, -fw, d));
    }
  }
#endif
  // walls stand on a plinth: a course of the map's own stone, timber or panel, with a lip that catches the light
  if (vertical && m == ${Mat.Wall} && vPos.y < ${f1(PLINTH)}) {
    vec2 pu = vec2(dot(vPos.xz, vec2(-N.z, N.x)), vPos.y) * 0.5;
    albedo = texG(pu, ${PLINTH_LAYER}.0, gx, gy).rgb * ${v3(hexRGB(K.cladding))};
    float lip = ${f1(PLINTH)} - vPos.y;
    albedo *= lip < 0.07 ? 1.18 : 1.0 - 0.28 * smoothstep(0.13, 0.07, lip);
  }
  // fine grain up close: the surface's own texture again at a finer scale, so it stays crisp at arm's length
  if (!box) {
#ifdef LIGHT
    float nearK = 1.0 - smoothstep(2.0, 6.0, viewD);
#else
    float nearK = 1.0 - smoothstep(3.0, 12.0, viewD);
#endif
    if (nearK > 0.0) albedo *= 1.0 + (tex(uv * 3.7, layer, false).a - 0.5) * 0.3 * nearK * paved; // the paving's own grain, not on earth or grass
  }
  // a broad painted wash across every surface so no repeat of a texture reads twice
  if (!box) albedo *= 0.92 + 0.14 * smoothstep(0.25, 0.75, macro.a);
  // painted edges: paint and stone catch the light where a corner has been knocked about, and the
  // last hand's width before an edge lifts a little, the way a painter turns a form
  if (m != ${Mat.Window} && m != ${Mat.Sign} && m != ${Mat.Lamp} && m != ${Mat.Facade} && viewD < 34.0) {
    vec2 ed = vFace.zw - abs(vFace.xy);
    float e = min(ed.x, ed.y), size = min(vFace.z, vFace.w);
    float w = min(0.034, size * 0.3), fe = fwidth(e);
    float hl = smoothstep(w + fe, w * 0.35, e + (t.a - 0.5) * w * 1.2 + (macro.a - 0.5) * w);
    float fade = 1.0 - smoothstep(16.0, 34.0, viewD);
    albedo = mix(albedo, albedo * 1.3 + 0.05, hl * fade * 0.62);
    albedo *= 1.0 + 0.09 * smoothstep(min(0.45, size), 0.0, e) * fade;
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float sunVis = ndl > 0.0 && uShadowOn > 0.5 ? sunShadow() : 0.0;
  vec3 light = uSun * (ndl * sunVis) + vGi;
  if (uFlash.w > 0.001) {
    vec3 fl = uFlash.xyz - vPos;
    float fd = dot(fl, fl);
    light += vec3(1.0, 0.72, 0.38) * uFlash.w * max(0.25, dot(N, fl * inversesqrt(fd + 1e-4))) / (1.0 + fd * 0.6);
  }
  vec3 col = albedo * light + tint * uGlow[m];
  // windows and shopfronts: the room behind, and the sky on the glass
#if PART < 2
  if (m == ${Mat.Window}) {
    vec3 px = dFdx(vPos), py = dFdy(vPos);
    vec2 fx = dFdx(vFace.xy), fy = dFdy(vFace.xy);
    float det = fx.x * fy.y - fy.x * fx.y;
    vec3 T = (px * fy.y - py * fx.y) * sign(det), B = (py * fx.x - px * fy.x) * sign(det);
    T = normalize(T + 1e-9); B = normalize(B + 1e-9);
    vec3 V = (vPos - cameraPosition) / viewD;
    float h = vUv.x;
    bool shop = vUv.y > 0.5;
    vec3 rm = roomAt(vFace.xy, vFace.zw, vec3(dot(V, T), dot(V, B), -abs(dot(V, N))), h, (shop ? 1.0 : step(${K.festival ? '0.18' : K.modern ? '0.34' : '0.86'}, h)) * ${K.festival ? '0.85' : K.modern ? '0.7' : '0.24'}, ${K.festival ? '0.12' : K.modern ? '0.45' : '0.62'}, shop);
    vec3 R = reflect(V, N);
    float fr = ${K.festival || K.modern ? '0.10' : '0.20'} + 0.7 * pow(1.0 - max(0.0, dot(R, N)), 4.0);
    // broad slanting streaks, the way sky lies on old glass
    float st = smoothstep(0.35, 0.65, fract((vFace.x + vFace.y * 0.6) * 0.45 + h * 3.0)) * 0.12;
    vec3 sky = mix(uHorizon, uZenith, smoothstep(-0.25, 0.45, R.y)) * (0.35 + 0.65 * min(1.0, dot(vGi, vec3(0.8))));
    col = mix(rm * (0.55 + 0.45 * min(1.0, dot(vGi, vec3(0.9)))), sky, min(0.9, fr + st));
    // the pane's own edge is dark where the frame shades it
    vec2 ed = vFace.zw - abs(vFace.xy);
    col *= 0.62 + 0.38 * smoothstep(0.0, 0.16, min(ed.x, ed.y));
  } else
#endif
  if (layer == ${L.Window}.0) {
    vec3 R = reflect(normalize(vPos - cameraPosition), N);
    float fr = 0.22 + 0.6 * pow(1.0 - max(0.0, dot(R, N)), 3.0);
    ${K.festival || K.modern ? `vec2 wc = floor(vec2(dot(vPos.xz, vec2(0.37, 0.61)), vPos.y) / vec2(1.6, 2.4));
    col = mix(col, t.rgb * vec3(1.5, 0.95, 0.5) * (0.7 + 0.5 * hash12(wc)) + vec3(0.18, 0.08, 0.02), smoothstep(0.2, 0.65, dot(t.rgb, vec3(0.33))) * step(0.4, hash12(wc + 3.1)));` : ''}
    col = mix(col, mix(uHorizon, uZenith, smoothstep(0.0, 0.6, R.y)) * (0.35 + 0.65 * min(1.0, dot(vGi, vec3(0.8)))), t.a * fr);
  }
  // the grade: richer colour, and a little more bite between lit and shaded
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  col = max(vec3(0.0), mix(vec3(lum), col, 1.11)) * (0.80 + 0.34 * smoothstep(0.02, 0.6, lum));
  col = mix(col, uFog, smoothstep(uFogNear, uFogFar, viewD) * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface WorldMesh {
  mesh: Group;
  /** the town's own shadow map, as the world's shader reads it */
  sunMap: { uShadow: { value: Texture | null }; uShadowM: { value: Matrix4 | null }; uShBias: { value: number } };
  /** resolves with the bake time in ms when the baked light is in */
  baked: Promise<number>;
  /** resolves when the painted textures are in (false if they failed to load) */
  textures: Promise<boolean>;
  /** the lighter way of drawing the map, for phones short of time: `ready` builds its shaders in the background and says when they can be used (without it, they are used at once) */
  setLight(on: boolean, ready?: (probe: Mesh) => Promise<unknown>): Promise<void>;
  /** how sharp far floors are (4, or 8 on Ultra), at once */
  setAnisotropy(n: number): void;
  /** start loading the sharp texture set (once play starts); safe to call again */
  sharpen(): void;
  /** WebGPU draws: the sun's shadows, which WebGL then never made (`by` draws a scene into them) */
  shade(by: (target: WebGLRenderTarget, scene: Scene, camera: Camera, first: boolean) => void): void;
  /** WebGL has to take over on a phone that had only WebGPU: the map's pictures and shadows, loaded for it */
  forWebGL(): Promise<void>;
  /** wind: seconds since start; and the eye, for leaving out what's too small to see from there */
  tick(t: number, eye?: { position: { x: number; z: number }; fov: number }): void;
  /** a muzzle flash at (x, y, z) lighting the map; intensity 0 turns it off */
  flash(x: number, y: number, z: number, intensity: number): void;
  triangles: number;
  /** what is drawn on the walls, for bullet marks; and how the blocks are parted into houses */
  skin: Skin;
  parts?: ReadonlyMap<Box, Parts>;
}

/** how the map is parted for drawing: squares this wide, metres */
const PART = 28;
/** the small pieces in smaller squares, so they stop close to where they should */
const FINE_PART = 14;
/** pieces thinner than a couple of fingers are left out of the parts further off than this, metres (a scope brings them closer) */
const FINE = 22;
/** and the tiniest of those (glazing bars, bolts, slivers under 4 cm) stop at this distance already */
const TINY = 9;
/** narrow pieces up to a hand wide (sills, frames, rungs) stay in their part's own list, at its end, and stop with a part whose near edge is this far off */
const NARROW = 26;
/** one mesh for each square of the map, all on the same buffers, so what's behind you or off to the side is never sent to be drawn */
function parted(g: BufferGeometry, idx: Uint32Array, mat: ShaderMaterial, pieces: number, mats: ArrayLike<number>): { all: Mesh[]; fine: Mesh[]; coarse: Mesh[] } {
  const tiny = new Set<number>(), narrow = new Set<number>();
  const pos = g.getAttribute('position').array as Float32Array, lists = new Map<number, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x = (pos[a] + pos[b] + pos[c]) / 3, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    // the far skyline: one part to each side of the map
    const far = Math.abs(x) > 48 || z < -80 || z > 60;
    let key = far ? 1000 + (Math.abs(x) > 48 ? (x > 0 ? 1 : 2) : z > 0 ? 3 : 4) : Math.floor((x + 48) / PART) * 16 + Math.floor((z + 80) / PART);
    if (t >= pieces && !far) {
      const e = (i: number, j: number) => Math.hypot(pos[i] - pos[j], pos[i + 1] - pos[j + 1], pos[i + 2] - pos[j + 2]), p = e(a, b), q = e(b, c), r = e(c, a), h = (p + q + r) / 2, area = 2 * Math.sqrt(Math.max(0, h * (h - p) * (h - q) * (h - r)));
      const wide = area / Math.min(Math.max(p, q), Math.max(q, r), Math.max(r, p));
      if (area < 0.008 || wide < 0.04) tiny.add(t);
      if (area < 0.03 || wide < 0.066) key = 500 + Math.floor((x + 48) / FINE_PART) * 16 + Math.floor((z + 80) / FINE_PART);
      else if (area < 0.07 || wide < 0.1) narrow.add(t);
    }
    const l = lists.get(key); if (l) l.push(t); else lists.set(key, [t]);
  }
  const fine: Mesh[] = [], coarse: Mesh[] = [];
  const all = [...lists].map(([key, list]) => {
    let l = list;
    // the tiniest last, so that a shorter run of the same list leaves them out
    const small = key >= 500 && key < 1000, last = small ? tiny : narrow;
    // and windows, floors and walls together, for the shader in three parts (setLight)
    const part = (t: number) => { const m = mats[idx[t]] & 31; return (last.has(t) ? 3 : 0) + (m === Mat.Window ? 0 : m === Mat.Floor ? 1 : 2); };
    const own6: number[][] = [[], [], [], [], [], []];
    for (const t of l) own6[part(t)].push(t);
    l = own6.flat();
    const own = new Uint32Array(l.length * 3), q = new BufferGeometry(), lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9), v = new Vector3();
    l.forEach((t, k) => { for (let j = 0; j < 3; j++) { const i = own[k * 3 + j] = idx[t + j]; v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); lo.min(v); hi.max(v); } });
    for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
    q.setIndex(new BufferAttribute(own, 1));
    // (used only where the material comes in parts; one material draws the list in one go)
    own6.reduce((from, o, k) => { if (o.length) q.addGroup(from, o.length * 3, k % 3); return from + o.length * 3; }, 0);
    q.boundingSphere = new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2);
    const m = new Mesh(q, mat);
    m.matrixAutoUpdate = false; m.name = 'world';
    if (key < 1000) { (small ? fine : coarse).push(m); m.userData.most = l.reduce((k, t) => k + (last.has(t) ? 0 : 3), 0); }
    return m;
  });
  return { all, fine, coarse };
}

/**
 * The light: worked out ahead and shipped with the map; if the file can't be had, a rough version is made here. On its own,
 * so that the lists the town was built from (some 15 MB) are let go once it is in.
 */
async function lightUp(S: ReturnType<typeof staticGeo>, g: BufferGeometry, gi: BufferAttribute, file: Promise<Response>): Promise<number> {
  const t0 = performance.now(), w = S.world, pg = S.props, nw = w.vertexCount, np = pg.mat.length, a = gi.array as Uint8Array;
  try {
    const l = await loadLight(MAP.id, file, nw, np);
    a.set(l.world); a.set(l.props, nw * 4);
    // surfaces that shared a plane step a few millimetres apart, so none flickers
    const at = g.getAttribute('position') as BufferAttribute, p = at.array as Float32Array;
    applySettle(l.settle, p.subarray(0, nw * 3), w.normal, 3, w.index, 0);
    applySettle(l.settle, p.subarray(nw * 3), pg.nor, 3, pg.idx, nw);
    at.needsUpdate = true;
  } catch (e) {
    console.warn('map light', e);
    const b = bakeMap({ holes: S.openings, parts: S.parts }), S2 = LOOK.sky, G = LOOK.ground;
    const put = (v: number, ao: number, ny: number) => { const k = ny * 0.5 + 0.5; a[v * 4] = enc((G.r + (S2.r - G.r) * k) * ao); a[v * 4 + 1] = enc((G.g + (S2.g - G.g) * k) * ao); a[v * 4 + 2] = enc((G.b + (S2.b - G.b) * k) * ao); };
    for (let v = 0; v < b.vertexCount; v++) put(v, b.light[v * 2], b.normal[v * 3 + 1]);
    for (let v = 0; v < np; v++) put(nw + v, pg.light[v * 2], pg.nor[v * 3 + 1]);
  }
  gi.needsUpdate = true;
  return performance.now() - t0;
}

/**
 * The whole static map, its dressing and the skyline.
 * Geometry is built at once with flat light; a worker bakes ambient occlusion and
 * sun shadows per vertex, and the light fades in when it arrives.
 */
export function buildWorldMesh(renderer: WebGLRenderer, anisotropy = 4, beside?: Beside, /** the phone draws through WebGPU: WebGL gets none of the big pictures */ alone = false): WorldMesh {
  // each step sharpens far floors a little and costs another read for every pixel of them
  let maxAnisotropy = Math.min(anisotropy, renderer.capabilities.getMaxAnisotropy());
  // what comes from outside is asked for first: it is on its way, and decoded in a worker, while the town is built here
  const lightFile = askLight(MAP.id), painted = loadWorldTextures(maxAnisotropy, ownSet(MAP.id), alone);
  const S = staticGeo(), w = S.world, pg = S.props, fol = S.foliage, plates = S.plates;
  const attrs = (g: BufferGeometry, src: { pos: ArrayLike<number>; nor: ArrayLike<number>; uv: ArrayLike<number>; mat: ArrayLike<number>; face: ArrayLike<number>; idx: ArrayLike<number> }) => {
    const n = src.mat.length, i8 = new Int8Array(n * 4), fc = new Int16Array(n * 4);
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) i8[v * 4 + c] = Math.round(src.nor[v * 3 + c] * 127);
    for (let k = 0; k < n * 4; k++) fc[k] = Math.round(Math.max(-1, Math.min(1, src.face[k] / 64)) * 32767);
    g.setAttribute('position', new BufferAttribute(Float32Array.from(src.pos), 3));
    g.setAttribute('normal', new BufferAttribute(i8, 4, true));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(src.uv), 2));
    g.setAttribute('aFace', new BufferAttribute(fc, 4, true));
    g.setAttribute('aMat', new BufferAttribute(Uint16Array.from(src.mat), 1));
    // until the light arrives: a plain sky
    const gi = new BufferAttribute(new Uint8Array(n * 4).fill(150), 4, true);
    g.setAttribute('aGi', gi);
    return gi;
  };
  // the blocks and everything hung on them share one set of buffers; what's drawn is picked by which part of
  // the map is in view (each part has its own list of triangles into the same buffers)
  const nw = w.vertexCount;
  const both = (a: ArrayLike<number>, b: ArrayLike<number>) => { const o = new Float32Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; };
  const idx = new Uint32Array(w.index.length + pg.idx.length);
  idx.set(w.index, 0);
  for (let k = 0; k < pg.idx.length; k++) idx[w.index.length + k] = pg.idx[k] + nw;
  const g = new BufferGeometry();
  const gi = attrs(g, { pos: both(w.position, pg.pos), nor: both(w.normal, pg.nor), uv: both(w.uv, pg.uv), mat: both(w.mat, pg.mat), face: both(w.face, pg.face), idx });

  const { tint, layer, under, glow } = matLook();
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
      uToneL: { value: wallLook().layer }, uToneK: { value: wallLook().lift }, uPal: { value: Array.from({ length: 8 }, (_, i) => { const c = K.palette[i % K.palette.length]; return new Color().setRGB(c[0], c[1], c[2]); }) },
      uSunDir: { value: new Vector3().copy(LOOK.sunDir) },
      uSun: { value: LOOK.sun },
      uSky: { value: LOOK.sky },
      uGround: { value: LOOK.ground },
      uZenith: { value: LOOK.zenith },
      uHorizon: { value: LOOK.horizon },
      uFog: { value: LOOK.fog },
      uFogNear: { value: LOOK.fogNear },
      uFogFar: { value: LOOK.fogFar },
      uShadow: { value: null },
      uShadowM: { value: null },
      uShadowOn: { value: 0 },
      uShTexel: { value: 0 },
      uShBias: { value: 0 },
      uFlash: { value: new Vector4(0, 0, 0, 0) },
    },
  });
  const textures = painted.then((t) => {
    mat.uniforms.uTex.value = t;
    // leaves need their cut-outs for the shadow pass
    drawShadow();
    return true;
  })
    .catch((e) => { console.error('world textures', e); return false; });
  // the sharp set loads once play starts (never on the menu, where a map switch reloads the
  // page mid-download), a moment after so it never holds up the first frames
  let sharpAsked = false, turn = 0;
  const sharpIn = (hi: DataArrayTexture) => { mat.uniforms.uTexHi.value = hi; mat.uniforms.uHiOn.value = 1; mark('sharp walls in'); };
  const sharpen = () => {
    if (sharpAsked) return;
    sharpAsked = true;
    void textures.then((ok) => {
      if (!ok) return;
      setTimeout(() => {
        // (the other engine may have taken over since: it asks for its own)
        const mine = turn; loadSharpTextures(renderer, maxAnisotropy, ownSharp(MAP.id), beside, { alone }).then((hi) => { if (mine === turn) sharpIn(hi); })
          .catch((e) => { if (mine === turn) console.warn('sharp textures', e); });
      }, 500);
    });
  };
  const setAnisotropy = (n: number) => {
    n = Math.min(n, renderer.capabilities.getMaxAnisotropy());
    if (n === maxAnisotropy) return;
    maxAnisotropy = n;
    setTextureAnisotropy(renderer, mat.uniforms.uTex.value, n); setTextureAnisotropy(renderer, mat.uniforms.uTexHi.value, n);
  };
  const { all: world, fine, coarse } = parted(g, idx, mat, w.index.length, g.getAttribute('aMat').array);
  let light: ShaderMaterial[] | null = null, wantLight = false;
  const setLight = async (on: boolean, ready?: (probe: Mesh) => Promise<unknown>) => {
    if (on === wantLight) return;
    wantLight = on;
    const use = (m: ShaderMaterial | ShaderMaterial[]) => { for (const x of world) x.material = m; };
    if (!on) { use(mat); return; }
    if (light) { use(light); return; }
    // the same numbers and textures as the one shader: both read the one set
    const parts = [PART_WINDOW, PART_FLOOR, PART_WALL].map((k) => new ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: mat.uniforms, defines: { PART: k, LIGHT: 1 } }));
    if (!ready) { light = parts; use(parts); return; }
    await ready(new Mesh(world[0].geometry, parts)).then(() => { mark('lighter painting ready'); light = parts; if (wantLight) use(parts); }, (e) => console.warn('light shaders', e));
  };
  const foliage = buildFoliageMesh(fol.geo, mat.uniforms);
  const mesh = new Group();
  mesh.add(...world, foliage.mesh);
  if (MAP.geom?.layout.flags?.length) mesh.add(K.festival ? buildLanternMesh(MAP.geom.layout.flags) : buildFlagMesh(MAP.geom.layout.flags));
  if (K.festival) {
    const tree = MAP.geom?.layout.landmarks?.find((m) => m.kind === 'sakura');
    const c: [number, number] = tree ? [(tree.r[0] + tree.r[2]) / 2, (tree.r[1] + tree.r[3]) / 2] : [0, 0];
    mesh.add(buildFireworks(c));
    if (tree) mesh.add(buildPetals(c[0], c[1], tree.h));
  }
  if (K.backdrop === 'sea') mesh.add(buildSeaMesh(K.light));
  const signs = buildSignMesh(plates, K.signs ?? { bg: 0xf3ede2, fg: 0x1f5a5c, edge: 0x1f5a5c }, maxAnisotropy, K.festival ? 0.8 : K.modern ? 0.62 : 0);
  if (signs) mesh.add(signs);
  mesh.matrixAutoUpdate = false;

  // the sun's view of the arena (the skyline outside it is always lit)
  const shadow = new SunShadow(4096, LOOK.sunDir, { min: new Vector3(-48, -1, -80), max: new Vector3(48, 16, 88) });
  const cam = shadow.camera;
  const u = mat.uniforms;
  u.uShadow.value = shadow.target.depthTexture;
  u.uShadowM.value = shadow.matrix;
  u.uShTexel.value = 1 / shadow.size;
  u.uShBias.value = 0.04 / (cam.far - cam.near);
  u.uShadowOn.value = 1;
  // everything casts one, also what tick() has left out as too small to see from where the camera happens to be, and the
  // leaves as they hang without wind: the shadows are the same at every start, whichever engine draws them
  const allThere = (draw: () => void) => {
    const was = [...fine, ...coarse].map((m) => [m, m.visible, m.geometry.drawRange.count] as const), t = foliage.uTime.value;
    for (const [m] of was) { m.visible = true; m.geometry.setDrawRange(0, Infinity); } foliage.uTime.value = 0;
    try { draw(); } finally { for (const [m, v, n] of was) { m.visible = v; m.geometry.setDrawRange(0, n); } foliage.uTime.value = t; }
  };
  // uniforms must be set first: the leaf depth pass reads uShadowM
  const drawShadow = () => {
    if (alone) return; // (WebGPU draws them itself: shade())
    try { allThere(() => shadow.render(renderer, world, foliage)); }
    catch (e) { console.error('sun shadow', e); u.uShadowOn.value = 0; }
  };
  drawShadow();

  const baked = lightUp(S, g, gi, lightFile);
  const shade: WorldMesh['shade'] = (by) => { if (alone) allThere(() => shadow.render((scene, camera, first) => by(shadow.target, scene, camera, first), world, foliage)); };
  const forWebGL = async () => {
    if (!alone) return;
    alone = false; const mine = ++turn;
    const hi = sharpAsked ? loadSharpTextures(renderer, maxAnisotropy, ownSharp(MAP.id), undefined, { rush: true }).catch(() => null) : null;
    const t = await loadWorldTextures(maxAnisotropy, ownSet(MAP.id));
    renderer.initTexture(t); u.uTex.value = t; u.uTexHi.value = blank; u.uHiOn.value = 0;
    await shadow.ready(renderer, world[0], foliage);
    drawShadow();
    const sharp = await hi; if (sharp && mine === turn) sharpIn(sharp);
  };
  return { mesh, sunMap: u as unknown as WorldMesh['sunMap'], baked, textures, sharpen, shade, forWebGL, setLight, setAnisotropy, skin: new Skin(pg.pos, pg.idx, pg.mat), parts: S.parts, triangles: w.triangleCount + pg.triangles + fol.geo.triangles, tick: (t, eye) => {
    foliage.uTime.value = t;
    if (!eye) return;
    // a narrower view (a scope) sees as if from nearer
    const near = Math.max(1, 0.55 / Math.tan((eye.fov * Math.PI) / 360)), reach = FINE * near;
    for (const m of fine) {
      const s = m.geometry.boundingSphere!, off = Math.hypot(s.center.x - eye.position.x, s.center.z - eye.position.z) - s.radius;
      m.visible = off < reach;
      if (m.visible) m.geometry.setDrawRange(0, off < reach * (TINY / FINE) ? Infinity : m.userData.most as number);
    }
    for (const m of coarse) {
      const s = m.geometry.boundingSphere!, off = Math.hypot(s.center.x - eye.position.x, s.center.z - eye.position.z) - s.radius;
      m.geometry.setDrawRange(0, off < NARROW * near ? Infinity : m.userData.most as number);
    }
  },
    flash: (x: number, y: number, z: number, k: number) => { (mat.uniforms.uFlash.value as Vector4).set(x, y, z, k); } };
}
