import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { MapLight } from '../sim/mapTypes';

/**
 * The sea round an island map: one big plane, one draw. Turquoise over the shallows by
 * the island, deep blue further out, a moving ripple, the sky in it at a low angle and a
 * glitter where the sun lies on it. Fogged to the map's haze so its far edge never shows.
 */
const SEA_Y = -5;

export function buildSeaMesh(light: MapLight): Mesh {
  const geo = new PlaneGeometry(1400, 1400, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const sun = new Vector3(...light.sunDir).normalize();
  const mat = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSun: { value: sun },
      uShallow: { value: new Color(0x34d6cf) },
      uDeep: { value: new Color(0x1268b4) },
      uSky: { value: new Color(light.horizon) },
      uSunCol: { value: new Color(light.sun[0]) },
      uFog: { value: new Color(light.fog) },
      uFogNear: { value: light.fogNear },
      uFogFar: { value: light.fogFar },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vPos = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFogNear, uFogFar;
      uniform vec3 uSun, uShallow, uDeep, uSky, uSunCol, uFog;
      varying vec3 vPos;
      float wave(vec2 p, vec2 d, float f, float s) { return sin(dot(p, d) * f + uTime * s); }
      void main() {
        vec2 p = vPos.xz;
        // ripples: a few crossing waves make a normal
        float hx = 0.5 * wave(p, vec2(0.8, 0.6), 0.35, 1.1) + 0.3 * wave(p, vec2(-0.3, 0.95), 0.9, 1.7) + 0.2 * wave(p, vec2(0.95, -0.3), 1.7, 2.3);
        float hz = 0.5 * wave(p, vec2(0.6, -0.8), 0.33, 0.9) + 0.3 * wave(p, vec2(0.9, 0.4), 1.1, 1.5) + 0.2 * wave(p, vec2(-0.7, -0.7), 2.1, 2.7);
        vec3 n = normalize(vec3(hx * 0.09, 1.0, hz * 0.09));
        vec3 v = normalize(cameraPosition - vPos);
        // shallows by the island, deep water out to sea
        float d = length((p - vec2(0.0, -12.0)) * vec2(1.0, 0.8));
        vec3 water = mix(uShallow, uDeep, smoothstep(55.0, 150.0, d));
        // a band of surf where the water meets the cliffs
        float surf = (1.0 - smoothstep(48.0, 60.0, d)) * (0.5 + 0.5 * wave(p, vec2(0.7, 0.7), 2.4, 1.3));
        water = mix(water, vec3(0.92, 0.97, 0.98), surf * 0.35);
        // the sky in it at a low angle
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(water, uSky, clamp(fres * 0.8, 0.0, 0.7));
        // sun glitter
        vec3 h = normalize(uSun + v);
        float spec = pow(max(dot(n, h), 0.0), 220.0) * 2.2;
        col += uSunCol * spec;
        float dist = length(cameraPosition - vPos);
        col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new Mesh(geo, mat);
  m.position.y = SEA_Y;
  m.name = 'sea';
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  m.frustumCulled = false;
  m.onBeforeRender = () => { mat.uniforms.uTime.value = performance.now() / 1000; };
  return m;
}
