import { vh, vw } from '../platform/viewport';
import {
  Color, DirectionalLight, Fog, HemisphereLight, NeutralToneMapping, LinearFilter, Mesh, MeshBasicMaterial,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer,
  Vector2, WebGLRenderTarget,
} from 'three';
import type { Tuning } from '../config/tuning';
import type { Graphics } from '../game/graphics';
import { LOOK } from './look';
import { mark } from '../debug/glitchLog';
export { ResolutionController } from './resolution';
import type { Camera, Object3D } from 'three';

/** small steps along slanted edges, smoothed (after FXAA): a few readings along the edge, only where there is one at least this strong */
const SMOOTH = (edge: string, also: string): string => `
  const vec3 K = vec3(0.299, 0.587, 0.114);
  vec2 h = uTexel * 0.5;
  float nw = sqrt(dot(texture2D(map, vMapUv + vec2(-h.x, h.y)).rgb, K)), ne = sqrt(dot(texture2D(map, vMapUv + h).rgb, K));
  float sw = sqrt(dot(texture2D(map, vMapUv - h).rgb, K)), se = sqrt(dot(texture2D(map, vMapUv + vec2(h.x, -h.y)).rgb, K));
  float m = sqrt(dot(sampledDiffuseColor.rgb, K)), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo > ${edge}) {
    ${also}
    vec2 d = vec2((sw + se) - (nw + ne), (sw + nw) - (se + ne)) * vec2(1.0, -1.0);
    d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.015, 0.0078)), -3.0, 3.0) * uTexel;
    vec3 a = 0.5 * (texture2D(map, vMapUv - d * 0.1667).rgb + texture2D(map, vMapUv + d * 0.1667).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(map, vMapUv - d * 0.5).rgb + texture2D(map, vMapUv + d * 0.5).rgb);
    float l = sqrt(dot(b, K));
    sampledDiffuseColor.rgb = l < lo || l > hi ? a : b;
  }`;

/**
 * Slanted edges put right without any samples, the way FXAA 3.11 does at its best quality (Timothy Lottes): where the light
 * jumps, the edge is followed both ways to where its step ends, and the pixel is read a little to the side, by as much as the
 * edge covers it there. Only pixels on an edge pay for the walk, and only they change: all else stays as sharp as it was.
 * Sets `slant` on those.
 */
