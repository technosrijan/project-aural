import {
  BufferAttribute, BufferGeometry, Color, DataArrayTexture, Mesh, ShaderMaterial, Vector3,
} from 'three';
import { Mat } from '../sim/map';
import { L, LAYER_METRES } from '../world/tex';
import { loadWorldTextures } from '../world/worldTextures';
import { LOOK } from './look';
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
  [Mat.SiteA]: { tint: 0x8fc4bb, layer: L.StoneBase, under: -1 },
  [Mat.SiteB]: { tint: 0xe6a184, layer: L.StoneBase, under: -1 },
  [Mat.Spawn]: { tint: 0xc9a77f, layer: L.Wood, under: -1 },
  [Mat.Range]: { tint: 0xf2c94a, layer: L.Metal, under: -1 },
  [Mat.Trim]: { tint: 0xe3d5bb, layer: L.StoneBase, under: -1 },
  [Mat.Stone]: { tint: 0xeadcc0, layer: L.StoneBase, under: -1 },
  [Mat.Accent]: { tint: 0x2f9e94, layer: L.Siding, under: L.Wood },
  [Mat.Roof]: { tint: 0xf0b49a, layer: L.Roof, under: -1 },
  [Mat.Lamp]: { tint: 0xffe7b0, layer: L.Metal, under: -1, glow: 2.2 },
  [Mat.Metal]: { tint: 0x4a4f58, layer: L.Metal, under: -1 },
  [Mat.Facade]: { tint: 0xe9d6b6, layer: L.Plaster, under: L.Brick },
};
const N_MATS = 16;

