import {
  AdditiveBlending, BackSide, type BufferAttribute, type BufferGeometry, type Camera, Color, CustomBlending, DoubleSide, Frustum, type Light, Matrix3, Matrix4,
  type Object3D, type Scene, SrcAlphaFactor, DstAlphaFactor, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor, type Texture, Vector3, Vector4, type WebGLRenderer,
} from 'three';
import { type Field, translate, type Wgsl } from './glsl2wgsl';

/**
 * Draws a three.js scene through WebGPU, for the trial on Hanabi (src/webgpuTest/hanabi.ts). three.js still builds
 * everything for WebGL, and this borrows it: the shaders it wrote (turned into WGSL by glsl2wgsl.ts), the numbers it feeds
 * them, and the pictures as they lie on the chip, copied over once. So both sides draw the same things from the same
 * data, in the same order, and only the way to the chip differs.
 */
type Any = any;
const BUF = { COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, MAP_READ: 1 }, IMG = { COPY_SRC: 1, COPY_DST: 2, READ: 4, DRAW: 16 };
const PICTURE = 'rgba8unorm-srgb', DEPTH = 'depth24plus', ALIGN = 256;

/** Remembers every shader's text as it is handed to WebGL. Before the renderer is made. */
const texts = new WeakMap<object, string>();
export function listen(): void {
  const P = WebGL2RenderingContext.prototype as Any; if (P.heard) return;
  const was = P.shaderSource; P.heard = true;
  P.shaderSource = function (s: WebGLShader, t: string) { texts.set(s, t); return was.call(this, s, t); };
}

interface Unit { id: number; w: Wgsl; vs: Any; fs: Any; layout: Any; bindLayout: Any; own: boolean }
type Uniforms = Record<string, { value: Any }>;
interface Item { o: Any; g: BufferGeometry; m: Any; group: Any; z: number }
interface Bound { unit: Unit; pics: (Texture | null)[]; group: Any; at: number; frame: number; pass: number }

const OBJECT = new Set(['modelMatrix', 'modelViewMatrix', 'normalMatrix', 'receiveShadow']);

export class GpuDrawer {
  /** what went wrong, if anything did */
  trouble = '';
  draws = 0; triangles = 0;
  /** things left out because WebGL had never drawn their like */
  missed = new Set<string>();
  private readonly ctx: Any;
  private readonly screen: string;
  private readonly units = new Map<Any, Unit>();
  /** which program three.js drew a thing with */
  private readonly programs = new Map<Any, Any>();
  private readonly pipes = new Map<string, Any>();
  /** how many ways of painting have been made so far: none should be left for a frame that counts */
  get made(): number { return this.pipes.size; }
  private readonly bound = new Map<string, Bound>();
  private readonly buffers = new WeakMap<object, { b: Any; format: string; stride: number; version: number }>();
  private readonly pictures = new WeakMap<object, { view: Any; sampler: Any; version: number }>();
  private readonly nothing: Any;
  private numbers = new ArrayBuffer(1 << 17);
  private f32 = new Float32Array(this.numbers); private i32 = new Int32Array(this.numbers);
  private buf: Any; private used = 0; private frame = 0; private pass = 0;
  private w = 0; private h = 0;
  private samples: Any; private depth: Any; private pic: Any;
  private picSampler: Any;
  private clearDepth: Any;
  private readonly frustum = new Frustum();
  private readonly pv = new Matrix4(); private readonly v = new Vector3(); private readonly v4 = new Vector4(); private readonly m3 = new Matrix3();
  private readonly opaque: Item[] = []; private readonly clear: Item[] = [];
  private readonly back = new Color();