const EDGES = `
  #define LUM(c) sqrt(dot((c).rgb, vec3(0.299, 0.587, 0.114)))
  #define AT(p) LUM(textureLod(map, p, 0.0))
  float lM = LUM(sampledDiffuseColor);
  float lN = AT(vMapUv + vec2(0.0, uTexel.y)), lS = AT(vMapUv - vec2(0.0, uTexel.y)), lE = AT(vMapUv + vec2(uTexel.x, 0.0)), lW = AT(vMapUv - vec2(uTexel.x, 0.0));
  float top = max(lM, max(max(lN, lS), max(lE, lW))), low = min(lM, min(min(lN, lS), min(lE, lW))), range = top - low;
  if (range > max(uEk.z, top * uEk.y)) {
    float lNW = AT(vMapUv + vec2(-uTexel.x, uTexel.y)), lNE = AT(vMapUv + uTexel), lSW = AT(vMapUv - uTexel), lSE = AT(vMapUv + vec2(uTexel.x, -uTexel.y));
    float level = abs(lNW + lSW - 2.0 * lW) + 2.0 * abs(lN + lS - 2.0 * lM) + abs(lNE + lSE - 2.0 * lE);
    float upright = abs(lNW + lNE - 2.0 * lN) + 2.0 * abs(lW + lE - 2.0 * lM) + abs(lSW + lSE - 2.0 * lS);
    bool flat_ = level >= upright;
    // the side of the pixel the edge is on
    float l1 = flat_ ? lS : lW, l2 = flat_ ? lN : lE, g1 = abs(l1 - lM), g2 = abs(l2 - lM), grad = 0.25 * max(g1, g2);
    float side = flat_ ? uTexel.y : uTexel.x, mid;
    if (g1 >= g2) { side = -side; mid = 0.5 * (l1 + lM); } else mid = 0.5 * (l2 + lM);
    vec2 go = flat_ ? vec2(uTexel.x, 0.0) : vec2(0.0, uTexel.y), on = vMapUv + (flat_ ? vec2(0.0, side * 0.5) : vec2(side * 0.5, 0.0));
    vec2 pA = on - go, pB = on + go;
    float eA = AT(pA) - mid, eB = AT(pB) - mid;
    bool dA = abs(eA) >= grad, dB = abs(eB) >= grad;
    for (int i = 0; i < 9 && !(dA && dB); i++) {
      float step_ = i < 4 ? 1.0 : i < 6 ? 1.5 : i < 8 ? 3.0 : 8.0;
      if (!dA) { pA -= go * step_; eA = AT(pA) - mid; dA = abs(eA) >= grad; }
      if (!dB) { pB += go * step_; eB = AT(pB) - mid; dB = abs(eB) >= grad; }
    }
    float toA = flat_ ? vMapUv.x - pA.x : vMapUv.y - pA.y, toB = flat_ ? pB.x - vMapUv.x : pB.y - vMapUv.y;
    bool nearA = toA < toB;
    // only on the side of the edge that its nearer end says is stepped
    float by = ((nearA ? eA : eB) < 0.0) != (lM < mid) ? 0.5 - min(toA, toB) / (toA + toB) : 0.0;
    // a single bright or dark pixel, or a line one pixel wide, lies on no edge that can be followed: a little of its surroundings
    float around = abs((2.0 * (lN + lS + lE + lW) + lNW + lNE + lSW + lSE) / 12.0 - lM) / range;
    around = smoothstep(0.0, 1.0, clamp(around, 0.0, 1.0));
    by = max(by, around * around * uEk.x);
    // a pixel brighter or darker than all eight around it is a speck of something thinner than a pixel: it would come and go as the view turns
    float over = max(lM - max(max(max(lN, lS), max(lE, lW)), max(max(lNW, lNE), max(lSW, lSE))), min(min(min(lN, lS), min(lE, lW)), min(min(lNW, lNE), min(lSW, lSE))) - lM) / range;
    float speck = clamp(over * 2.0, 0.0, 1.0) * uEk.w;
    if (by > 0.0) {
      sampledDiffuseColor = textureLod(map, vMapUv + (flat_ ? vec2(0.0, side * by) : vec2(side * by, 0.0)), 0.0);
      slant = by > 0.06;
    }
    if (speck > 0.0) {
      sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, 0.25 * (textureLod(map, vMapUv + uTexel * 0.75, 0.0).rgb + textureLod(map, vMapUv - uTexel * 0.75, 0.0).rgb + textureLod(map, vMapUv + vec2(uTexel.x, -uTexel.y) * 0.75, 0.0).rgb + textureLod(map, vMapUv - vec2(uTexel.x, -uTexel.y) * 0.75, 0.0).rgb), speck);
      slant = true;
    }
  }`;

