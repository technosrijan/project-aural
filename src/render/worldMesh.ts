import {
  BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3,
} from 'three';
import { Mat } from '../sim/map';
import { LOOK } from './look';
import { Layer, makeWorldTextures } from './textures';
import { bakeMap } from './worldDef';

/** material id -> [sRGB tint, texture layer, emissive strength, uv scale] */
const MATS: Record<number, [number, Layer, number, number?]> = {
  [Mat.Floor]: [0xcfc0a2, Layer.Pavers, 0, 0.5],
  [Mat.Wall]: [0xead6b2, Layer.Blocks, 0],
  [Mat.Cover]: [0xbf8550, Layer.Crate, 0],
  [Mat.SiteA]: [0x79a8a0, Layer.Concrete, 0],
  [Mat.SiteB]: [0xc98d70, Layer.Concrete, 0],
  [Mat.Spawn]: [0xa9b0a6, Layer.Concrete, 0],
  [Mat.Range]: [0xf0cb4a, Layer.Concrete, 0],
  [Mat.Trim]: [0xb1aca2, Layer.Metal, 0],
  [Mat.Stone]: [0xd7c6a2, Layer.Concrete, 0],
  [Mat.Accent]: [0x2e9a92, Layer.Concrete, 0],
  [Mat.Roof]: [0xb5603f, Layer.Roof, 0],
  [Mat.Lamp]: [0xffe7b0, Layer.Concrete, 2.2],
  [Mat.Metal]: [0x41454c, Layer.Metal, 0],
  [Mat.Facade]: [0xe3d4b9, Layer.Facade, 0, 0.5],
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

const frag = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec3 uTint[${N_MATS}];
uniform float uLayer[${N_MATS}];
uniform float uGlow[${N_MATS}];
uniform float uScale[${N_MATS}];
uniform vec3 uSunDir, uSun, uSky, uGround, uBounce, uFog;
uniform float uFogNear, uFogFar, uBaked;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vLight;
flat varying int vMat;

float rect(vec2 p, vec2 a, vec2 b) {
  vec2 d = max(a - p, p - b);
  return max(d.x, d.y);
}

void main() {
  vec3 N = normalize(vN);
  vec3 tint = uTint[vMat];
  float layer = uLayer[vMat];
  if (vMat == 0 && N.y > 0.5) {
    // A and B sites: tiled floor in the site colour with a painted border,
    // worked out from position so no decal geometry is needed
    float dA = rect(vPos.xz, vec2(-39.5, -57.5), vec2(-13.5, -30.5));
    float dB = rect(vPos.xz, vec2(13.5, -57.5), vec2(39.5, -30.5));
    float d = min(dA, dB);
    if (d < 0.0) {
      layer = ${Layer.Tiles}.0;
      tint = dA < 0.0 ? vec3(0.50, 0.55, 0.50) : vec3(0.68, 0.54, 0.45);
      if (d > -0.3) tint = dA < 0.0 ? vec3(0.03, 0.33, 0.31) : vec3(0.55, 0.13, 0.05);
    }
    // spawn rooms: smooth concrete
    if (vPos.z > 31.5 && vPos.z < 47.5 && abs(vPos.x) < 39.5) layer = ${Layer.Concrete}.0;
  }
  vec2 uv = vUv * uScale[vMat];
  if (layer == ${Layer.Tiles}.0) uv = vUv * 0.75;
  vec3 albedo = texture(uTex, vec3(uv, layer)).rgb * tint;

  float ao = mix(1.0, vLight.x, uBaked);
  float sunVis = mix(1.0, vLight.y, uBaked);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 skyL = mix(uGround, uSky, N.y * 0.5 + 0.5) * (ao * (0.45 + 0.55 * ao));
  vec3 light = uSun * (ndl * sunVis) + skyL + uBounce * (1.0 - abs(N.y)) * ao;
  vec3 col = albedo * light + tint * uGlow[vMat];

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

  const tint: Color[] = [], layer: number[] = [], glow: number[] = [], scale: number[] = [];
  for (let i = 0; i < N_MATS; i++) {
    const m = MATS[i] ?? [0xff00ff, Layer.Concrete, 0];
    tint.push(new Color(m[0])); layer.push(m[1]); glow.push(m[2]); scale.push(m[3] ?? 1);
  }
  const mat = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTex: { value: makeWorldTextures(maxAnisotropy) },
      uTint: { value: tint },
      uLayer: { value: layer },
      uGlow: { value: glow },
      uScale: { value: scale },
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
  return { mesh, baked, triangles: w.triangleCount };
}