const vert = /* glsl */ `
attribute vec2 aLight;
attribute float aMat;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vLight;
flat varying int vMat;
void main() {
  vPos = position;
  vN = normal;
  vUv = uv;
  vLight = aLight;
  vMat = int(aMat + 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const LS = LAYER_METRES.map((m) => (2 / m).toFixed(4)).join(', ');

const frag = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec3 uTint[${N_MATS}];
uniform float uLayer[${N_MATS}];
uniform float uUnder[${N_MATS}];
uniform float uGlow[${N_MATS}];
uniform vec3 uSunDir, uSun, uSky, uGround, uBounce, uFog;
uniform float uFogNear, uFogFar, uBaked;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vLight;
flat varying int vMat;

const float LSCALE[16] = float[16](${LS});

float rect(vec2 p, vec2 a, vec2 b) {
  vec2 d = max(a - p, p - b);
  return max(d.x, d.y);
}
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 tex(vec2 uv, float layer, bool box) {
  return texture(uTex, vec3(box ? uv : uv * LSCALE[int(layer)], layer));
}

// wall paint by area, so each part of the map reads at a glance
vec3 zoneTint(vec3 p) {
  if (p.z > 30.5) return vec3(0.70, 0.78, 0.90);       // attacker spawn and range: pale blue
  if (p.z < -58.0) return vec3(0.95, 0.82, 0.55);      // defender spawn: ochre
  if (p.x < -13.0) return vec3(0.93, 0.66, 0.52);      // A side: coral
  if (p.x > 13.0) return vec3(0.62, 0.80, 0.74);       // B side: sage
  return vec3(0.95, 0.89, 0.78);                       // mid: cream
}

void main() {
  vec3 N = normalize(vN);
  int m = vMat;
  vec3 tint = uTint[m];
  float layer = uLayer[m], under = uUnder[m];
  bool box = m == ${Mat.Cover};
  bool vertical = abs(N.y) < 0.5;
  vec2 uv = vUv;
  float wearBias = 0.0;

  if (m == ${Mat.Wall}) tint = zoneTint(vPos + N * 0.6);
  if (m == ${Mat.Facade}) {
    // skyline: each building its own colour, with windows on a grid
    vec2 cell = floor(vPos.xz / 9.0);
    float h = hash12(cell);
    tint = mix(vec3(0.95, 0.86, 0.70), h > 0.5 ? vec3(0.92, 0.70, 0.56) : vec3(0.70, 0.83, 0.80), fract(h * 7.0));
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
  if (m == ${Mat.Floor} && N.y > 0.5) {
    // bomb sites: cobbles in the site colour with a painted border
    float dA = rect(vPos.xz, vec2(-39.5, -57.5), vec2(-13.5, -30.5));
    float dB = rect(vPos.xz, vec2(13.5, -57.5), vec2(39.5, -30.5));
    float d = min(dA, dB);
    if (d < 0.0) {
      layer = ${L.Cobble}.0;
      tint = dA < 0.0 ? vec3(0.80, 0.90, 0.86) : vec3(0.98, 0.86, 0.78);
      if (d > -0.35) { tint = dA < 0.0 ? vec3(0.10, 0.48, 0.45) : vec3(0.80, 0.30, 0.16); layer = ${L.Metal}.0; under = -1.0; }
    }
    // spawn rooms: wooden decking
    if (vPos.z > 31.5 && vPos.z < 47.5 && abs(vPos.x) < 39.5) { layer = ${L.Wood}.0; tint = vec3(0.86, 0.68, 0.50); under = -1.0; }
  }

  vec4 t = tex(uv, layer, box);
  vec3 albedo = t.rgb * tint;

  if (under >= 0.0) {
    float y = vPos.y;
    if (m == ${Mat.Floor}) {
      // ground: dirt and grass patches worn into the paving, mostly near walls
      float n = texture(uTex, vec3(vPos.xz * 0.035, ${L.Plaster}.0)).a;
      float d = smoothstep(0.42, 0.30, n);
      vec3 dirt = tex(uv, ${L.Dirt}.0, false).rgb * vec3(1.0, 0.95, 0.88);
      vec3 grass = tex(uv, ${L.Grass}.0, false).rgb;
      vec3 ground = mix(dirt, grass, smoothstep(0.26, 0.18, n));
      albedo = mix(albedo, ground, d);
    } else {
      // chipped paint: more wear low down and at random patches; a dark lip at each chip edge
      float mask = layer == ${L.Plaster}.0 || layer == ${L.Siding}.0 ? t.a : tex(uv, ${L.Plaster}.0, false).a;
      float big = texture(uTex, vec3(vPos.xz * 0.05 + vPos.y * 0.03, ${L.Siding}.0)).a;
      float wear = 0.16 + 0.30 * (1.0 - smoothstep(0.3, 2.6, y)) + 0.22 * smoothstep(0.55, 0.8, big) + wearBias;
      vec3 bare = tex(uv, under, false).rgb;
      float paint = smoothstep(wear - 0.015, wear + 0.015, mask);
      float lip = smoothstep(wear + 0.07, wear + 0.015, mask) * paint;
      albedo = mix(bare, albedo * (1.0 - 0.28 * lip), paint);
    }
  }

  // painted gradient: walls a little darker toward the ground, as a painter would
  if (vertical) albedo *= mix(0.84, 1.03, smoothstep(0.0, 3.2, vPos.y));

  float ao = mix(1.0, vLight.x, uBaked);
  float sunVis = mix(1.0, vLight.y, uBaked);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 skyL = mix(uGround, uSky, N.y * 0.5 + 0.5) * (ao * (0.45 + 0.55 * ao));
  vec3 light = uSun * (ndl * sunVis) + skyL + uBounce * (1.0 - abs(N.y)) * ao;
  vec3 col = albedo * light + tint * uGlow[m];

  float dist = length(vPos - cameraPosition);
  col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist) * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface WorldMesh {
  mesh: Mesh;
  /** resolves with the bake time in ms when the baked light is in */
  baked: Promise<number>;
  /** resolves when the painted textures are in (false if they failed to load) */
  textures: Promise<boolean>;
  triangles: number;
}

/**
 * The whole static map, its dressing and the skyline as one mesh: one draw call.
 * Geometry is built at once with flat light; a worker bakes ambient occlusion and
 * sun shadows per vertex, and the light fades in when it arrives.
 */
export function buildWorldMesh(maxAnisotropy: number): WorldMesh {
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
    tint.push(new Color(m.tint)); layer.push(m.layer); under.push(m.under); glow.push(m.glow ?? 0);
  }
  // until the painted textures arrive: one plain white layer
  const blank = new DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1);
  blank.needsUpdate = true;
  const mat = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTex: { value: blank },
      uTint: { value: tint },
      uLayer: { value: layer },
      uUnder: { value: under },
      uGlow: { value: glow },
      uSunDir: { value: new Vector3().copy(LOOK.sunDir) },
      uSun: { value: LOOK.sun },
      uSky: { value: LOOK.sky },
      uGround: { value: LOOK.ground },
      uBounce: { value: LOOK.bounce },
      uFog: { value: LOOK.fog },
      uFogNear: { value: LOOK.fogNear },
      uFogFar: { value: LOOK.fogFar },
      uBaked: { value: 0 },
    },
  });
  const textures = loadWorldTextures(maxAnisotropy).then((t) => { mat.uniforms.uTex.value = t; blank.dispose(); return true; })
    .catch((e) => { console.error('world textures', e); return false; });
  const mesh = new Mesh(g, mat);
  mesh.matrixAutoUpdate = false;
  mesh.name = 'world';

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
    const onMain = () => setTimeout(() => { const b = bakeMap(); apply(b.light); resolve(b.ms); }, 0);
    try {
      const worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ light: Float32Array; ms: number }>) => {
        worker.terminate();
        if (apply(e.data.light)) resolve(e.data.ms); else onMain();
      };
      worker.onerror = () => { worker.terminate(); onMain(); };
      worker.postMessage(0);
    } catch {
      onMain();
    }
  });
  return { mesh, baked, textures, triangles: w.triangleCount };
}