/**
 * Owns the WebGL2 renderer, the scene and dynamic resolution.
 *
 * The scene draws into a multisampled picture, CSS size x min(devicePixelRatio, maxDpr), of which the
 * render scale says how much is used, and that picture is copied to the canvas, sharpened, with the hit
 * flash, low health and vignette laid on in the same step. The canvas itself never changes size, so a
 * change of resolution costs nothing. Drawing straight to an antialiased canvas is about 2 ms lighter,
 * but on the iPhone it plays less smoothly: compared by hand on 23 Dec 2026, this way won.
 */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** current render scale (fraction of the backing resolution per axis) */
  scale = 1;
  /** backing store size */
  width = 1;
  height = 1;
  dpr = 1;
  drawCalls = 0;
  triangles = 0;
  readonly rendererName: string;
  readonly gpuName: string;

  private rt: WebGLRenderTarget | null = null;
  private readonly blitScene = new Scene();
  private readonly blitCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** the copy onto the screen: one for a match, and the lobby's own, so a match carries nothing of the lobby's work */
  private readonly blitMat = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
  private readonly lobbyMat = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
  /** and one for an inset(), whose colours are finished before it is copied */
  private readonly insetMat = new MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false });
  private readonly insetClear = new Color();
  private readonly blitQuad = new Mesh(new PlaneGeometry(2, 2), this.blitMat);
  private tuning: Tuning;
  /** the graphics in use: the player's own (tuning.render), or what the phone was found to hold (game/autoTune.ts) */
  look: Graphics;
  /** the lobby's extra sharpness, left out on a phone that needs light graphics */
  fineDpr = 3;
  private readonly sharpU = { value: 0 };
  private readonly smoothU = { value: 0 };
  private readonly plainU = { value: 0 };
  private readonly texelU = { value: new Vector2(1, 1) };
  private readonly hurtU = { value: 0 };
  private readonly lowU = { value: 0 };
  /** 0..1: the picture darkens a little toward its corners (done here, not as a layer over the canvas) */
  vignette = 0;
  private readonly vigU = { value: 0 };
  private readonly resU = { value: new Vector2(1, 1) };
  /** 0..1: the red flash of a hit, and how low your health is (the picture drains toward grey) */
  hurt = 0;
  lowHealth = 0;
  private holdResolve = false;
  private reallyBind: (t: GLenum, f: WebGLFramebuffer | null) => void = () => {};
  /** draws the world and the gun with that switch in between, as it was (a test compares the two pictures) */
  apart = false;
  ek = { value: [0.35, 0.125, 0.045, 0.5] };
  /** samples a pixel with anti-aliasing on (only the test in game/waysTest.ts tries another number) */
  msaaSamples = 4;
  /** multisample resolves done so far (a test counts them per frame) */
  resolves = 0;

  /** the lobby: drawn at the screen's own full sharpness, which a match can't afford */
  private fine = false;
  /** true when that changed something */
  setFine(on: boolean): boolean {
    if (on === this.fine) return false;
    this.fine = on; this.blitQuad.material = on ? this.lobbyMat : this.blitMat; this.resize();
    return true;
  }

  /** frames that are stepped through and not looked at (tests) */
  idle = false;

  /**
   * The canvas has been emptied (a new size, a warm-up draw) and holds no picture until the next render(). The frame loop
   * must not leave such a refresh out: a phone would show whatever its GPU had lying there.
   */
  stale = true;

  /** the performance check: a fixed render scale (0: the usual one) */
  forceScale = 0;

  constructor(canvas: HTMLCanvasElement, tuning: Tuning) {
    this.canvas = canvas;
    this.tuning = tuning;
    this.look = tuning.render;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false, // the picture is antialiased, not the canvas
      powerPreference: 'high-performance',
      stencil: false,
      alpha: false,
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.renderer.setPixelRatio(1); // we size the backing store ourselves

    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    // three resolves the multisampled picture after every render() into it, and then
    // throws the samples away. The world and the gun are two render() calls into the
    // same target, so the world's resolve is wasted work (and its discard can lose the
    // picture the gun is drawn over). While holdResolve is set those two calls do nothing;
    // the gun's pass then resolves the whole frame once. Nor does three's switch to the resolved
    // picture and back: Apple's chips draw in small tiles, and with that switch they stored all four
    // samples of every pixel, depth too, and loaded them again for the gun. On a Mac's chip that
    // was half of what anti-aliasing costs (tests/e2e/smoke.spec.ts, "one go", keeps it out).
    const blit = gl.blitFramebuffer.bind(gl), inval = gl.invalidateFramebuffer?.bind(gl);
    (gl as any).blitFramebuffer = (...a: Parameters<typeof gl.blitFramebuffer>) => { if (!this.holdResolve) { this.resolves++; blit(...a); } };
    if (inval) (gl as any).invalidateFramebuffer = (t: GLenum, att: GLenum[]) => { if (!this.holdResolve) inval(t, att); };
    this.reallyBind = gl.bindFramebuffer.bind(gl);
    (gl as any).bindFramebuffer = (t: GLenum, f: WebGLFramebuffer | null) => { if (!this.holdResolve || this.apart || t === gl.FRAMEBUFFER) this.reallyBind(t, f); };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown GPU';
    this.rendererName = 'WebGL2';

    this.camera = new PerspectiveCamera(70, 1, 0.05, 400);
    this.camera.rotation.order = 'YXZ';

    // The world and sky use their own shaders (see look.ts); these lights carry the
    // same sun and sky to the Lambert materials (characters, effects). Lambert
    // divides by pi, so intensities are the world shader's radiance times pi.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scene.fog = new Fog(LOOK.fog, LOOK.fogNear, LOOK.fogFar * 1.2);
    const R = LOOK.raw;
    const hemi = new HemisphereLight(R.sky[0], new Color(R.ground[0]).multiplyScalar(R.ground[1] / R.sky[1]).getHex(), R.sky[1] * Math.PI);
    this.scene.add(hemi);
    const sun = new DirectionalLight(R.sun[0], R.sun[1] * Math.PI);
    sun.position.copy(LOOK.sunDir);
    this.scene.add(sun);

    // the final copy sharpens: each pixel pushed away from its four neighbours, held inside their range so no edge rings
    for (const lobby of [false, true]) (lobby ? this.lobbyMat : this.blitMat).onBeforeCompile = (sh) => {
      sh.uniforms.uSharp = this.sharpU; sh.uniforms.uEk = this.ek;
      sh.uniforms.uSmooth = this.smoothU;
      sh.uniforms.uTexel = this.texelU;
      sh.uniforms.uHurt = this.hurtU;
      sh.uniforms.uLow = this.lowU;
      sh.uniforms.uRes = this.resU;
      sh.uniforms.uVig = this.vigU;
      sh.fragmentShader = 'uniform vec4 uEk;\nuniform float uSharp;\nuniform float uSmooth;\nuniform vec2 uTexel;\nuniform float uHurt;\nuniform float uLow;\nuniform vec2 uRes;\nuniform float uVig;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        ${lobby ? `
        // the lobby, drawn at the screen's own sharpness: nothing to win back, so the last small steps along slanted
        // edges are smoothed instead
        ${SMOOTH('max(0.06, hi * 0.12)', '')}` : `
        // a phone that plays without anti-aliasing gets the same on strong edges, and sharpening everywhere else
        bool slant = false;
        if (uSmooth > 1.5) {
          ${EDGES}
        } else if (uSmooth > 0.5) {
          ${SMOOTH('max(0.1, hi * 0.24)', 'slant = true;')}
        }
        if (!slant) {
          vec3 sn = texture2D(map, vMapUv + vec2(0.0, uTexel.y)).rgb, ss = texture2D(map, vMapUv - vec2(0.0, uTexel.y)).rgb;
          vec3 se = texture2D(map, vMapUv + vec2(uTexel.x, 0.0)).rgb, sw = texture2D(map, vMapUv - vec2(uTexel.x, 0.0)).rgb;
          vec3 lo = min(sampledDiffuseColor.rgb, min(min(sn, ss), min(se, sw))), hi = max(sampledDiffuseColor.rgb, max(max(sn, ss), max(se, sw)));
          sampledDiffuseColor.rgb = clamp(sampledDiffuseColor.rgb + uSharp * (sampledDiffuseColor.rgb - (sn + ss + se + sw) * 0.25), lo, hi);
        }
        `}
        // taking damage: a red bloom in from the edges; low health: the colour drains and the edges darken
        vec3 c0 = sampledDiffuseColor.rgb;
        if (uLow + uHurt > 0.004) {
          vec2 sq = (gl_FragCoord.xy / uRes - 0.5) * vec2(1.0, 0.75);
          float edge = smoothstep(0.22, 0.62, length(sq));
          float lum = dot(c0, vec3(0.299, 0.587, 0.114));
          c0 = mix(c0, vec3(lum) * vec3(1.05, 0.92, 0.9), uLow * 0.55);
          c0 *= 1.0 - uLow * 0.45 * edge;
          c0 = mix(c0, c0 * vec3(1.0, 0.35, 0.3) + vec3(0.22, 0.0, 0.0), clamp(uHurt * (0.25 + 0.75 * edge), 0.0, 1.0));
        }
        // the corners, a little darker; most of the screen has none of it
        vec2 vq = gl_FragCoord.xy / uRes * 2.0 - 1.0;
        float far = dot(vq, vq);
        if (far > 0.6728) c0 *= pow(1.0 - uVig * 0.32 * clamp((sqrt(far) * 0.7071 - 0.58) / 0.42, 0.0, 1.0), 2.2);
        sampledDiffuseColor.rgb = c0;
        diffuseColor *= sampledDiffuseColor;`);
    };
    // both come from the same lines above, so three.js needs telling that they are two shaders
    this.lobbyMat.customProgramCacheKey = () => 'copy-lobby';
    this.blitMat.customProgramCacheKey = () => 'copy-match';
    // the inset, as it is; without anti-aliasing its edges are smoothed here, like the lobby's
    this.insetMat.onBeforeCompile = (sh) => {
      sh.uniforms.uPlain = this.plainU; sh.uniforms.uTexel = this.texelU;
      sh.fragmentShader = 'uniform float uPlain;\nuniform vec2 uTexel;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        if (uPlain > 0.5) {
          ${SMOOTH('max(0.06, hi * 0.12)', '')}
        }
        diffuseColor *= sampledDiffuseColor;`);
    };
    this.insetMat.customProgramCacheKey = () => 'copy-inset';
    this.blitQuad.frustumCulled = false;
    this.blitScene.add(this.blitQuad);

    this.resize();
  }

  /** What a match is drawn at, with nothing taken off by dynamic resolution. `smooth` is read off the picture in use, not off the settings. */
  get matchPicture(): { width: number; height: number; smooth: boolean } {
    const k = Math.min(window.devicePixelRatio || 1, this.look.maxDpr);
    return { width: Math.round(Math.max(1, vw()) * k), height: Math.round(Math.max(1, vh()) * k), smooth: (this.rt?.samples ?? 0) > 0 || !!this.look.edges };
  }

  /** Call on resize / orientation change, or when `look` changes. Reallocates the render target if it has to. */
  resize(): void {
    const cssW = Math.max(1, vw()), cssH = Math.max(1, vh()), samples = this.look.msaa ? this.msaaSamples : 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.fine ? this.fineDpr : this.look.maxDpr);
    this.width = Math.max(1, Math.round(cssW * this.dpr));
    this.height = Math.max(1, Math.round(cssH * this.dpr));
    const css = `${cssW}x${cssH}`;
    if (this.rt && this.rt.width === this.width && this.rt.height === this.height && this.rt.samples === samples && css === this.css) { this.updateProjection(false); return; }
    this.css = css; this.cssHeight = cssH; this.stale = true;
    mark(`picture ${this.width}x${this.height}${samples ? ', anti-aliased' : ''}${this.fine ? ', lobby' : ''}`);
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.rt?.dispose();
    this.rt = null;
    this.rt = new WebGLRenderTarget(this.width, this.height, {
      samples,
      colorSpace: SRGBColorSpace,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
      // only the colour is read back: depth samples are never resolved or written out to memory
      resolveDepthBuffer: false,
      resolveStencilBuffer: false,
      storeMultisampledDepthBuffer: false,
    });
    for (const m of [this.blitMat, this.lobbyMat, this.insetMat]) { m.map = this.rt.texture; m.needsUpdate = true; }
    this.texelU.value.set(1 / this.width, 1 / this.height);
    this.resU.value.set(this.width, this.height);
    this.rt.texture.matrixAutoUpdate = true;
    this.updateProjection(false);
  }

  private css = '';
  /** the game's height in css pixels, as of the last resize: asking the page for it makes it lay itself out there and then */
  cssHeight = 1;

  /** Horizontal FOV is the tuning value; vertical follows the aspect ratio. */
  /** ads: 0 hip to 1 fully aimed (or a boolean) */
  updateProjection(ads: boolean | number, fovAdd = 0, gunZoom = 1.25): void {
    const aspect = this.width / this.height;
    // the tuning's ADS zoom scales every gun's own zoom (1.25 = as designed)
    const w = typeof ads === 'number' ? ads : ads ? 1 : 0;
    const full = gunZoom * this.tuning.camera.adsZoom / 1.25;
    const zoom = 1 + (full - 1) * w;
    const h = ((this.tuning.camera.hfov + fovAdd) * Math.PI) / 180;
    const tanH = Math.tan(h / 2) / zoom;
    const vfov = (2 * Math.atan(tanH / aspect) * 180) / Math.PI;
    if (this.camera.fov !== vfov || this.camera.aspect !== aspect) {
      this.camera.fov = vfov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Compiles a scene's shaders for where it is drawn: into the picture (its colours stay linear there), and for the gun onto the canvas too. */
  compile(scene: Scene, camera: Camera, canvasToo = false): void {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.compile(scene, camera);
    r.setRenderTarget(null);
    if (canvasToo) r.compile(scene, camera);
  }

  /** Builds a mesh's shaders in the background; resolves when drawing with them costs no wait. */
  ready(mesh: Object3D): Promise<unknown> {
    const s = new Scene(), r = this.renderer;
    s.add(mesh);
    r.setRenderTarget(this.rt);
    const p = r.compileAsync(s, this.camera);
    r.setRenderTarget(null);
    return p;
  }

  /**
   * One draw of everything, hidden things and things out of view included, into the
   * real (multisampled) target and not shown. Compiling a shader is not enough on an
   * iPhone: the GPU also builds a pipeline and uploads textures the first time something
   * is actually drawn, which is what made a few frames mid-match take 25-30 ms. Run once
   * when a match starts, behind the start transition.
   */
  warmDraw(overlay: { scene: Object3D; camera: Camera } | null): void {
    const r = this.renderer;
    const undo: (() => void)[] = [];
    const touch = (root: Object3D) => root.traverse((o: any) => {
      if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); }
      if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
      if (o.isInstancedMesh && o.count === 0) { o.count = 1; undo.push(() => { o.count = 0; }); }
      const mat = o.material;
      if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) {
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture) r.initTexture(t); }
        const u = m.uniforms;
        if (u) for (const k in u) { const t = u[k]?.value; if (t && t.isTexture && !t.isRenderTargetTexture) r.initTexture(t); }
      }
    });
    touch(this.scene);
    if (overlay) touch(overlay.scene);
    const rt = this.rt!;
    rt.viewport.set(0, 0, this.width, this.height); rt.scissor.set(0, 0, this.width, this.height);
    r.setRenderTarget(rt);
    try {
      r.render(this.scene, this.camera);
      r.autoClear = false;
      if (overlay) { r.clearDepth(); r.render(overlay.scene, overlay.camera); }
      // and in a corner of the canvas: the copy, and the gun, which is drawn over the copy once the resolution drops
      r.setRenderTarget(null);
      r.setScissor(0, 0, 2, 2); r.setScissorTest(true);
      this.blitQuad.material = this.blitMat; // a match's, whatever is up now
      r.render(this.blitScene, this.blitCamera);
      if (overlay) { r.clearDepth(); r.render(overlay.scene, overlay.camera); }
    } catch (e) { console.warn('warm draw', e); }
    this.blitQuad.material = this.fine ? this.lobbyMat : this.blitMat;
    this.stale = true;
    r.setScissorTest(false);
    r.autoClear = true;
    r.setRenderTarget(null);
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
  }

  private lastOverlay: { scene: Object3D; camera: Camera } | null = null;
  /** The performance check: what the last picture costs (ms) when the chip draws it n times over and nothing waits for the screen. */
  timePicture(n: number): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), o = this.lastOverlay;
    // (reading a pixel back waits until everything asked for so far is drawn)
    const wait = () => { this.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    wait();
    const t = performance.now();
    for (let i = 0; i < n; i++) this.render(o);
    wait();
    return (performance.now() - t) / n;
  }

  /** Draws the world, then `overlay` (the gun) at full resolution over it with depth cleared. */
  render(overlay: { scene: Object3D; camera: Camera } | null = null): void {
    if (this.idle) { this.scene.updateMatrixWorld(); return; }
    this.lastOverlay = overlay;
    const r = this.renderer;
    r.info.reset();
    const s = this.forceScale || this.scale;
    this.hurtU.value = this.hurt;
    this.lowU.value = this.lowHealth;
    this.vigU.value = this.vignette;
    const sharpen = this.look.sharpen ?? 0;
    this.smoothU.value = this.look.edges ? 2 : this.look.smooth ? 1 : 0;
    this.sharpU.value = sharpen * 1.6;
    const rt = this.rt!;
    const w = Math.max(1, Math.floor(this.width * s)), h = Math.max(1, Math.floor(this.height * s));
    rt.viewport.set(0, 0, w, h);
    rt.scissor.set(0, 0, w, h);
    rt.scissorTest = true;
    r.setRenderTarget(rt);
    // at full resolution the gun goes into the same picture (one antialiased pass, sharpened with the rest);
    // when the resolution drops it is drawn after the copy, still at full resolution
    const gunInside = overlay && s >= 0.999;
    this.holdResolve = !!gunInside;
    r.render(this.scene, this.camera);
    this.holdResolve = false;
    if (gunInside) {
      r.autoClear = false;
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
      r.autoClear = true;
    }
    rt.texture.repeat.set(w / this.width, h / this.height);
    this.stale = false;
    r.setRenderTarget(null);
    r.render(this.blitScene, this.blitCamera);
    if (overlay && !gunInside) {
      r.autoClear = false;
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
      r.autoClear = true;
    }
    this.drawCalls = r.info.render.calls;
    this.triangles = r.info.render.triangles;
  }

  /**
   * After render(): draws `what` into a rectangle of the screen (backing-store px, from the top left) on a plain
   * `back`, over what is there. It goes through the same picture as the frame, which the screen has its copy of by
   * now, so it is antialiased like the rest and needs no memory of its own. Its materials finish their colours
   * themselves (see finished() in render/finished.ts), as they would on the canvas.
   */
  inset(what: { scene: Object3D; camera: Camera }, r: { x: number; y: number; w: number; h: number }, back: number): void {
    const g = this.renderer, rt = this.rt!, q = this.blitQuad, copy = q.material;
    const x = Math.round(r.x), w = Math.round(r.w), h = Math.round(r.h), y = this.height - Math.round(r.y) - h;
    // the whole picture is emptied, not only the rectangle: a phone's GPU then has nothing to load back first
    rt.viewport.set(0, 0, this.width, this.height); rt.scissor.set(0, 0, this.width, this.height);
    g.setRenderTarget(rt);
    g.getClearColor(this.insetClear);
    const a = g.getClearAlpha();
    g.setClearColor(back, 1); g.clear(true, true, false);
    rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h);
    g.setRenderTarget(rt);
    g.autoClear = false;
    g.render(what.scene, what.camera);
    g.setRenderTarget(null);
    g.setClearColor(this.insetClear, a);
    rt.texture.repeat.set(1, 1);
    this.plainU.value = rt.samples ? 0 : 1;
    q.material = this.insetMat;
    g.setScissor(x, y, w, h); g.setScissorTest(true);
    g.render(this.blitScene, this.blitCamera);
    g.setScissorTest(false);
    q.material = copy;
    g.autoClear = true;
  }
}
