import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, type IUniform } from 'three';
import type { FoliageGeo } from '../world/foliage';

/**
 * Foliage gets its own draw call because its cards are cut out with discard,
 * which costs more on tile-based mobile GPUs than plain opaque geometry; keeping it
 * separate lets the opaque world draw at full speed. Shares the world's texture,
 * sun, sky, fog and shadow uniforms (the same objects, so updates reach both).
 */

const vert = /* glsl */ `
attribute vec4 aInfo; // layer, tint, ao, sway
uniform float uTime;
uniform mat4 uShadowM;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vSh;
flat varying float vLayer;
flat varying int vTint;
varying float vAo;
void main() {
  vec3 p = position;
  float w = aInfo.w;
  float ph = p.x * 0.31 + p.z * 0.23;
  p.x += w * (sin(uTime * 1.3 + ph) * 0.07 + sin(uTime * 3.1 + ph * 2.0) * 0.02);
  p.z += w * cos(uTime * 1.1 + ph * 1.3) * 0.05;
  p.y += w * sin(uTime * 2.3 + ph) * 0.02;
  vPos = p; vN = normal; vUv = uv;
  vLayer = aInfo.x; vTint = int(aInfo.y + 0.5); vAo = aInfo.z;
  vSh = (uShadowM * vec4(p + normal * 0.12, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const frag = /* glsl */ `
precision highp sampler2DArray;
precision highp sampler2DShadow;
uniform sampler2DArray uTex;
uniform sampler2DShadow uShadow;
uniform float uShadowOn, uShTexel, uShBias;
uniform vec3 uSunDir, uSun, uSky, uGround, uFog;
uniform float uFogNear, uFogFar;
uniform float uCut;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec3 vSh;
flat varying float vLayer;
flat varying int vTint;
varying float vAo;
const vec3 TINT[12] = vec3[12](vec3(1.0, 1.0, 0.9), vec3(0.72, 0.86, 0.8), vec3(0.95, 1.05, 0.8), vec3(1.0), vec3(0.6, 0.45, 0.35), vec3(1.25, 0.62, 0.82),
  vec3(1.12, 1.08, 0.62), vec3(0.52, 0.72, 0.62), vec3(0.88, 0.96, 0.84),
  // blossom: pale pink, pale pink lit from below, deep pink
  vec3(1.0, 0.70, 0.82), vec3(1.0, 0.72, 0.84), vec3(0.92, 0.44, 0.64));
float sunShadow() {
  vec3 c = vSh;
  if (uShadowOn < 0.5 || c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  c.z -= uShBias * 3.0;
  float o = uShTexel * 1.5;
  float s = texture(uShadow, c) * 2.0;
  s += texture(uShadow, c + vec3(o, 0.0, 0.0));
  s += texture(uShadow, c + vec3(-o, 0.0, 0.0));
  s += texture(uShadow, c + vec3(0.0, o, 0.0));
  s += texture(uShadow, c + vec3(0.0, -o, 0.0));
  return s / 6.0;
}
void main() {
  vec4 t = texture(uTex, vec3(vUv, vLayer));
  // the edge of a leaf covers part of a pixel: say how much, and the picture's samples smooth it
  float cut = clamp((t.a - 0.5) / max(fwidth(t.a), 1e-3) + 0.5, 0.0, 1.0);
  if (cut < uCut) discard;
  vec3 N = normalize(vN);
  vec3 albedo = t.rgb * TINT[vTint];
  // blossom: the leaf painting's light and shade, recoloured pink
  float lum = dot(t.rgb, vec3(0.3, 0.59, 0.11));
  if (vTint >= 9) albedo = mix(TINT[vTint] * 0.75, vec3(1.0, 0.92, 0.95), smoothstep(0.3, 0.75, lum)) * (0.7 + lum);
  float ndl = dot(N, uSunDir);
  float sun = sunShadow();
  // wrapped light plus a little sun shining through the leaves from behind
  float wrap = max(ndl * 0.6 + 0.4, 0.0);
  vec3 light = uSun * (wrap * sun * 0.9 + max(-ndl, 0.0) * 0.25 * sun)
    + mix(uGround, uSky, N.y * 0.5 + 0.5) * (0.5 + 0.5 * vAo);
  vec3 col = albedo * light * (0.55 + 0.45 * vAo);
  // the great tree's lowest clouds glow with the lantern light under them
  // blossom glows a little of its own in the night; the great tree's lowest clouds most
  if (vTint >= 9) col += albedo * (vTint == 10 ? vec3(0.55, 0.32, 0.3) : vec3(0.26, 0.14, 0.17)) * (0.6 + 0.4 * vAo);
  float dist = length(vPos - cameraPosition);
  col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist) * 0.85);
  gl_FragColor = vec4(col, cut);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const depthFrag = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uTex;
varying vec2 vUv;
flat varying float vLayer;
void main() {
  if (texture(uTex, vec3(vUv, vLayer)).a < 0.5) discard;
  gl_FragColor = vec4(1.0);
}`;

export interface FoliageMesh {
  mesh: Mesh;
  /** cut-out depth for the sun's shadow pass */
  depth: ShaderMaterial;
  uTime: IUniform<number>;
  /** drawn without samples, a leaf is there or not, pixel by pixel: it has to cover half of one. With them nearly nothing will do, they show how much */
  setHard(on: boolean): void;
}

export function buildFoliageMesh(f: FoliageGeo, shared: Record<string, IUniform>): FoliageMesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(f.pos), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(f.nor), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(f.uv), 2));
  g.setAttribute('aInfo', new BufferAttribute(Float32Array.from(f.info), 4));
  g.setIndex(new BufferAttribute(Uint32Array.from(f.idx), 1));
  g.computeBoundingSphere();
  const uTime = { value: 0 }, uCut = { value: 0.02 };
  const pick = (...k: string[]) => Object.fromEntries(k.map((n) => [n, shared[n]]));
  const mat = new ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: DoubleSide, alphaToCoverage: true,
    uniforms: {
      ...pick('uTex', 'uShadow', 'uShadowM', 'uShadowOn', 'uShTexel', 'uShBias', 'uSunDir', 'uSun', 'uSky', 'uGround', 'uFog', 'uFogNear', 'uFogFar'),
      uTime, uCut,
    },
  });
  const depth = new ShaderMaterial({
    vertexShader: vert, fragmentShader: depthFrag, side: DoubleSide,
    uniforms: { uTex: shared.uTex, uShadowM: shared.uShadowM, uTime: { value: 0 } },
  });
  const mesh = new Mesh(g, mat);
  mesh.matrixAutoUpdate = false;
  mesh.name = 'foliage';
  let hard = false;
  mesh.onBeforeRender = (r) => { uCut.value = hard && !r.getRenderTarget()?.samples ? 0.5 : 0.02; };
  return { mesh, depth, uTime, setHard: (on) => { hard = on; } };
}
