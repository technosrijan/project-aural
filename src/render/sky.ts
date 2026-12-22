import { BackSide, ClampToEdgeWrapping, LinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, Vector3 } from 'three';
import { MAP } from '../sim/map';
import { LOOK } from './look';

const FILES: Record<string, () => string> = {
  piazza: () => new URL('../world/sky/sky-piazza.webp', import.meta.url).href,
  bazaar: () => new URL('../world/sky/sky-bazaar.webp', import.meta.url).href,
  relay: () => new URL('../world/sky/sky-relay.webp', import.meta.url).href,
  kora: () => new URL('../world/sky/sky-kora.webp', import.meta.url).href,
  cayo: () => new URL('../world/sky/sky-cayo.webp', import.meta.url).href,
  hanabi: () => new URL('../world/sky/sky-hanabi.webp', import.meta.url).href,
};

/**
 * Which row of the sky picture a direction falls on, 0 at the bottom: from 18 degrees under the
 * horizon to straight up, most of the rows near the horizon. Matches scripts/sky/bakeSky.py.
 */
export const SKY_V = /* glsl */ `
float skyV(float y) {
  float e = asin(clamp(y, -1.0, 1.0)) * 57.29578;
  return e < 0.0 ? max(0.0, (e + 18.0) / 18.0) * 0.14 : 0.14 + 0.86 * pow(e / 90.0, 0.62);
}`;

/**
 * The sky, its clouds and the far country, painted ahead of time into one wide picture per map
 * (scripts/sky/bakeSky.py), so the phone reads one texel where it used to work out noise. Kept
 * centred on the camera and pinned to the far plane, and drawn after the opaque world, so the GPU
 * only shades the sky pixels you can actually see. A plain gradient stands in until it has loaded.
 */
export class Sky {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  /** resolves when the picture is in (false if it could not be had) */
  readonly ready: Promise<boolean>;
  readonly texture = new Texture();

  constructor() {
    this.mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uSkyTex: { value: this.texture },
        uOn: { value: 0 },
        uZenith: { value: LOOK.zenith },
        uHorizon: { value: LOOK.horizon },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSkyTex;
        uniform float uOn;
        uniform vec3 uZenith, uHorizon;
        varying vec3 vDir;
        ${SKY_V}
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = uOn > 0.5 ? textureLod(uSkyTex, vec2(atan(d.x, d.z) * 0.15915494, skyV(d.y)), 0.0).rgb * 1.25
            : mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new SphereGeometry(100, 24, 12), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.name = 'sky';
    const t = this.texture;
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    this.ready = typeof Image === 'undefined' ? Promise.resolve(false) : (async () => {
      const im = new Image();
      im.decoding = 'async';
      im.src = FILES[MAP.id]();
      await im.decode();
      t.image = im; t.needsUpdate = true;
      this.mat.uniforms.uOn.value = 1;
      return true;
    })().catch((e) => { console.warn('sky', e); return false; });
  }

  update(eye: Vector3): void { this.mesh.position.copy(eye); }
}
