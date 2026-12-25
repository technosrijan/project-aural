import { vh, vw } from '../platform/viewport';
import {
  Color, DirectionalLight, Fog, HemisphereLight, NeutralToneMapping, LinearFilter, Mesh, MeshBasicMaterial,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer,
  Vector2, WebGLRenderTarget,
} from 'three';
import type { Tuning } from '../config/tuning';
import { LOOK } from './look';
import type { Camera, Object3D } from 'three';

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
  private readonly blitQuad = new Mesh(new PlaneGeometry(2, 2), this.blitMat);
  private tuning: Tuning;
  private msaa: boolean;
  private readonly sharpU = { value: 0 };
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
  /** multisample resolves done so far (a test counts them per frame) */
  resolves = 0;

  /** the lobby: drawn at the screen's own full sharpness, which a match can't afford */
  private fine = false;
  setFine(on: boolean): void { if (on !== this.fine) { this.fine = on; this.blitQuad.material = on ? this.lobbyMat : this.blitMat; this.resize(); } }

  /** frames that are stepped through and not looked at (tests) */
  idle = false;

  /** the performance check: a fixed render scale (0: the usual one) */
  forceScale = 0;

  constructor(canvas: HTMLCanvasElement, tuning: Tuning) {
    this.canvas = canvas;
    this.tuning = tuning;
    this.msaa = tuning.render.msaa;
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
    // the gun's pass then resolves the whole frame once.
    const blit = gl.blitFramebuffer.bind(gl), inval = gl.invalidateFramebuffer?.bind(gl);
    (gl as any).blitFramebuffer = (...a: Parameters<typeof gl.blitFramebuffer>) => { if (!this.holdResolve) { this.resolves++; blit(...a); } };
    if (inval) (gl as any).invalidateFramebuffer = (t: GLenum, att: GLenum[]) => { if (!this.holdResolve) inval(t, att); };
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
      sh.uniforms.uSharp = this.sharpU;
      sh.uniforms.uTexel = this.texelU;
      sh.uniforms.uHurt = this.hurtU;
      sh.uniforms.uLow = this.lowU;
      sh.uniforms.uRes = this.resU;
      sh.uniforms.uVig = this.vigU;
      sh.fragmentShader = 'uniform float uSharp;\nuniform vec2 uTexel;\nuniform float uHurt;\nuniform float uLow;\nuniform vec2 uRes;\nuniform float uVig;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        ${lobby ? `
        // the lobby, drawn at the screen's own sharpness: nothing to win back, so the last small steps along slanted
        // edges are smoothed instead (after FXAA): a few readings along the edge, only where there is one
        const vec3 K = vec3(0.299, 0.587, 0.114);
        vec2 h = uTexel * 0.5;
        float nw = sqrt(dot(texture2D(map, vMapUv + vec2(-h.x, h.y)).rgb, K)), ne = sqrt(dot(texture2D(map, vMapUv + h).rgb, K));
        float sw = sqrt(dot(texture2D(map, vMapUv - h).rgb, K)), se = sqrt(dot(texture2D(map, vMapUv + vec2(h.x, -h.y)).rgb, K));
        float m = sqrt(dot(sampledDiffuseColor.rgb, K)), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
        if (hi - lo > max(0.06, hi * 0.12)) {
          vec2 d = vec2((sw + se) - (nw + ne), (sw + nw) - (se + ne)) * vec2(1.0, -1.0);
          d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.015, 0.0078)), -3.0, 3.0) * uTexel;
          vec3 a = 0.5 * (texture2D(map, vMapUv - d * 0.1667).rgb + texture2D(map, vMapUv + d * 0.1667).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(map, vMapUv - d * 0.5).rgb + texture2D(map, vMapUv + d * 0.5).rgb);
          float l = sqrt(dot(b, K));
          sampledDiffuseColor.rgb = l < lo || l > hi ? a : b;
        }
        ` : `
        vec3 sn = texture2D(map, vMapUv + vec2(0.0, uTexel.y)).rgb, ss = texture2D(map, vMapUv - vec2(0.0, uTexel.y)).rgb;
        vec3 se = texture2D(map, vMapUv + vec2(uTexel.x, 0.0)).rgb, sw = texture2D(map, vMapUv - vec2(uTexel.x, 0.0)).rgb;
        vec3 lo = min(sampledDiffuseColor.rgb, min(min(sn, ss), min(se, sw))), hi = max(sampledDiffuseColor.rgb, max(max(sn, ss), max(se, sw)));
        sampledDiffuseColor.rgb = clamp(sampledDiffuseColor.rgb + uSharp * (sampledDiffuseColor.rgb - (sn + ss + se + sw) * 0.25), lo, hi);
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
    this.blitQuad.frustumCulled = false;
    this.blitScene.add(this.blitQuad);

    this.resize();
  }

  /** Call on resize / orientation change. Reallocates the render target. */
  resize(): void {
    const cssW = Math.max(1, vw()), cssH = Math.max(1, vh());
    this.dpr = Math.min(window.devicePixelRatio || 1, this.fine ? 3 : this.tuning.render.maxDpr);
    this.width = Math.max(1, Math.round(cssW * this.dpr));
    this.height = Math.max(1, Math.round(cssH * this.dpr));
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.rt?.dispose();
    this.rt = null;
    this.rt = new WebGLRenderTarget(this.width, this.height, {
      samples: this.msaa ? 4 : 0,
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
    for (const m of [this.blitMat, this.lobbyMat]) { m.map = this.rt.texture; m.needsUpdate = true; }
    this.texelU.value.set(1 / this.width, 1 / this.height);
    this.resU.value.set(this.width, this.height);
    this.rt.texture.matrixAutoUpdate = true;
    this.updateProjection(false);
  }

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
    r.setScissorTest(false);
    r.autoClear = true;
    r.setRenderTarget(null);
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
  }

  /** Draws the world, then `overlay` (the gun) at full resolution over it with depth cleared. */
  render(overlay: { scene: Object3D; camera: Camera } | null = null): void {
    if (this.idle) { this.scene.updateMatrixWorld(); return; }
    const r = this.renderer;
    r.info.reset();
    const s = this.forceScale || this.scale;
    this.hurtU.value = this.hurt;
    this.lowU.value = this.lowHealth;
    this.vigU.value = this.vignette;
    const sharpen = this.tuning.render.sharpen ?? 0;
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
}

/**
 * Dynamic resolution driven by dropped frames. iOS gives no GPU timer, so a dropped
 * frame is the only load signal. Single hitches and vsync jitter (which happen at any
 * resolution) must not lower the scale, so it steps down only under sustained
 * pressure: DROP_WINDOW_COUNT drops inside DROP_WINDOW_MS. It steps back up after a
 * clean stretch; if a step up is followed by drops within a second, the wait doubles.
 */
export class ResolutionController {
  static readonly DROP_WINDOW_MS = 2000;
  static readonly DROP_WINDOW_COUNT = 5;
  scale = 1;
  private cleanMs = 0;
  private waitMs = 2000;
  private justRaised = false;
  private sinceRaiseMs = 0;
  private sinceStepMs = 1e9;
  // times (ms since start) of the most recent drops, a tiny ring
  private readonly dropAt = new Float64Array(8);
  private dropHead = 0;
  private clock = 0;

  reset(scale: number): void {
    this.scale = scale; this.cleanMs = 0; this.waitMs = 2000; this.justRaised = false;
    this.dropAt.fill(-1e9); this.clock = 0; this.sinceStepMs = 1e9;
  }

  constructor() { this.dropAt.fill(-1e9); }

  /** warm: the refresh rate is known; before that, frames are not judged. */
  update(frameMs: number, intervalMs: number, minScale: number, warm = true): number {
    this.clock += frameMs;
    this.sinceStepMs += frameMs;
    if (!warm) return this.scale;
    const dropped = frameMs > intervalMs * 1.5 && frameMs < 250; // ignore stalls from tab switches
    if (this.justRaised) {
      this.sinceRaiseMs += frameMs;
      if (dropped && this.sinceRaiseMs < 1000) {
        // the step up caused it: go back and wait longer next time
        this.scale = Math.max(minScale, this.scale - 0.05);
        this.waitMs = Math.min(30000, this.waitMs * 2);
        this.justRaised = false;
        this.cleanMs = 0;
        this.sinceStepMs = 0;
        return this.scale;
      } else if (this.sinceRaiseMs >= 1000) {
        this.justRaised = false;
      }
    }
    if (dropped) {
      this.dropAt[this.dropHead] = this.clock;
      this.dropHead = (this.dropHead + 1) % this.dropAt.length;
      this.cleanMs = 0;
      let recent = 0;
      for (let i = 0; i < this.dropAt.length; i++) {
        if (this.clock - this.dropAt[i] <= ResolutionController.DROP_WINDOW_MS) recent++;
      }
      if (recent >= ResolutionController.DROP_WINDOW_COUNT && this.sinceStepMs > 500) {
        this.scale = Math.max(minScale, this.scale - 0.1);
        this.sinceStepMs = 0;
      }
    } else {
      this.cleanMs += frameMs;
      if (this.cleanMs >= this.waitMs && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.05);
        this.cleanMs = 0;
        this.justRaised = true;
        this.sinceRaiseMs = 0;
        this.sinceStepMs = 0;
      }
    }
    return this.scale;
  }
}
