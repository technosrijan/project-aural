import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { MAP } from '../sim/map';
import { LOOK } from './look';

const NIGHT = !!MAP.look.festival;

/**
 * Sky dome: a gradient from a hazy horizon to a deep zenith, a soft sun with a
 * glow around it, and drifting clouds from two octaves of value noise. Kept
 * centred on the camera and pinned to the far plane, and drawn after the
 * opaque world, so the GPU only shades the sky pixels you can actually see.
 */
export class Sky {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;

  constructor() {
    this.mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uSunDir: { value: new Vector3().copy(LOOK.sunDir) },
        uZenith: { value: LOOK.zenith },
        uHorizon: { value: LOOK.horizon },
        uGlow: { value: LOOK.sunGlow },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir, uZenith, uHorizon, uGlow;
        uniform float uTime;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
          float s = max(dot(d, uSunDir), 0.0);
          col += uGlow * (pow(s, 6.0) * 0.32 + pow(s, 64.0) * 0.6);
          // haze toward the sun along the horizon
          col = mix(col, uGlow * 1.05, pow(s, 3.0) * (1.0 - h) * 0.35);
          col = mix(col, vec3(1.3, 1.2, 1.05), smoothstep(0.9993, 0.9997, s));
          if (d.y > 0.02) {
            vec2 uv = d.xz / (d.y + 0.15) * 1.6 + vec2(uTime * 0.004, uTime * 0.002);
            float n = vnoise(uv) * 0.65 + vnoise(uv * 2.7 + 3.1) * 0.35;
            float c = smoothstep(0.55, 0.85, n) * smoothstep(0.02, 0.25, d.y);
            ${NIGHT ? `// night: thin dark-violet cloud lit pink underneath by the town, and stars between
            vec3 cloud = mix(uZenith * 1.6, uHorizon * 0.8, smoothstep(0.35, 0.0, d.y));
            col = mix(col, cloud, c * 0.6);
            vec2 sp = d.xz / (d.y + 0.05) * 90.0;
            vec2 cell = floor(sp);
            float st = hash(cell);
            vec2 off = vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5;
            float star = smoothstep(0.14, 0.0, length(fract(sp) - 0.5 - off * 0.6)) * step(0.93, st) * smoothstep(0.08, 0.4, d.y) * (1.0 - c);
            col += vec3(0.9, 0.92, 1.0) * star * (0.5 + 0.5 * sin(uTime * 2.0 + st * 40.0));` : `col = mix(col, mix(vec3(0.98, 0.97, 0.96), uGlow, 0.25 + 0.45 * s) * (0.9 + 0.2 * s), c * 0.75);`}
          }
          // below the horizon: blend into the fog colour
          col = mix(col, uHorizon, smoothstep(0.02, -0.08, d.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(100, 24, 12), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.name = 'sky';
  }

  update(eye: Vector3, seconds: number): void {
    this.mesh.position.copy(eye);
    this.mat.uniforms.uTime.value = seconds;
  }
}