  static async make(canvas: HTMLCanvasElement, renderer: WebGLRenderer): Promise<GpuDrawer> {
    const nav = (navigator as Any).gpu; if (!nav) throw new Error('no WebGPU');
    const adapter = await nav.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter) throw new Error('no WebGPU chip');
    const device = await adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: Math.min(8192, adapter.limits.maxTextureDimension2D) } });
    return new GpuDrawer(canvas, renderer, device);
  }

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly renderer: WebGLRenderer, readonly device: Any) {
    device.addEventListener('uncapturederror', (e: Any) => { this.trouble ||= e.error.message; });
    void device.lost.then((i: Any) => { this.trouble ||= `the chip was taken away: ${i.message || i.reason}`; });
    this.ctx = canvas.getContext('webgpu' as Any); this.screen = (navigator as Any).gpu.getPreferredCanvasFormat();
    this.buf = device.createBuffer({ size: this.numbers.byteLength, usage: BUF.UNIFORM | BUF.COPY_DST });
    this.nothing = device.createBuffer({ size: 64, usage: BUF.VERTEX });
    this.picSampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    // the gun is drawn over the world with the depth wiped in between: a pass can't do that halfway, so a triangle does
    const m = device.createShaderModule({ code: '@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u), 1.0, 1.0); }\n@fragment fn f() -> @location(0) vec4f { return vec4f(0.0); }' });
    this.clearDepth = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'v' }, fragment: { module: m, entryPoint: 'f', targets: [{ format: PICTURE, writeMask: 0 }] }, depthStencil: { format: DEPTH, depthCompare: 'always', depthWriteEnabled: true }, multisample: { count: 4 } });
  }

  size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; const d = this.device; this.canvas.width = w; this.canvas.height = h;
    this.ctx.configure({ device: d, format: this.screen, alphaMode: 'opaque' });
    for (const t of [this.samples, this.depth, this.pic]) t?.t.destroy();
    // samples that never leave the chip, where the browser has a word for that
    const onChip = (globalThis as Any).GPUTextureUsage?.TRANSIENT_ATTACHMENT ?? 0;
    const make = (format: string, sampleCount: number, usage: number) => { const t = d.createTexture({ size: [w, h], format, sampleCount, usage }); return { t, view: t.createView() }; };
    this.samples = make(PICTURE, 4, IMG.DRAW | onChip); this.depth = make(DEPTH, 4, IMG.DRAW | onChip); this.pic = make(PICTURE, 1, IMG.DRAW | IMG.READ);
    this.bound.clear();
  }

  /** Lets WebGL draw once and notes which program it used for what. */
  learn(roots: Object3D[], draw: () => void): void {
    const undo: (() => void)[] = [];
    for (const r of roots) r.traverse((o: Any) => {
      if (!o.material) return; const own = Object.prototype.hasOwnProperty.call(o, 'onAfterRender'), was = o.onAfterRender;
      o.onAfterRender = (...a: Any[]) => { const m = a[4], p = (this.renderer as Any).properties.get(m); this.programs.set(o, p.currentProgram); this.programs.set(m, p.currentProgram); was.apply(o, a); };
      undo.push(() => { if (own) o.onAfterRender = was; else delete o.onAfterRender; });
    });
    try { draw(); } finally { for (const u of undo) u(); }
  }

  /** Builds everything the last learn() saw, off to the side. */
  async ready(): Promise<void> {
    const wait: Promise<unknown>[] = [];
    for (const [o, p] of this.programs) if (o.isObject3D) for (const m of [o.material].flat()) { const unit = this.unit(p, o); for (const side of sides(m)) { const [key, spec] = this.spec(unit, o, m, side, o.userData.copy ? 1 : 4, o.userData.copy ? this.screen : PICTURE); if (!this.pipes.has(key)) { this.pipes.set(key, null); wait.push(this.device.createRenderPipelineAsync(spec).then((x: Any) => { this.pipes.set(key, x); })); } } }
    // (what the language’s own reader says is worth more than "it failed")
    const words = async () => { for (const u of this.units.values()) for (const m of [u.vs, u.fs]) for (const x of (await m.getCompilationInfo?.())?.messages ?? []) if (x.type === 'error') throw new Error(`${x.message} (line ${x.lineNum} of ${m === u.vs ? 'vertex' : 'fragment'} ${u.id}: ${(m === u.vs ? u.w.vertex : u.w.fragment).split('\n')[x.lineNum - 1]?.slice(0, 160)})`); };
    try { await Promise.all(wait); } catch (e) { await words(); throw e; } await words();
  }

  private unit(program: Any, o: Any): Unit {
    let u = this.units.get(program); if (u) return u;
    const vs = texts.get(program.vertexShader), fs = texts.get(program.fragmentShader); if (!vs || !fs) throw new Error('a shader nobody heard');
    const w = translate(vs, fs, { points: !!o.isPoints, flip: o.userData.copy ? ['map'] : [] }), d = this.device;
    const VIS = 3, entries: Any[] = [{ binding: 0, visibility: VIS, buffer: { hasDynamicOffset: true, minBindingSize: w.size } }];
    for (const p of w.pictures) {
      const depth = p.type === 'sampler2DShadow';
      entries.push({ binding: p.binding, visibility: VIS, texture: { sampleType: depth ? 'depth' : 'float', viewDimension: p.type === 'sampler2DArray' ? '2d-array' : p.type === 'samplerCube' ? 'cube' : '2d' } }, { binding: p.binding + 1, visibility: VIS, sampler: { type: depth ? 'comparison' : 'filtering' } });
    }
    const bindLayout = d.createBindGroupLayout({ entries });
    u = { id: this.units.size, w, vs: d.createShaderModule({ code: w.vertex }), fs: d.createShaderModule({ code: w.fragment }), bindLayout, layout: d.createPipelineLayout({ bindGroupLayouts: [bindLayout] }), own: w.uniforms.some((f) => OBJECT.has(f.name)) };
    for (const n in w.structs) { const f = w.structs[n]; this.structs.set(n, { f, size: f[f.length - 1].offset + 16 }); }
    this.units.set(program, u); return u;
  }

  // ---- what a draw needs

  private attribute(o: Any, g: BufferGeometry, name: string): BufferAttribute | null {
    if (o.isInstancedMesh && name === 'instanceMatrix') return o.instanceMatrix; if (o.isInstancedMesh && name === 'instanceColor') return o.instanceColor;
    return (g.getAttribute(name) as BufferAttribute) ?? null;
  }
  private vertices(a: Any): { b: Any; format: string; stride: number } {
    const src = a.isInterleavedBufferAttribute ? a.data : a, had = this.buffers.get(a);
    if (had && had.version === src.version) return had;
    const { data, format, stride } = vertexData(a);
    if (had) { this.device.queue.writeBuffer(had.b, 0, data); had.version = src.version; return had; }
    const b = this.device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: BUF.VERTEX | BUF.COPY_DST }); this.device.queue.writeBuffer(b, 0, data);
    const made = { b, format, stride, version: src.version }; this.buffers.set(a, made); return made;
  }
  private indices(a: BufferAttribute): { b: Any; format: string } {
    const had = this.buffers.get(a); if (had && had.version === a.version) return had;
    let data: Any = a.array; if (data.BYTES_PER_ELEMENT === 1) data = Uint16Array.from(data);
    const format = data.BYTES_PER_ELEMENT === 2 ? 'uint16' : 'uint32'; if (data.byteLength & 3) { const x = new Uint16Array(data.length + 1); x.set(data); data = x; }
    const b = had?.b ?? this.device.createBuffer({ size: data.byteLength, usage: BUF.INDEX | BUF.COPY_DST }); this.device.queue.writeBuffer(b, 0, data);
    const made = { b, format, stride: 0, version: a.version }; this.buffers.set(a, made); return made;
  }
  private spec(u: Unit, o: Any, m: Any, side: number, count: number, format: string): [string, Any] {
    const points = !!o.isPoints, g = o.geometry as BufferGeometry, turned = o.matrixWorld.determinant() < 0;
    const buffers = u.w.attributes.map((x) => {
      const a = this.attribute(o, g, x.name), n = /^mat/.test(x.type) ? 4 : 1; if (!a) return { arrayStride: 0, attributes: [{ shaderLocation: x.location, offset: 0, format: 'float32x4' }] };
      const v = this.vertices(a), inst = points || (a as Any).isInstancedBufferAttribute;
      return { arrayStride: v.stride, stepMode: inst ? 'instance' : 'vertex', attributes: Array.from({ length: n }, (_, k) => ({ shaderLocation: x.location + k, offset: k * 16, format: n > 1 ? 'float32x4' : v.format })) };
    });
    const blend = m.transparent && count > 1 ? blending(m) : undefined;
    const front = turned ? 'cw' : 'ccw', cull = points || side === DoubleSide ? 'none' : side === BackSide ? 'front' : 'back';
    const key = [u.id, JSON.stringify(buffers), JSON.stringify(blend ?? 0), front, cull, m.depthTest, m.depthWrite, m.alphaToCoverage, m.colorWrite, count, format].join('|');
    return [key, {
      layout: u.layout, vertex: { module: u.vs, entryPoint: 'vertexMain', buffers }, fragment: { module: u.fs, entryPoint: 'fragmentMain', targets: [{ format, blend, writeMask: m.colorWrite ? 15 : 0 }] },
      primitive: { topology: 'triangle-list', cullMode: cull, frontFace: front }, multisample: { count, alphaToCoverageEnabled: count > 1 && !!m.alphaToCoverage },
      ...(count > 1 ? { depthStencil: { format: DEPTH, depthCompare: m.depthTest ? 'less-equal' : 'always', depthWriteEnabled: m.depthTest && m.depthWrite } } : {}),
    }];
  }

  /** the pictures a shader reads and its numbers, as of this frame; where its numbers begin */
  private bind(u: Unit, o: Any, m: Any, scene: Scene | null, camera: Camera): Bound {
    const key = `${u.id}|${m.id}|${this.pass}|${u.own ? o.id : ''}`; let b = this.bound.get(key);
    if (b && b.frame === this.frame) return b;
    // (two materials can share a program: the gun and the gloves do)
    const mine = (this.renderer as Any).properties.get(m).uniforms as Uniforms, pics = u.w.pictures.map((p) => (mine[p.name]?.value as Texture) ?? null);
    if (!b || pics.some((p, i) => p !== b!.pics[i] || (p && !o.userData.copy && this.pictures.get(p)?.version !== p.version))) {
      const entries: Any[] = [{ binding: 0, resource: { buffer: this.buf, offset: 0, size: u.w.size } }];
      u.w.pictures.forEach((p, i) => {
        const x = o.userData.copy && p.name === 'map' ? { view: this.pic.view, sampler: this.picSampler } : this.picture(pics[i] ?? miss(p.name), p.type);
        entries.push({ binding: p.binding, resource: x.view }, { binding: p.binding + 1, resource: x.sampler });
      });
      b = { unit: u, pics, group: this.device.createBindGroup({ layout: u.bindLayout, entries }), at: 0, frame: -1, pass: this.pass }; this.bound.set(key, b);
    }
    b.frame = this.frame; b.at = this.used; this.used += Math.ceil(u.w.size / ALIGN) * ALIGN;
    if (this.used > this.numbers.byteLength) throw new Error('too many numbers');
    for (const f of u.w.uniforms) this.put(b.at + f.offset, f, f.values ?? this.value(f.name, mine, o, m, scene, camera));
    return b;
  }
  private value(name: string, mine: Uniforms, o: Any, m: Any, scene: Scene | null, camera: Any): Any {
    switch (name) {
      case 'xView': return this.v4.set(this.w, this.h, 0, 0);
      case 'modelMatrix': return o.matrixWorld; case 'projectionMatrix': return camera.projectionMatrix; case 'viewMatrix': return camera.matrixWorldInverse;
      case 'modelViewMatrix': return o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
      case 'normalMatrix': return this.m3.getNormalMatrix(o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld));
      case 'cameraPosition': return this.v.setFromMatrixPosition(camera.matrixWorld);
      case 'isOrthographic': return !!camera.isOrthographicCamera; case 'receiveShadow': return o.receiveShadow;
      case 'toneMappingExposure': return this.renderer.toneMappingExposure;
      case 'envMapIntensity': if (m.envMap) return m.envMapIntensity; break;
      case 'directionalLights': return this.lights(scene!, camera).sun; case 'hemisphereLights': return this.lights(scene!, camera).sky;
    }
    return mine[name]?.value ?? 0;
  }
  private readonly lit = new Map<Scene, { all: Light[]; frame: number; pass: number; sun: Any[]; sky: Any[] }>();
  private lights(scene: Scene, camera: Camera): { sun: Any[]; sky: Any[] } {
    let l = this.lit.get(scene); if (!l) { const all: Light[] = []; scene.traverse((o: Any) => { if (o.isLight) all.push(o); }); l = { all, frame: -1, pass: 0, sun: [], sky: [] }; this.lit.set(scene, l); for (const x of all as Any[]) (x.isHemisphereLight ? l.sky : l.sun).push({ x, direction: new Vector3(), color: new Color(), skyColor: new Color(), groundColor: new Color() }); }
    if (l.frame === this.frame && l.pass === this.pass) return l; l.frame = this.frame; l.pass = this.pass;
    for (const s of l.sun) { s.direction.setFromMatrixPosition(s.x.matrixWorld).sub(this.v.setFromMatrixPosition(s.x.target.matrixWorld)).transformDirection(camera.matrixWorldInverse); s.color.copy(s.x.color).multiplyScalar(s.x.intensity); }
    for (const s of l.sky) { s.direction.setFromMatrixPosition(s.x.matrixWorld).transformDirection(camera.matrixWorldInverse); s.skyColor.copy(s.x.color).multiplyScalar(s.x.intensity); s.groundColor.copy(s.x.groundColor).multiplyScalar(s.x.intensity); }
    return l;
  }
  private put(at: number, f: Field, v: Any): void {
    const k = at / 4, whole = /^(i|b|u)vec|^(int|bool|uint)$/.test(f.type), to: Any = whole ? this.i32 : this.f32, n = /vec(\d)/.exec(f.type)?.[1], wide = n ? +n : 1;
    const S = this.structs.get(f.type);
    if (S) { (v as Any[]).forEach?.((x, i) => { if (i < (f.count || 1)) for (const y of S.f) this.put(at + i * S.size + y.offset, y, x[y.name]); }); return; }
    const mat = /^mat(\d)/.exec(f.type);
    if (mat) { const e = v.elements ?? v, m = +mat[1]; if (!e?.length) return; for (let c = 0; c < m; c++) for (let r = 0; r < m; r++) to[k + c * 4 + r] = e[c * m + r]; return; }
    if (!f.count) { one(to, k, wide, v); return; }
    if (typeof v[0] === 'number') { for (let i = 0; i < f.count; i++) for (let c = 0; c < wide; c++) to[k + i * 4 + c] = v[i * wide + c]; } else for (let i = 0; i < Math.min(f.count, v.length); i++) one(to, k + i * 4, wide, v[i]);
  }
  private readonly structs = new Map<string, { f: Field[]; size: number }>();

  // ---- pictures, copied once from where WebGL has them

  private picture(t: Texture, type: string): { view: Any; sampler: Any } {
    const had = this.pictures.get(t); if (had && had.version === t.version) return had;
    const gl = this.renderer.getContext() as WebGL2RenderingContext, d = this.device, p = (this.renderer as Any).properties.get(t);
    if (!t.isRenderTargetTexture && !(t as Any).isDepthTexture) this.renderer.initTexture(t);
    const kind = type === 'sampler2DArray' ? gl.TEXTURE_2D_ARRAY : type === 'samplerCube' ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, im = t.image as Any, first = Array.isArray(im) ? im[0] : im;
    const w = first.width ?? first.image?.width, h = first.height ?? first.image?.height, deep = type === 'sampler2DArray' ? first.depth : type === 'samplerCube' ? 6 : 1;
    gl.getExtension('EXT_color_buffer_float'); const af = gl.getExtension('EXT_texture_filter_anisotropic');
    this.renderer.state.bindTexture(kind, p.__webglTexture);
    const get = (n: number) => gl.getTexParameter(kind, n), wrap = (n: number) => ({ [gl.REPEAT]: 'repeat', [gl.MIRRORED_REPEAT]: 'mirror-repeat', [gl.CLAMP_TO_EDGE]: 'clamp-to-edge' })[get(n) as number]!;
    const min = get(gl.TEXTURE_MIN_FILTER) as number, mips = min >= 0x2700, minF = min & 1 ? 'linear' : 'nearest', mipF = min === gl.LINEAR_MIPMAP_LINEAR || min === gl.NEAREST_MIPMAP_LINEAR ? 'linear' : 'nearest';
    const mag = get(gl.TEXTURE_MAG_FILTER) === gl.LINEAR ? 'linear' : 'nearest', sharp = af ? Math.max(1, get(af.TEXTURE_MAX_ANISOTROPY_EXT) as number) : 1;
    let tex: Any, sampler: Any;
    if (type === 'sampler2DShadow') {
      tex = d.createTexture({ size: [w, h], format: 'depth16unorm', usage: IMG.READ | IMG.DRAW }); this.depthOver(gl, p.__webglTexture, w, h, tex);
      sampler = d.createSampler({ compare: 'less-equal', minFilter: 'linear', magFilter: 'linear' });
    } else {
      const fb = gl.createFramebuffer(), prev = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      const hold = (z: number, l: number) => { if (kind === gl.TEXTURE_2D_ARRAY) gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, p.__webglTexture, l, z); else gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, kind === gl.TEXTURE_CUBE_MAP ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + z : kind, p.__webglTexture, l); return gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; };
      if (!hold(0, 0)) throw new Error('a picture that can’t be read');
      const ask = (n: number) => gl.getFramebufferAttachmentParameter(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, n), float = ask(gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) === gl.FLOAT, srgb = ask(gl.FRAMEBUFFER_ATTACHMENT_COLOR_ENCODING) === gl.SRGB;
      let levels = 1; if (mips) { const top = Math.floor(Math.log2(Math.max(w, h))) + 1; while (levels < top && hold(0, levels)) levels++; }
      while (gl.getError()) { /* asking past the last size is how its number was found */ }
      tex = d.createTexture({ size: [w, h, deep], mipLevelCount: levels, format: float ? 'rgba16float' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', usage: IMG.READ | IMG.COPY_DST });
      for (let l = 0; l < levels; l++) {
        const W = Math.max(1, w >> l), H = Math.max(1, h >> l), px: Any = float ? new Float32Array(W * H * 4) : new Uint8Array(W * H * 4);
        for (let z = 0; z < deep; z++) { hold(z, l); gl.readPixels(0, 0, W, H, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, px); d.queue.writeTexture({ texture: tex, mipLevel: l, origin: [0, 0, z] }, float ? halves(px) : px, { bytesPerRow: W * (float ? 8 : 4), rowsPerImage: H }, [W, H, 1]); }
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prev); gl.deleteFramebuffer(fb);
      const cube = kind === gl.TEXTURE_CUBE_MAP;
      sampler = d.createSampler({ minFilter: minF, magFilter: mag, mipmapFilter: mipF, addressModeU: cube ? 'clamp-to-edge' : wrap(gl.TEXTURE_WRAP_S), addressModeV: cube ? 'clamp-to-edge' : wrap(gl.TEXTURE_WRAP_T), lodMaxClamp: levels - 1, maxAnisotropy: minF === 'linear' && mag === 'linear' && mipF === 'linear' ? Math.min(16, sharp) : 1 });
    }
    const made = { view: tex.createView({ dimension: type === 'sampler2DArray' ? '2d-array' : type === 'samplerCube' ? 'cube' : '2d' }), sampler, version: t.version }; this.pictures.set(t, made); return made;
  }
  /** The sun's shadows: 16 bits deep, which can't be read back as they are, so WebGL paints them as two colours first. */
  private depthOver(gl: WebGL2RenderingContext, from: WebGLTexture, w: number, h: number, to: Any): void {
    const prog = gl.createProgram()!; for (const [k, s] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform highp sampler2D d;uniform int y0;out vec4 o;void main(){float v=floor(texelFetch(d,ivec2(gl_FragCoord.xy)+ivec2(0,y0),0).r*65535.+.5);o=vec4(floor(v/256.),mod(v,256.),0.,255.)/255.;}']] as const) { const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(prog, x); }
    gl.linkProgram(prog); const rows = 256, tex = gl.createTexture(), fb = gl.createFramebuffer(), vao = gl.createVertexArray();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, rows); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); const cmp = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE), mn = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER), mg = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.useProgram(prog); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.viewport(0, 0, w, rows);
    const px = new Uint8Array(w * rows * 4), out = new Uint16Array(w * h);
    for (let y = 0; y < h; y += rows) { gl.uniform1i(gl.getUniformLocation(prog, 'y0'), y); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, w, rows, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = 0, o = y * w; i < px.length && o < out.length; i += 4, o++) out[o] = px[i] * 256 + px[i + 1]; }
    // and here they are drawn into a picture of depths, whole numbers in between, so not one of them changes
    const d = this.device, mid = d.createTexture({ size: [w, h], format: 'r16uint', usage: IMG.READ | IMG.COPY_DST }); d.queue.writeTexture({ texture: mid }, out, { bytesPerRow: w * 2, rowsPerImage: h }, [w, h]);
    const m = d.createShaderModule({ code: '@group(0) @binding(0) var t: texture_2d<u32>;\n@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u), 0.5, 1.0); }\n@fragment fn f(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 { return f32(textureLoad(t, vec2i(at.xy), 0).r) / 65535.0; }' });
    const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'v' }, fragment: { module: m, entryPoint: 'f', targets: [] }, depthStencil: { format: 'depth16unorm', depthCompare: 'always', depthWriteEnabled: true } }), enc = d.createCommandEncoder();
    const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: to.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: mid.createView() }] })); p.draw(3); p.end(); d.queue.submit([enc.finish()]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, cmp); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mn); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mg);
    gl.deleteProgram(prog); gl.deleteTexture(tex); gl.deleteFramebuffer(fb); gl.deleteVertexArray(vao); this.renderer.resetState();
  }

  // ---- a picture

  /** what is in view, sorted as three.js sorts it */
  private gather(scene: Scene, camera: Any): void {
    this.opaque.length = this.clear.length = 0;
    scene.updateMatrixWorld(); if (!camera.parent) camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv);
    const walk = (o: Any): void => {
      if (!o.visible) return;
      if ((o.isMesh || o.isPoints) && (!o.frustumCulled || this.frustum.intersectsObject(o))) {
        const g = o.geometry as BufferGeometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const z = this.v.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld).applyMatrix4(this.pv).z;
        if (Array.isArray(o.material)) for (const group of g.groups) { const m = o.material[group.materialIndex!]; if (m?.visible) (m.transparent ? this.clear : this.opaque).push({ o, g, m, group, z }); }
        else if (o.material.visible) (o.material.transparent ? this.clear : this.opaque).push({ o, g, m: o.material, group: null, z });
      }
      for (const c of o.children) walk(c);
    };
    walk(scene);
    this.opaque.sort((a, b) => a.o.renderOrder - b.o.renderOrder || a.m.id - b.m.id || a.z - b.z || a.o.id - b.o.id);
    this.clear.sort((a, b) => a.o.renderOrder - b.o.renderOrder || b.z - a.z || a.o.id - b.o.id);
  }
  private items(p: Any, list: Item[], scene: Scene, camera: Camera, count: number, format: string): void {
    for (const it of list) {
      const { o, g, m } = it, program = this.programs.get(o) ?? this.programs.get(m); if (!program) { this.missed.add(o.name || o.type); continue; }
      let from = g.drawRange.start, to = Math.min(g.drawRange.count === Infinity ? 1e9 : from + g.drawRange.count, g.index ? g.index.count : g.getAttribute('position').count);
      if (it.group) { from = Math.max(from, it.group.start); to = Math.min(to, it.group.start + it.group.count); }
      const inst = o.isInstancedMesh ? o.count : (g as Any).isInstancedBufferGeometry ? Math.min((g as Any).instanceCount, 1e6) : 1; if (to <= from || !inst) continue;
      o.onBeforeRender(this.renderer, scene, camera, g, m, it.group);
      const u = this.unit(program, o), b = this.bind(u, o, m, scene, camera);
      for (const side of sides(m)) {
        const [key, spec] = this.spec(u, o, m, side, count, format); let pipe = this.pipes.get(key); if (!pipe) { pipe = this.device.createRenderPipeline(spec); this.pipes.set(key, pipe); }
        p.setPipeline(pipe); p.setBindGroup(0, b.group, [b.at]);
        u.w.attributes.forEach((x, i) => { const a = this.attribute(o, g, x.name); p.setVertexBuffer(i, a ? this.vertices(a).b : this.nothing); });
        if (o.isPoints) p.draw(6, to - from, 0, from); else if (g.index) { const ix = this.indices(g.index); p.setIndexBuffer(ix.b, ix.format); p.drawIndexed(to - from, inst, from); } else p.draw(to - from, inst, from);
        this.draws++; this.triangles += o.isPoints ? (to - from) * 2 : ((to - from) / 3) * inst;
      }
    }
  }

  /** The world, the gun over it, and the last copy onto the screen (or into `out`). */
  render(scene: Scene, camera: Camera, gun: { scene: Object3D; camera: Camera } | null, copy: { scene: Scene; camera: Camera }, out: Any = null): void {
    const d = this.device, enc = d.createCommandEncoder(); this.frame++; this.used = 0; this.draws = this.triangles = 0; this.pass = 0;
    this.renderer.getClearColor(this.back);
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: this.samples.view, resolveTarget: this.pic.view, clearValue: [this.back.r, this.back.g, this.back.b, 1], loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: this.depth.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    const all = (s: Scene, c: Camera, n: number, f: string, q: Any) => { this.gather(s, c); this.items(q, this.opaque, s, c, n, f); this.items(q, this.clear, s, c, n, f); };
    all(scene, camera, 4, PICTURE, p);
    if (gun) { p.setPipeline(this.clearDepth); p.draw(3); this.pass = 1; all(gun.scene as Scene, gun.camera, 4, PICTURE, p); }
    p.end();
    const c = enc.beginRenderPass({ colorAttachments: [{ view: out ? out.createView() : this.ctx.getCurrentTexture().createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
    this.pass = 2; all(copy.scene, copy.camera, 1, out ? 'rgba8unorm' : this.screen, c); c.end();
    d.queue.writeBuffer(this.buf, 0, this.numbers, 0, this.used); d.queue.submit([enc.finish()]);
  }
  /** the same, into something that can be read: from the top down */
  async shot(...a: [Scene, Camera, { scene: Object3D; camera: Camera } | null, { scene: Scene; camera: Camera }]): Promise<Uint8Array> {
    const d = this.device, { w, h } = this, row = Math.ceil((w * 4) / 256) * 256, out = d.createTexture({ size: [w, h], format: 'rgba8unorm', usage: IMG.DRAW | IMG.COPY_SRC }), buf = d.createBuffer({ size: row * h, usage: BUF.COPY_DST | BUF.MAP_READ });
    this.render(...a, out); const enc = d.createCommandEncoder(); enc.copyTextureToBuffer({ texture: out }, { buffer: buf, bytesPerRow: row }, [w, h]); d.queue.submit([enc.finish()]);
    await buf.mapAsync(1); const p = new Uint8Array(buf.getMappedRange()), o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) o.set(p.subarray(y * row, y * row + w * 4), y * w * 4);
    buf.destroy(); out.destroy(); return o;
  }
  done(): Promise<unknown> { return this.device.queue.onSubmittedWorkDone(); }
}

const miss = (n: string): never => { throw new Error(`no picture for ${n}`); };
const sides = (m: Any): number[] => (m.transparent && m.side === DoubleSide && m.forceSinglePass === false ? [BackSide, 0] : [m.side]);
function one(to: Any, k: number, n: number, v: Any): void {
  if (typeof v === 'number' || typeof v === 'boolean') { to[k] = +v; return; }
  if (v.isColor) { to[k] = v.r; to[k + 1] = v.g; to[k + 2] = v.b; return; }
  if (typeof v.length === 'number') { for (let i = 0; i < n; i++) to[k + i] = v[i]; return; }
  to[k] = v.x; if (n > 1) to[k + 1] = v.y; if (n > 2) to[k + 2] = v.z; if (n > 3) to[k + 3] = v.w;
}
const FACTOR: Record<number, string> = { [ZeroFactor]: 'zero', [OneFactor]: 'one', [SrcAlphaFactor]: 'src-alpha', [OneMinusSrcAlphaFactor]: 'one-minus-src-alpha', [DstAlphaFactor]: 'dst-alpha' };
function blending(m: Any): Any {
  const f = (s: string, d: string, sa = s, da = d) => ({ color: { srcFactor: s, dstFactor: d, operation: 'add' }, alpha: { srcFactor: sa, dstFactor: da, operation: 'add' } });
  if (m.blending === CustomBlending) { const s = FACTOR[m.blendSrc], d = FACTOR[m.blendDst]; if (!s || !d) throw new Error('a mixing not done here'); return f(s, d); }
  if (m.blending === AdditiveBlending) return m.premultipliedAlpha ? f('one', 'one') : f('src-alpha', 'one', 'one', 'one');
  return m.premultipliedAlpha ? f('one', 'one-minus-src-alpha') : f('src-alpha', 'one-minus-src-alpha', 'one', 'one-minus-src-alpha');
}
/** Numbers for each corner, kept as small as they came where WebGPU can read them so. */
function vertexData(a: Any): { data: Any; format: string; stride: number } {
  const n: number = a.itemSize, src = a.isInterleavedBufferAttribute ? null : a.array, bytes = (a.isInterleavedBufferAttribute ? a.data.array : a.array).BYTES_PER_ELEMENT, T = (a.isInterleavedBufferAttribute ? a.data.array : a.array).constructor;
  const raw = (i: number, c: number) => (src ? src[i * n + c] : a.data.array[i * a.data.stride + a.offset + c]);
  if (T === Float32Array || !a.normalized || bytes === 4) {
    const data = src && T === Float32Array ? src : Float32Array.from({ length: a.count * n }, (_, i) => raw(Math.floor(i / n), i % n));
    return { data, format: n === 1 ? 'float32' : `float32x${Math.min(n, 4)}`, stride: n * 4 };
  }
  const wide = bytes === 1 ? 4 : n <= 2 ? 2 : 4, name = `${T === Int8Array || T === Int16Array ? 'snorm' : 'unorm'}${bytes * 8}x${wide}`;
  if (src && wide === n) return { data: src, format: name, stride: wide * bytes };
  const data = new T(a.count * wide); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) data[i * wide + c] = raw(i, c);
  // what isn't given reads as 0, and the fourth as 1, as in WebGL
  if (wide === 4 && n < 4) { const top = T === Int8Array ? 127 : T === Int16Array ? 32767 : T === Uint8Array ? 255 : 65535; for (let i = 0; i < a.count; i++) data[i * 4 + 3] = top; }
  return { data, format: name, stride: wide * bytes };
}
const F = new Float32Array(1), I = new Int32Array(F.buffer);
/** 32-bit numbers to 16-bit ones */
function halves(a: Float32Array): Uint16Array {
  const o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) { F[0] = a[i]; const x = I[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; o[i] = e <= 0 ? (e < -10 ? s : s | ((((x & 0x7fffff) | 0x800000) >> (14 - e)) + 0)) : e >= 31 ? s | 0x7bff : s | (e << 10) | ((x & 0x7fffff) >> 13); }
  return o;
}
