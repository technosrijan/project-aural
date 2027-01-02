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
import type { GpuDrawer } from '../gpu/drawer';
import { listen, putOff, type Waiting } from '../gpu/listen';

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
  get rendererName(): string { return this.gpu ? 'WebGPU' : 'WebGL2'; }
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

  /** draws in WebGL's place while it is there (Settings, Graphics; src/gpu/drawer.ts) */
  gpu: GpuDrawer | null = null;
  /** WebGPU stopped: nothing is drawn until takeBack() has WebGL ready */
  onGpuLost: (why: string) => void = () => {};
  /**
   * The phone draws through WebGPU, so WebGL isn't loaded: three.js keeps a tiny one to write shaders and to make a few small
   * pictures with while the game loads, and no frame is ever drawn with it.
   */
  lean: boolean;
  private readonly waiting: Waiting;
  /** what came in before WebGPU was there to get it ready */
  private readonly early: { scene: Object3D; camera: Camera; both?: boolean }[] = [];
  /** neither engine can draw just now: WebGPU is still coming, or has stopped */
  get dark(): boolean { return (this.lean || this.loading) && !this.gpu; }
  private loading = false;
  /** the canvas the picture is on */
  get view(): HTMLCanvasElement { return this.gpu ? this.gpu.canvas : this.canvas; }

  constructor(canvas: HTMLCanvasElement, tuning: Tuning, lean = false) {
    this.lean = lean;
    // (a phone that may draw through WebGPU: it needs three.js's shaders)
    if ('gpu' in navigator) listen();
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
    this.waiting = putOff(gl); this.waiting.on = lean;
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
    // Which corner of a triangle speaks for the whole of it (a wall's material, a leaf's tint). WebGL says the last, Apple's
    // chips the first, and to bridge that the browser writes such a list of triangles out again when a new part of it is
    // drawn. Here all three corners say the same (tests/unit/corners.test.ts), so the first will do, and no pixel differs. On a
    // Mac's chip it saves little in a steady picture (0 to 0.3 ms); a scene that draws many parts of one list took 15 times as long.
    const corner = gl.getExtension('WEBGL_provoking_vertex');
    corner?.provokingVertexWEBGL(corner.FIRST_VERTEX_CONVENTION_WEBGL);
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown GPU';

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
      sh.uniforms.uSmooth = this.smoothU;
      sh.uniforms.uTexel = this.texelU;
      sh.uniforms.uHurt = this.hurtU;
      sh.uniforms.uLow = this.lowU;
      sh.uniforms.uRes = this.resU;
      sh.uniforms.uVig = this.vigU;
      sh.fragmentShader = 'uniform float uSharp;\nuniform float uSmooth;\nuniform vec2 uTexel;\nuniform float uHurt;\nuniform float uLow;\nuniform vec2 uRes;\nuniform float uVig;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        ${lobby ? `
        // the lobby, drawn at the screen's own sharpness: nothing to win back, so the last small steps along slanted
        // edges are smoothed instead
        ${SMOOTH('max(0.06, hi * 0.12)', '')}` : `
        // a phone that plays without anti-aliasing gets the same on strong edges, and sharpening everywhere else
        bool slant = false;
        if (uSmooth > 0.5) {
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
    return { width: Math.round(Math.max(1, vw()) * k), height: Math.round(Math.max(1, vh()) * k), smooth: (this.gpu ? this.look.msaa : (this.rt?.samples ?? 0) > 0) };
  }

  /** Call on resize / orientation change, or when `look` changes. Reallocates the render target if it has to. */
  resize(): void {
    const cssW = Math.max(1, vw()), cssH = Math.max(1, vh());
    let samples = this.look.msaa ? 4 : 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.fine ? this.fineDpr : this.look.maxDpr);
    this.width = Math.max(1, Math.round(cssW * this.dpr));
    this.height = Math.max(1, Math.round(cssH * this.dpr));
    const css = `${cssW}x${cssH}`;
    if (this.gpu) {
      const g = this.gpu;
      // with or without anti-aliasing: everything is made ready for it first, and the picture stays as it was until then
      const now = g.picture_.count; if ((samples || 1) !== now && !this.atOnce && this.gpuSize) {
        const want = samples;
        if (this.changing !== want) { this.changing = want; void g.prepare(this.gpuParts, false, want || 1).catch(() => {}).then(() => { if (this.gpu !== g || this.changing !== want) return; this.changing = -1; this.atOnce = true; this.resize(); this.atOnce = false; }); }
        samples = now > 1 ? now : 0;
      } else this.changing = -1;
      const was = this.gpuSize; this.gpuSize = `${css} ${this.width}x${this.height} ${samples}`; this.css = ''; this.cssHeight = cssH;
      if (was === this.gpuSize) { this.updateProjection(false); return; }
      mark(`picture ${this.width}x${this.height}${samples ? ', anti-aliased' : ''}${this.fine ? ', lobby' : ''}, WebGPU`);
      this.stale = true; g.size(this.width, this.height, samples || 1, this.rt!.texture); g.canvas.style.width = cssW + 'px'; g.canvas.style.height = cssH + 'px';
      this.texelU.value.set(1 / this.width, 1 / this.height); this.resU.value.set(this.width, this.height); this.updateProjection(false); return;
    }
    if (this.lean) { // WebGPU is on its way: WebGL gets no picture of its own
      this.cssHeight = cssH; this.stale = true;
      if (!this.rt) { this.renderer.setSize(16, 16, false); this.rt = new WebGLRenderTarget(16, 16, { colorSpace: SRGBColorSpace }); for (const m of [this.blitMat, this.lobbyMat, this.insetMat]) { m.map = this.rt.texture; m.needsUpdate = true; } }
      this.texelU.value.set(1 / this.width, 1 / this.height); this.resU.value.set(this.width, this.height); this.updateProjection(false); return;
    }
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
  private gpuSize = '';
  private gpuParts: { scene: Object3D; camera: Camera; both?: boolean }[] = [];
  /** the anti-aliasing that is being made ready for WebGPU (-1: none), and whether it is taken on without waiting */
  private changing = -1;
  private atOnce = false;

  private meet(g: GpuDrawer): void { g.small ??= new WebGLRenderTarget(16, 16); g.size(this.width, this.height, this.look.msaa ? 4 : 1, this.rt!.texture); }
  /** What is there already is made ready while the rest is still on its way: the map's own shaders take the longest. */
  headStart(g: GpuDrawer, more: { scene: Object3D; camera: Camera }[]): Promise<void> { this.meet(g); return g.prepare([{ scene: this.scene, camera: this.camera }, ...more]); }

  /**
   * Hands the drawing to WebGPU: everything there is gets ready first, then the canvases change places. Nothing is drawn
   * meanwhile (the loading screen, or the one that says the graphics are changing, is up).
   */
  async handOver(g: GpuDrawer, more: { scene: Object3D; camera: Camera; both?: boolean }[]): Promise<void> {
    this.meet(g);
    const copies = [this.blitMat, this.lobbyMat, this.insetMat].map((m) => { const s = new Scene(), q = new Mesh(this.blitQuad.geometry, m); q.frustumCulled = false; s.add(q); return { scene: s, camera: this.blitCamera as Camera, screen: true }; });
    this.gpuParts = [{ scene: this.scene, camera: this.camera }, ...more]; this.changing = -1;
    await g.prepare([...this.gpuParts, ...copies], true);
    if (g.trouble) throw new Error(g.trouble);
    // (the first picture is drawn before anyone sees it)
    this.gpu = g; this.gpuSize = ''; this.resize();
    g.canvas.style.cssText += ';visibility:hidden'; this.canvas.after(g.canvas);
    this.canvas.id = 'game-gl'; g.canvas.id = 'game'; this.render(this.lastOverlay);
    if (!this.gpu) throw new Error(g.trouble || 'the first picture failed');
    g.canvas.style.visibility = ''; this.canvas.style.display = 'none'; this.stale = true;
    if (!this.lean) { this.rt?.dispose(); this.renderer.setSize(16, 16, false); }
    // what came in while the rest was made ready
    await Promise.all(this.early.splice(0).map((p) => this.prepareNew(g, p)));
    mark('drawing through WebGPU');
  }
  /** something new to draw: with or without anti-aliasing, as is picked, and as it still is while that changes */
  private async prepareNew(g: GpuDrawer, part: { scene: Object3D; camera: Camera; both?: boolean }): Promise<void> {
    const want = this.look.msaa ? 4 : 1; await Promise.all([...new Set([want, g.picture_.count])].map((n) => g.prepare([part], false, n)));
  }
  /** the canvas WebGPU has left, until WebGL's own takes its place */
  private left: HTMLCanvasElement | null = null;
  /** WebGPU: the anti-aliasing that is picked, made ready and taken on */
  async takenOn(): Promise<void> {
    const g = this.gpu; if (!g) return;
    await g.prepare(this.gpuParts, false, this.look.msaa ? 4 : 1); if (this.gpu !== g) return;
    this.changing = -1; this.atOnce = true; this.resize(); this.atOnce = false;
  }
  /** WebGPU draws no more: it broke (why), or the player picked WebGL. Until takeBack() is done nothing is drawn. */
  leaveGpu(why = ''): void {
    const g = this.gpu; if (!g) return;
    this.gpu = null; this.lean = true; this.stale = true; this.left = g.canvas; g.close(); mark(`WebGPU ${why ? `stopped: ${why}` : 'put away'}`);
    if (why) this.onGpuLost(why);
  }
  /** WebGL takes the drawing on, with all it needs built first. `pictures`: what it has to have of the map before that. */
  async takeBack(pictures: () => Promise<unknown>, more: { scene: Object3D; camera: Camera; both?: boolean }[]): Promise<void> {
    const r = this.renderer;
    this.lean = false; this.loading = true; this.early.length = 0; this.left?.remove(); this.left = null;
    this.canvas.id = 'game'; this.canvas.style.display = ''; this.rt?.dispose(); this.rt = null; this.css = ''; this.resize();
    await this.waiting.all();
    await pictures();
    for (const p of [{ scene: this.scene, camera: this.camera }, ...more]) { r.setRenderTarget(this.rt); await r.compileAsync(p.scene as Scene, p.camera); r.setRenderTarget(null); if (p.both) await r.compileAsync(p.scene as Scene, p.camera); }
    for (const m of [this.blitMat, this.lobbyMat, this.insetMat]) { const q = new Mesh(this.blitQuad.geometry, m), t = new Scene(); t.add(q); await r.compileAsync(t, this.blitCamera); }
    this.loading = false; mark('drawing through WebGL');
  }
  /** draws through WebGPU, or, if that fails, goes back to WebGL and says so (false) */
  private through(draw: (g: GpuDrawer) => void): boolean {
    const g = this.gpu; if (!g) return false;
    g.calm = this.fine;
    try { g.whole(() => draw(g)); this.drawCalls = g.draws; this.triangles = g.triangles; return true; } catch (e) { console.warn('WebGPU', e); this.leaveGpu(String((e as Error)?.message ?? e)); return false; }
  }
  /** the passes of one frame; to: the screen, or what stands in for it (tests) */
  private gpuFrame(g: GpuDrawer, overlay: { scene: Object3D; camera: Camera } | null, to = g.screen): void {
    const s = this.forceScale || this.scale, w = Math.max(1, Math.floor(this.width * s)), h = Math.max(1, Math.floor(this.height * s)), inside = overlay && s >= 0.999, over = overlay && { ...overlay, over: true };
    this.renderer.getClearColor(this.insetClear); const c = this.insetClear;
    this.rt!.texture.repeat.set(w / this.width, h / this.height);
    g.begin(); g.pass(g.picture_, [c.r, c.g, c.b, 1], [{ scene: this.scene, camera: this.camera }, inside ? over : null], { x: 0, y: 0, w, h });
    g.pass(to, [0, 0, 0, 1], [{ scene: this.blitScene, camera: this.blitCamera }, inside ? null : over]);
  }
  /** Draws `scene` into a small picture of its own, on nothing (the lobby's shadows). */
  paint(rt: WebGLRenderTarget, scene: Scene, camera: Camera): void {
    if (this.gpu) { const g = this.gpu; try { g.paint(rt, scene, camera); return; } catch (e) { this.leaveGpu(String((e as Error)?.message ?? e)); } }
    if (this.dark) return;
    const r = this.renderer, was = r.getRenderTarget(), alpha = r.getClearAlpha(); r.getClearColor(this.insetClear);
    r.setClearColor(0, 0); r.setRenderTarget(rt); r.render(scene, camera); r.setRenderTarget(was); r.setClearColor(this.insetClear, alpha);
  }
  /** Tests: one moment drawn both ways, from the top down. `overlay`: the gun, as in render(). (Both before anything else gets a turn, so nothing moves in between.) */
  bothWays(overlay: { scene: Object3D; camera: Camera } | null = this.lastOverlay): Promise<{ w: number; h: number; gl: Uint8Array; gpu: Uint8Array }> {
    const g = this.gpu!, w = this.width, h = this.height, clock = performance.now, at = clock.call(performance), size = this.gpuSize, lens = this.camera.projectionMatrix.clone(), fov = this.camera.fov; performance.now = () => at;
    try {
      const theirs = g.read((to) => g.whole(() => this.gpuFrame(g, overlay, to)));
      this.gpu = null; this.css = ''; const gone = this.rt; this.rt = null; this.resize(); this.camera.fov = fov; this.camera.projectionMatrix.copy(lens); this.camera.projectionMatrixInverse.copy(lens).invert(); this.render(overlay);
      const G = this.renderer.getContext() as WebGL2RenderingContext, raw = new Uint8Array(w * h * 4), gl = new Uint8Array(w * h * 4);
      G.bindFramebuffer(G.FRAMEBUFFER, null); G.readPixels(0, 0, w, h, G.RGBA, G.UNSIGNED_BYTE, raw); for (let y = 0; y < h; y++) gl.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      this.renderer.resetState(); this.rt!.dispose(); this.rt = gone; for (const m of [this.blitMat, this.lobbyMat, this.insetMat]) m.map = gone!.texture; this.gpu = g; this.gpuSize = size; this.texelU.value.set(1 / w, 1 / h);
      return theirs.then((gpu) => ({ w, h, gl, gpu }));
    } finally { performance.now = clock; }
  }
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
    if (this.dark) { this.early.push({ scene, camera, both: canvasToo }); return; }
    if (this.gpu) { const g = this.gpu; void this.prepareNew(g, { scene, camera, both: canvasToo }).catch((e) => { if (this.gpu === g) this.leaveGpu(String(e?.message ?? e)); }); return; }
    r.setRenderTarget(this.rt);
    r.compile(scene, camera);
    r.setRenderTarget(null);
    if (canvasToo) r.compile(scene, camera);
  }

  /** Builds a mesh's shaders in the background; resolves when drawing with them costs no wait. */
  ready(mesh: Object3D): Promise<unknown> {
    const s = new Scene(), r = this.renderer;
    s.add(mesh);
    if (this.dark) { this.early.push({ scene: s, camera: this.camera }); return Promise.resolve(); }
    if (this.gpu) return this.prepareNew(this.gpu, { scene: s, camera: this.camera });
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
    if (this.dark) return;
    const r = this.renderer;
    const undo: (() => void)[] = [];
    const touch = (root: Object3D) => root.traverse((o: any) => {
      if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); }
      if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
      if (o.isInstancedMesh && o.count === 0) { o.count = 1; undo.push(() => { o.count = 0; }); }
      const mat = this.gpu ? null : o.material;
      if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) {
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture) r.initTexture(t); }
        const u = m.uniforms;
        if (u) for (const k in u) { const t = u[k]?.value; if (t && t.isTexture && !t.isRenderTargetTexture) r.initTexture(t); }
      }
    });
    touch(this.scene);
    if (overlay) touch(overlay.scene);
    if (this.gpu) {
      if (this.changing >= 0) { this.atOnce = true; this.resize(); this.atOnce = false; }
      const parts = overlay ? [{ scene: this.scene, camera: this.camera }, { ...overlay, over: true }] : [{ scene: this.scene, camera: this.camera }];
      this.through((g) => { g.begin(true); g.pass(g.picture_, [0, 0, 0, 1], parts); });
      this.stale = true; for (let i = undo.length - 1; i >= 0; i--) undo[i](); return;
    }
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

  /** Draws what was last drawn until it comes evenly, with nothing left for the chip to catch up on, or for two seconds on a phone that never gets there. The player doesn't see these. */
  async settle(): Promise<void> {
    await this.timePicture(1);
    for (let good = 0, was = performance.now(), end = was + 2000; was < end && good < 8 && !this.dark;) {
      await new Promise<void>((r) => { const late = setTimeout(r, 200); requestAnimationFrame(() => { clearTimeout(late); r(); }); });
      const now = performance.now(); good = now - was < 30 ? good + 1 : 0; was = now; this.render(this.lastOverlay);
    }
    this.stale = true;
  }

  private lastOverlay: { scene: Object3D; camera: Camera } | null = null;
  /** The performance check: what the last picture costs (ms) when the chip draws it n times over and nothing waits for the screen. */
  timePicture(n: number): number | Promise<number> {
    if (this.gpu) {
      const g = this.gpu, o = this.lastOverlay; return g.done().then(async () => { const t = performance.now(); for (let i = 0; i < n; i++) this.render(o); await g.done(); return (performance.now() - t) / n; });
    }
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
    this.smoothU.value = this.look.smooth ? 1 : 0;
    this.sharpU.value = sharpen * 1.6;
    if (this.gpu && this.through((g) => this.gpuFrame(g, overlay))) { this.stale = false; return; }
    if (this.dark) return;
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
    if (this.gpu) {
      const c = this.insetClear.set(back), to = { x, y, w, h }; this.rt!.texture.repeat.set(1, 1); this.plainU.value = this.look.msaa ? 0 : 1; q.material = this.insetMat;
      const ok = this.through((d) => { d.begin(); d.pass(d.picture_, [c.r, c.g, c.b, 1], [what], to); d.pass(d.screen, null, [{ scene: this.blitScene, camera: this.blitCamera }], undefined, to); });
      q.material = copy; if (ok) return;
    }
    if (this.dark) return;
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
