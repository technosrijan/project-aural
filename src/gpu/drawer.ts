import {
  AdditiveBlending, BackSide, type BufferGeometry, Camera, Color, CustomBlending, DoubleSide, Frustum, type Light, Matrix3, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, type Object3D, Scene, SrcAlphaFactor, DstAlphaFactor, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor, type Texture, Vector3, Vector4, type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { type Field, translate, type Way, type Wgsl } from './glsl2wgsl';
import { shaderText } from './listen';
import { rawLevels } from '../world/worldTextures';

/**
 * Draws the game through WebGPU (Settings, Graphics). three.js still builds everything for WebGL, and this borrows it: the
 * shaders it wrote (turned into WGSL by glsl2wgsl.ts), the numbers it feeds them, and the pictures as they lie on the chip,
 * copied over once. So there is one game to paint, not two: the same things from the same data in the same order, and only
 * the way to the chip differs. WebGL keeps all it had, so the game can go back to it from one frame to the next.
 */
type Any = any;
const BUF = { COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, MAP_READ: 1 }, IMG = { COPY_SRC: 1, COPY_DST: 2, READ: 4, DRAW: 16 };
const PICTURE = 'rgba8unorm-srgb', PLAIN = 'rgba8unorm', DEPTH = 'depth24plus', ALIGN = 256, JOINTS = 72;

interface Unit { id: number; w: Wgsl; vs: Any; fs: Any; layout: Any; bindLayout: Any; /** the numbers that differ from thing to thing */ own: Field[] }
type Uniforms = Record<string, { value: Any }>;
interface Item { o: Any; g: BufferGeometry; m: Any; group: Any; z: number }
/** where a pass draws to */
export interface Goal { id: number; color: Any; resolve: Any; depth: Any; count: number; format: string; depthFormat: string; w: number; h: number; /** straight to the screen: three.js finishes the colours in the shader then */ screen: boolean }
interface Pipe { goal: number; side: number; turned: boolean; look: number; g: BufferGeometry; key: string }
/** how one thing is painted with one material */
interface Plan { m: Any; version: number; screen: boolean; colored: boolean; unit: Unit; uniforms: Uniforms; env: Texture | null; pipes: Pipe[]; pics: (Texture | null)[]; seen: Any[]; group: Any; drawn: boolean }
interface Seat { unit: Unit; uniforms: Uniforms; frame: number; pass: number; at: number }
interface Copy { view: Any; sampler: Any; version: number; sharp: number; desc: Any }
export interface Part { scene: Object3D; camera: Camera; /** the depth is emptied first, so it lies over what is there */ over?: boolean }
export interface Rect { x: number; y: number; w: number; h: number }

const OBJECT = new Set(['modelMatrix', 'modelViewMatrix', 'normalMatrix', 'receiveShadow', 'bindMatrix', 'bindMatrixInverse', 'boneNumbers']);
/** three.js keeps a figure's joints in a small picture; here they come as plain numbers (see charMat.ts, which does so too) */
const BONES = /uniform highp sampler2D boneTexture;[\s\S]*?return mat4\([^}]*\}/;
const IDENTITY = new Matrix3();
/** what goes on beside the game must not hold up its frames */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export class GpuDrawer {
  /** what went wrong, if anything did */
  trouble = '';
  draws = 0; triangles = 0;
  /** ways of painting that are being made right now */
  pending = 0;
  /** tells how far prepare() is */
  onMade: (done: number, of: number) => void = () => {};
  /** ways of painting that had to be made in the middle of a frame */
  late = 0;
  /** the first of them, by name */
  readonly lateOnes: string[] = [];
  private playFrom = 0;
  /** the lobby is up */
  calm = false;
  /** a match starts: from here on nothing should have to be made */
  playing(): void { this.late = this.lateOnes.length = 0; this.playFrom = performance.now(); }
  private closed = false;
  private readonly ctx: Any;
  private readonly screenFormat: string;
  private readonly units = new Map<Any, Unit>();
  private readonly plans = new WeakMap<object, Plan[]>();
  /** null: being made beside the game */
  private readonly pipes = new Map<string, Any>();
  /** how many ways of painting have been made so far */
  get made(): number { return this.pipes.size; }
  private readonly buffers = new WeakMap<object, { b: Any; format: string; stride: number; version: number; straight: boolean }>();
  private readonly pictures = new WeakMap<object, Copy>();
  /** pictures drawn here, not copied: theirs start at the top */
  private readonly own = new WeakMap<object, Copy>();
  private readonly goals = new WeakMap<object, Goal>();
  private readonly seats = new WeakMap<object, Seat>();
  private readonly nothing: Any;
  private numbers = new ArrayBuffer(1 << 18);
  private bytes = new Uint8Array(this.numbers); private f32 = new Float32Array(this.numbers); private i32 = new Int32Array(this.numbers);
  private buf: Any; private used = 0; private frame = 0; private pass_ = 0;
  private enc: Any = null; private goal!: Goal;
  private picGoal: Goal | null = null; private screenGoal: Goal; private screenDepth: Any = null; private textures: Any[] = [];
  private readonly wipes = new Map<string, Any>();
  private readonly frustum = new Frustum();
  private readonly pv = new Matrix4(); private readonly v = new Vector3(); private readonly v4 = new Vector4(); private readonly m3 = new Matrix3(); private readonly c = new Color();
  private readonly pool: Item[] = []; private pooled = 0;
  private readonly opaque: Item[] = []; private readonly clear: Item[] = [];
  /** everything is made there and then, whatever is on its way: a match is about to start */
  private now = false;
  /** what a thing's own onBeforeRender may ask of the renderer */
  private readonly face: Any;

  constructor(readonly canvas: HTMLCanvasElement, private readonly renderer: WebGLRenderer, readonly device: Any, private readonly onLost: (why: string) => void) {
    device.addEventListener('uncapturederror', (e: Any) => { this.trouble ||= String(e.error.message).slice(0, 300); });
    void device.lost.then((i: Any) => { if (!this.closed) { this.trouble ||= `the chip was taken away: ${i.message || i.reason}`; this.onLost(this.trouble); } });
    this.ctx = canvas.getContext('webgpu' as Any); if (!this.ctx) throw new Error('no WebGPU canvas');
    this.screenFormat = (navigator as Any).gpu.getPreferredCanvasFormat();
    this.buf = device.createBuffer({ size: this.numbers.byteLength, usage: BUF.UNIFORM | BUF.COPY_DST });
    this.nothing = device.createBuffer({ size: 64, usage: BUF.VERTEX });
    this.face = { getDrawingBufferSize: (v: Any) => v.set(this.goal.w, this.goal.h), getPixelRatio: () => 1, toneMappingExposure: renderer.toneMappingExposure };
    this.screenGoal = { id: 0, color: null, resolve: undefined, depth: null, count: 1, format: this.screenFormat, depthFormat: DEPTH, w: 1, h: 1, screen: true };
  }
  close(): void { this.closed = true; this.device.destroy(); }

  /** The picture everything is drawn into, then copied to the screen from. `as`: the texture that stands for it in the copy's material. */
  size(w: number, h: number, count: number, as: Texture): void {
    const g = this.picGoal; if (g && g.w === w && g.h === h && g.count === count) return;
    const d = this.device; for (const t of this.textures) t.destroy(); this.textures = [];
    if (this.canvas.width !== w || this.canvas.height !== h || !g) { this.canvas.width = w; this.canvas.height = h; this.ctx.configure({ device: d, format: this.screenFormat, alphaMode: 'opaque' }); }
    // samples that never leave the chip, where the browser has a word for that
    const onChip = (globalThis as Any).GPUTextureUsage?.TRANSIENT_ATTACHMENT ?? 0;
    const make = (format: string, sampleCount: number, usage: number) => { const t = d.createTexture({ size: [w, h], format, sampleCount, usage }); this.textures.push(t); return t.createView(); };
    const pic = make(PICTURE, 1, IMG.DRAW | IMG.READ), samples = count > 1 ? make(PICTURE, count, IMG.DRAW | onChip) : null;
    this.picGoal = { id: count > 1 ? 1 : 2, color: samples ?? pic, resolve: samples ? pic : undefined, depth: make(DEPTH, count, IMG.DRAW | onChip), count, format: PICTURE, depthFormat: DEPTH, w, h, screen: false };
    this.screenDepth = make(DEPTH, 1, IMG.DRAW | onChip);
    this.own.set(as, { view: pic, sampler: this.own.get(as)?.sampler ?? d.createSampler({ minFilter: 'linear', magFilter: 'linear' }), version: 0, sharp: 0, desc: null });
    this.screenGoal.w = w; this.screenGoal.h = h;
  }
  get picture_(): Goal { return this.picGoal!; }
  get screen(): Goal { const s = this.screenGoal; s.color = this.ctx.getCurrentTexture().createView(); s.depth = this.screenDepth; return s; }
  /** a small picture of three.js's, drawn here instead (the lobby's shadows) */
  private goalOf(rt: WebGLRenderTarget): Goal {
    let g = this.goals.get(rt); if (g) return g;
    const d = this.device, size = [rt.width, rt.height], tex = d.createTexture({ size, format: PLAIN, usage: IMG.DRAW | IMG.READ }), view = tex.createView();
    g = { id: rt.depthBuffer ? 3 : 4, color: view, resolve: undefined, depth: rt.depthBuffer ? d.createTexture({ size, format: DEPTH, usage: IMG.DRAW }).createView() : null, count: 1, format: PLAIN, depthFormat: rt.depthBuffer ? DEPTH : '', w: rt.width, h: rt.height, screen: false };
    this.goals.set(rt, g); this.own.set(rt.texture, { view, sampler: d.createSampler({ minFilter: 'linear', magFilter: 'linear' }), version: 0, sharp: 0, desc: null });
    return g;
  }

  // ---- making everything ready beside the game

  /** Makes the ways of painting all that is in these, hidden things too, and with `pictures` copies those over, a little at a time. */
  /** how long the parts of the last prepare() with pictures took (ms): the shaders, waiting for the chip to build them, the pictures */
  took: number[] = [];
  async prepare(parts: { scene: Object3D; camera: Camera; screen?: boolean; both?: boolean }[], pictures = false, count = this.picGoal!.count): Promise<void> {
    // (with or without anti-aliasing: a way of painting is made for one of them)
    const pic = this.picGoal!, into = pic.count === count ? pic : { ...pic, id: count > 1 ? 1 : 2, count };
    const wait: Promise<unknown>[] = [], t: { o: Any; m: Any; p: Plan; goal: Goal }[] = [], a = performance.now(); let t0 = a;
    const rest = async () => { if (performance.now() - t0 > 8) { await breathe(); t0 = performance.now(); } };
    for (const part of parts) {
      const things: Any[] = []; part.scene.updateMatrixWorld(); part.scene.traverse((o: Any) => { if ((o.isMesh || (o.isPoints && !(part.scene as Any).overrideMaterial)) && o.material && o.geometry) things.push(o); });
      for (const o of things) for (const m of [(part.scene as Any).overrideMaterial ?? o.material].flat()) for (const goal of part.both ? [into, this.screenGoal] : [part.screen ? this.screenGoal : into]) {
        if (this.closed) return;
        const p = this.plan(o, m, goal.screen, part.scene as Scene, part.camera);
        for (const side of sides(m)) {
          const [key, spec] = this.spec(p.unit, o, m, side, goal); if (this.pipes.has(key)) continue;
          const made = this.beside(key, spec); made.catch(() => {}); wait.push(made); // (one may fail before all are waited for)
        }
        if (pictures) t.push({ o, m, p, goal });
        await rest();
      }
    }
    // (what the language's own reader says is worth more than "it failed")
    const b = performance.now(); try { await Promise.all(wait); } catch (e) { await this.words(); throw e; }
    const c = performance.now(); for (const { p, m } of t) for (const x of p.unit.w.pictures) { if (this.closed) return; const tex = this.textureOf(x.name, p, m); if (tex && !drawnHere(tex)) { this.picture(tex, x.type); await rest(); } }
    if (pictures) this.took = [b - a, c - b, performance.now() - c].map(Math.round);
  }
  private beside(key: string, spec: Any): Promise<void> {
    this.pipes.set(key, null); this.pending++;
    return this.device.createRenderPipelineAsync(spec).then((x: Any) => { this.pending--; this.onMade(this.pipes.size - this.pending, this.pipes.size); if (!this.pipes.get(key)) this.pipes.set(key, x); }, (e: Any) => { this.pending--; this.pipes.delete(key); throw e; });
  }
  private async words(): Promise<void> {
    for (const u of this.units.values()) for (const m of [u.vs, u.fs]) for (const x of (await m.getCompilationInfo?.())?.messages ?? []) if (x.type === 'error') throw new Error(`${x.message} (line ${x.lineNum} of ${m === u.vs ? 'vertex' : 'fragment'} ${u.id}: ${(m === u.vs ? u.w.vertex : u.w.fragment).split('\n')[x.lineNum - 1]?.slice(0, 160)})`);
  }

  // ---- how a thing is painted

  private plan(o: Any, m: Any, screen: boolean, scene: Scene, camera: Camera): Plan {
    let all = this.plans.get(o); if (!all) this.plans.set(o, all = []);
    const colored = !!o.instanceColor;
    for (let i = 0; i < all.length; i++) { const p = all[i]; if (p.m === m && p.screen === screen && p.colored === colored && p.version === m.version) return p; }
    // three.js writes the shader, for WebGL; nothing is drawn with it here
    const r = this.renderer as Any, was = r.getRenderTarget(), one = Object.create(o, { material: { value: m } });
    r.setRenderTarget(screen ? null : this.small);
    try { r.compile({ traverse: (f: (o: Any) => void) => f(one), traverseVisible: () => {} }, camera, scene.isScene ? scene : NO_SCENE); } finally { r.setRenderTarget(was); }
    const has = r.properties.get(m), unit = this.unit(has.currentProgram, o, has.uniforms);
    const p: Plan = { m, version: m.version, screen, colored, unit, uniforms: has.uniforms, env: has.envMap ?? null, pipes: [], pics: [], seen: [], group: null, drawn: false };
    for (let i = all.length - 1; i >= 0; i--) if (all[i].m === m && all[i].screen === screen && all[i].colored === colored) all.splice(i, 1);
    all.push(p); return p;
  }
  /** WebGL's own picture, tiny while it is not in use */
  small: WebGLRenderTarget | null = null;

  private unit(program: Any, o: Any, uniforms: Uniforms): Unit {
    let u = this.units.get(program); if (u) return u;
    const vs = shaderText(program.vertexShader), fs = shaderText(program.fragmentShader); if (!vs || !fs) throw new Error('a shader nobody heard');
    const flip = Object.keys(uniforms).filter((n) => { const t = uniforms[n]?.value; return drawnHere(t); }); if (drawnHere(o.material?.map)) flip.push('map');
    const w = translate(vs.replace(BONES, `uniform mat4 boneNumbers[${JOINTS}];\nmat4 getBoneMatrix(const in float i) { return boneNumbers[int(i)]; }`), fs, { points: !!o.isPoints, flip: [...new Set(flip)] }), d = this.device;
    const VIS = 3, entries: Any[] = [{ binding: 0, visibility: VIS, buffer: { hasDynamicOffset: true, minBindingSize: w.size } }];
    for (const p of w.pictures) {
      const depth = p.type === 'sampler2DShadow';
      entries.push({ binding: p.binding, visibility: VIS, texture: { sampleType: depth ? 'depth' : 'float', viewDimension: p.type === 'sampler2DArray' ? '2d-array' : p.type === 'samplerCube' ? 'cube' : '2d' } }, { binding: p.binding + 1, visibility: VIS, sampler: { type: depth ? 'comparison' : 'filtering' } });
    }
    const bindLayout = d.createBindGroupLayout({ entries });
    u = { id: this.units.size, w, vs: d.createShaderModule({ code: w.vertex }), fs: d.createShaderModule({ code: w.fragment }), bindLayout, layout: d.createPipelineLayout({ bindGroupLayouts: [bindLayout] }), own: w.uniforms.filter((f) => OBJECT.has(f.name)) };
    for (const n in w.structs) { const f = w.structs[n]; this.structs.set(n, { f, size: f[f.length - 1].offset + 16 }); }
    this.units.set(program, u); return u;
  }

  // ---- the numbers of every corner

  private attribute(o: Any, g: BufferGeometry, name: string): Any {
    if (o.isInstancedMesh) { if (name === 'instanceMatrix') return o.instanceMatrix; if (name === 'instanceColor') return o.instanceColor; }
    return g.getAttribute(name) ?? null;
  }
  private vertices(a: Any): { b: Any; format: string; stride: number } {
    // several to a row, all plain numbers: the row goes over as it lies, once for all of them
    const row = a.isInterleavedBufferAttribute && a.data.array instanceof Float32Array, src = a.isInterleavedBufferAttribute ? a.data : a, key = row ? src : a, had = this.buffers.get(key);
    if (had && had.version === src.version) return had;
    const q = this.device.queue;
    if (had?.straight) {
      const all: Any = src.array, n = all.BYTES_PER_ELEMENT, parts = src.updateRanges as { start: number; count: number }[];
      if (parts?.length) { for (const p of parts) { const s = Math.floor((p.start * n) / 4) * 4, e = Math.min(all.byteLength, Math.ceil(((p.start + p.count) * n) / 4) * 4); if (e > s) q.writeBuffer(had.b, s, all.buffer, all.byteOffset + s, e - s); } src.clearUpdateRanges(); }
      else q.writeBuffer(had.b, 0, even(all));
      had.version = src.version; return had;
    }
    const { data, format, stride } = row ? { data: src.array, format: '', stride: src.stride * 4 } : vertexData(a);
    if (had) { q.writeBuffer(had.b, 0, even(data)); had.version = src.version; return had; }
    const b = this.device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: BUF.VERTEX | BUF.COPY_DST }); q.writeBuffer(b, 0, even(data)); src.clearUpdateRanges?.();
    const made = { b, format, stride, version: src.version, straight: data === src.array }; this.buffers.set(key, made); return made;
  }
  private indices(a: Any): { b: Any; format: string } {
    const had = this.buffers.get(a); if (had && had.version === a.version) return had;
    let data: Any = a.array; if (data.BYTES_PER_ELEMENT === 1) data = Uint16Array.from(data);
    const b = had?.b ?? this.device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: BUF.INDEX | BUF.COPY_DST }); this.device.queue.writeBuffer(b, 0, even(data));
    const made = { b, format: data.BYTES_PER_ELEMENT === 2 ? 'uint16' : 'uint32', stride: 0, version: a.version, straight: false }; this.buffers.set(a, made); return made;
  }
  private spec(u: Unit, o: Any, m: Any, side: number, goal: Goal): [string, Any] {
    const points = !!o.isPoints, g = o.geometry as BufferGeometry, turned = o.matrixWorld.determinant() < 0, count = goal.count;
    const buffers = u.w.attributes.map((x) => {
      const a = this.attribute(o, g, x.name), n = /^mat/.test(x.type) ? 4 : 1; if (!a) return { arrayStride: 0, attributes: [{ shaderLocation: x.location, offset: 0, format: 'float32x4' }] };
      const v = this.vertices(a), inst = points || a.isInstancedBufferAttribute || a.data?.isInstancedInterleavedBuffer, row = !v.format;
      return { arrayStride: v.stride, stepMode: inst ? 'instance' : 'vertex', attributes: Array.from({ length: n }, (_, k) => ({ shaderLocation: x.location + k, offset: row ? a.offset * 4 : k * 16, format: n > 1 ? 'float32x4' : row ? (a.itemSize === 1 ? 'float32' : `float32x${a.itemSize}`) : v.format })) };
    });
    const blend = m.transparent ? blending(m) : undefined, nudge = m.polygonOffset ? { depthBias: m.polygonOffsetUnits, depthBiasSlopeScale: m.polygonOffsetFactor } : {};
    const front = turned ? 'cw' : 'ccw', cull = points || side === DoubleSide ? 'none' : side === BackSide ? 'front' : 'back';
    const key = [u.id, JSON.stringify(buffers), JSON.stringify(blend ?? 0), JSON.stringify(nudge), front, cull, m.depthTest, m.depthWrite, m.alphaToCoverage, m.colorWrite, goal.id].join('|');
    return [key, {
      layout: u.layout, vertex: { module: u.vs, entryPoint: 'vertexMain', buffers }, fragment: { module: u.fs, entryPoint: 'fragmentMain', targets: [{ format: goal.format, blend, writeMask: m.colorWrite ? 15 : 0 }] },
      primitive: { topology: 'triangle-list', cullMode: cull, frontFace: front }, multisample: { count, alphaToCoverageEnabled: count > 1 && !!m.alphaToCoverage },
      ...(goal.depthFormat ? { depthStencil: { format: goal.depthFormat, depthCompare: m.depthTest ? 'less-equal' : 'always', depthWriteEnabled: m.depthTest && m.depthWrite, ...nudge } } : {}),
    }];
  }
  /** null: on its way */
  private pipe(p: Plan, o: Any, m: Any, side: number): Any {
    const turned = o.matrixWorld.determinant() < 0, goal = this.goal.id, look = m.blending | (m.transparent ? 16 : 0) | (m.depthTest ? 32 : 0) | (m.depthWrite ? 64 : 0) | (m.colorWrite ? 128 : 0) | (m.alphaToCoverage ? 256 : 0);
    let key = '';
    for (let i = 0; i < p.pipes.length; i++) { const x = p.pipes[i]; if (x.goal === goal && x.side === side && x.turned === turned && x.look === look && x.g === o.geometry) { key = x.key; break; } }
    if (!key) { key = this.spec(p.unit, o, m, side, this.goal)[0]; if (p.pipes.length > 7) p.pipes.length = 0; p.pipes.push({ goal, side, turned, look, g: o.geometry, key }); }
    const pipe = this.pipes.get(key); if (pipe) return pipe;
    // a thing that comes a blink later beats a frame that does; what was there already never goes missing
    if (pipe === null && !this.now && !p.drawn) return null;
    // (in the lobby and its shadows whatever is new comes a blink later, and nothing waits for it)
    if ((this.calm || goal > 2) && !this.now && !p.drawn) { void this.beside(key, this.spec(p.unit, o, m, side, this.goal)[1]).catch(() => {}); return null; }
    const made = this.device.createRenderPipeline(this.spec(p.unit, o, m, side, this.goal)[1]); this.pipes.set(key, made); if (!this.now) { this.late++; if (this.lateOnes.length < 40) this.lateOnes.push(`${o.name || o.type} ${m.type}${m.defines?.PART !== undefined ? m.defines.PART : ''} ${goal}, ${((performance.now() - this.playFrom) / 1000).toFixed(1)}s`); } return made;
  }

  /** the pictures a shader reads and its numbers, as of this pass; where its numbers begin */
  private seat(p: Plan, o: Any, m: Any, scene: Scene, camera: Camera): number {
    const u = p.unit, w = u.w; let stale = !p.group || p.seen[0] !== this.buf;
    for (let i = 0; i < w.pictures.length; i++) { const t = this.textureOf(w.pictures[i].name, p, m), c = t && (this.own.get(t) ?? this.picture(t, w.pictures[i].type)); if (p.pics[i] !== t || p.seen[i + 1] !== c?.view || p.seen[i + 1 + w.pictures.length] !== c?.sampler) stale = true; }
    if (stale) {
      const entries: Any[] = [{ binding: 0, resource: { buffer: this.buf, offset: 0, size: w.size } }]; p.seen = [this.buf];
      w.pictures.forEach((x, i) => {
        const t = this.textureOf(x.name, p, m); if (!t) throw new Error(`no picture for ${x.name}`); const c = this.own.get(t) ?? this.picture(t, x.type);
        p.pics[i] = t; p.seen[i + 1] = c.view; p.seen[i + 1 + w.pictures.length] = c.sampler; entries.push({ binding: x.binding, resource: c.view }, { binding: x.binding + 1, resource: c.sampler });
      });
      p.group = this.device.createBindGroup({ layout: u.bindLayout, entries });
    }
    // what shares a material shares its numbers, but for the few of its own
    const had = this.seats.get(m), same = had && had.unit === u && had.uniforms === p.uniforms && had.frame === this.frame && had.pass === this.pass_; if (same && !u.own.length) return had.at;
    const at = this.used; this.used += Math.ceil(w.size / ALIGN) * ALIGN; if (this.used > this.numbers.byteLength) throw new Full();
    if (same) { this.bytes.copyWithin(at, had.at, had.at + w.size); for (const f of u.own) this.put(at + f.offset, f, this.value(f.name, p, o, m, scene, camera)); return at; }
    for (const f of w.uniforms) this.put(at + f.offset, f, f.values ?? this.value(f.name, p, o, m, scene, camera));
    if (had) { had.unit = u; had.uniforms = p.uniforms; had.frame = this.frame; had.pass = this.pass_; had.at = at; } else this.seats.set(m, { unit: u, uniforms: p.uniforms, frame: this.frame, pass: this.pass_, at });
    return at;
  }
  private textureOf(name: string, p: Plan, m: Any): Texture | null {
    if (!m.isShaderMaterial) switch (name) { case 'map': return m.map; case 'emissiveMap': return m.emissiveMap; case 'envMap': return p.env; case 'dfgLUT': return this.table(); }
    return p.uniforms[name]?.value ?? null;
  }
  /** a small table every shiny material reads, which three.js only hands out while it draws */
  private lut: Texture | null = null;
  private table(): Texture {
    if (this.lut) return this.lut;
    const r = this.renderer as Any, s = new Scene(), m = new MeshStandardMaterial(), q = new Mesh(new PlaneGeometry(1e-3, 1e-3), m), was = r.getRenderTarget(); q.frustumCulled = false; s.add(q);
    r.setRenderTarget(this.small); r.render(s, new Camera()); r.setRenderTarget(was);
    this.lut = r.properties.get(m).uniforms.dfgLUT.value; q.geometry.dispose(); return this.lut!;
  }

  /** what three.js would have written down for WebGL just before drawing */
  private value(name: string, p: Plan, o: Any, m: Any, scene: Any, camera: Any): Any {
    switch (name) {
      case 'xView': return this.v4.set(this.goal.w, this.goal.h, 0, 0);
      case 'modelMatrix': return o.matrixWorld; case 'projectionMatrix': return camera.projectionMatrix; case 'viewMatrix': return camera.matrixWorldInverse;
      case 'modelViewMatrix': return o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
      case 'normalMatrix': return this.m3.getNormalMatrix(o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld));
      case 'cameraPosition': return this.v.setFromMatrixPosition(camera.matrixWorld);
      case 'isOrthographic': return !!camera.isOrthographicCamera; case 'receiveShadow': return o.receiveShadow;
      case 'toneMappingExposure': return this.renderer.toneMappingExposure;
      case 'bindMatrix': return o.bindMatrix; case 'bindMatrixInverse': return o.bindMatrixInverse; case 'boneNumbers': return o.skeleton.boneMatrices;
      case 'directionalLights': return this.lights(scene, camera).sun; case 'hemisphereLights': return this.lights(scene, camera).sky;
      case 'fogColor': if (m.fog && scene.fog) return scene.fog.color; break; case 'fogNear': if (m.fog && scene.fog) return scene.fog.near; break; case 'fogFar': if (m.fog && scene.fog) return scene.fog.far; break;
    }
    if (!m.isShaderMaterial) switch (name) {
      case 'diffuse': return m.color; case 'opacity': return m.opacity; case 'alphaTest': return m.alphaTest;
      case 'emissive': return this.c.copy(m.emissive).multiplyScalar(m.emissiveIntensity);
      case 'roughness': return m.roughness; case 'metalness': return m.metalness; case 'envMapIntensity': return m.envMapIntensity ?? 1; case 'envMapRotation': return IDENTITY;
      case 'mapTransform': return turned(m.map); case 'emissiveMapTransform': return turned(m.emissiveMap);
    }
    return p.uniforms[name]?.value ?? 0;
  }
  private readonly lit = new WeakMap<Scene, { all: Light[]; frame: number; pass: number; sun: Any[]; sky: Any[] }>();
  private lights(scene: Scene, camera: Camera): { sun: Any[]; sky: Any[] } {
    let l = this.lit.get(scene); if (!l) { const all: Light[] = []; scene.traverse((o: Any) => { if (o.isLight) all.push(o); }); l = { all, frame: -1, pass: 0, sun: [], sky: [] }; this.lit.set(scene, l); for (const x of all as Any[]) (x.isHemisphereLight ? l.sky : l.sun).push({ x, direction: new Vector3(), color: new Color(), skyColor: new Color(), groundColor: new Color() }); }
    if (l.frame === this.frame && l.pass === this.pass_) return l; l.frame = this.frame; l.pass = this.pass_;
    for (const s of l.sun) { s.direction.setFromMatrixPosition(s.x.matrixWorld).sub(this.v.setFromMatrixPosition(s.x.target.matrixWorld)).transformDirection(camera.matrixWorldInverse); s.color.copy(s.x.color).multiplyScalar(s.x.intensity); }
    for (const s of l.sky) { s.direction.setFromMatrixPosition(s.x.matrixWorld).transformDirection(camera.matrixWorldInverse); s.skyColor.copy(s.x.color).multiplyScalar(s.x.intensity); s.groundColor.copy(s.x.groundColor).multiplyScalar(s.x.intensity); }
    return l;
  }
  private way(f: Field): Way {
    const S = this.structs.get(f.type), n = /vec(\d)/.exec(f.type)?.[1], mat = /^mat(\d)/.exec(f.type)?.[1];
    return f.way = { whole: /^(i|b|u)vec|^(int|bool|uint)$/.test(f.type), wide: n ? +n : 1, mat: mat ? +mat : 0, parts: S?.f ?? null, size: S?.size ?? 0 };
  }
  /** Runs for every number of every thing, thousands of times a frame: nothing in here may leave anything behind for the browser to clean up. */
  private put(at: number, f: Field, v: Any): void {
    const { whole, wide, mat, parts, size } = f.way ?? this.way(f), k = at / 4, to: Any = whole ? this.i32 : this.f32;
    if (parts) { if (v) for (let i = 0; i < v.length && i < (f.count || 1); i++) for (let y = 0; y < parts.length; y++) this.put(at + i * size + parts[y].offset, parts[y], v[i][parts[y].name]); return; }
    if (mat) { const e = v.elements ?? v; if (!e?.length) return;
      if (mat === 4) { const n = Math.min(e.length, 16 * (f.count || 1)); for (let i = 0; i < n; i++) to[k + i] = e[i]; return; }
      for (let c = 0; c < mat; c++) for (let r = 0; r < mat; r++) to[k + c * 4 + r] = e[c * mat + r]; return; }
    if (!f.count) { one(to, k, wide, v); return; }
    if (typeof v[0] === 'number') { for (let i = 0; i < f.count; i++) for (let c = 0; c < wide; c++) to[k + i * 4 + c] = v[i * wide + c]; } else for (let i = 0; i < Math.min(f.count, v.length); i++) one(to, k + i * 4, wide, v[i]);
  }
  private readonly structs = new Map<string, { f: Field[]; size: number }>();

  // ---- pictures, copied once from where WebGL has them

  private picture(t: Texture, type: string): Copy {
    const had = this.pictures.get(t);
    if (had && had.version === t.version) {
      if (had.sharp !== t.anisotropy && had.desc) { had.sharp = t.anisotropy; had.sampler = this.device.createSampler({ ...had.desc, ...(had.desc.maxAnisotropy !== undefined ? { maxAnisotropy: Math.min(16, t.anisotropy) } : {}) }); }
      return had;
    }
    // one that never was WebGL's: it comes as it was read from its file, every size of it
    const raw = rawLevels.get(t);
    if (raw) {
      const { width: size, depth: layers } = t.image as Any, to = this.array(size, layers, raw.length, t.anisotropy);
      raw.forEach((from, l) => { const w = size >> l; for (let z = 0; z < layers; z += 4) { const n = Math.min(4, layers - z); to.put(l, 0, z, w, w, n, from, z * w * w * 4); } });
      to.done(t); rawLevels.delete(t); return this.pictures.get(t)!;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext, d = this.device, p = (this.renderer as Any).properties.get(t);
    if (!t.isRenderTargetTexture && !(t as Any).isDepthTexture) this.renderer.initTexture(t);
    if (!p.__webglTexture) throw new Error(`a picture WebGL never had (${t.name || type})`);
    const kind = type === 'sampler2DArray' ? gl.TEXTURE_2D_ARRAY : type === 'samplerCube' ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, im = t.image as Any, first = Array.isArray(im) ? im[0] : im;
    const w = first.width ?? first.image?.width, h = first.height ?? first.image?.height, deep = type === 'sampler2DArray' ? first.depth : type === 'samplerCube' ? 6 : 1;
    gl.getExtension('EXT_color_buffer_float'); const af = gl.getExtension('EXT_texture_filter_anisotropic');
    this.renderer.state.bindTexture(kind, p.__webglTexture);
    const get = (n: number) => gl.getTexParameter(kind, n), wrap = (n: number) => ({ [gl.REPEAT]: 'repeat', [gl.MIRRORED_REPEAT]: 'mirror-repeat', [gl.CLAMP_TO_EDGE]: 'clamp-to-edge' })[get(n) as number]!;
    const min = get(gl.TEXTURE_MIN_FILTER) as number, mips = min >= 0x2700, minF = min & 1 ? 'linear' : 'nearest', mipF = min === gl.LINEAR_MIPMAP_LINEAR || min === gl.NEAREST_MIPMAP_LINEAR ? 'linear' : 'nearest';
    const mag = get(gl.TEXTURE_MAG_FILTER) === gl.LINEAR ? 'linear' : 'nearest', sharp = af ? Math.max(1, get(af.TEXTURE_MAX_ANISOTROPY_EXT) as number) : 1;
    let tex: Any, sampler: Any, desc: Any = null;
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
      desc = { minFilter: minF, magFilter: mag, mipmapFilter: mipF, addressModeU: cube ? 'clamp-to-edge' : wrap(gl.TEXTURE_WRAP_S), addressModeV: cube ? 'clamp-to-edge' : wrap(gl.TEXTURE_WRAP_T), lodMaxClamp: levels - 1, ...(minF === 'linear' && mag === 'linear' && mipF === 'linear' ? { maxAnisotropy: Math.min(16, sharp) } : {}) }; sampler = d.createSampler(desc);
    }
    const made = { view: tex.createView({ dimension: type === 'sampler2DArray' ? '2d-array' : type === 'samplerCube' ? 'cube' : '2d' }), sampler, version: t.version, sharp: t.anisotropy, desc }; this.pictures.set(t, made); return made;
  }
  /**
   * The sun's shadows, drawn here, on a phone where WebGL never had them: what `scene` holds, as the sun sees it, over what is
   * there unless it is the first. Upside down, as WebGL keeps its pictures, because that is how the shaders read them.
   */
  sun(target: WebGLRenderTarget, scene: Scene, camera: Camera, first: boolean): void {
    const t = target.depthTexture! as Any, d = this.device, w = target.width, h = target.height, cam = camera.clone(), e = cam.projectionMatrix.elements;
    for (let i = 1; i < 16; i += 4) e[i] = -e[i]; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (first || !this.sunMap) this.sunMap = d.createTexture({ size: [w, h], format: 'depth16unorm', usage: IMG.READ | IMG.DRAW });
    // (the colour goes nowhere: a way of painting has to have one on every phone)
    const view = this.sunMap.createView(), spare = d.createTexture({ size: [w, h], format: 'r8unorm', usage: IMG.DRAW });
    this.whole(() => {
      this.begin(true); this.goal = { id: 5, color: null, resolve: undefined, depth: view, count: 1, format: 'r8unorm', depthFormat: 'depth16unorm', w, h, screen: false }; this.pass_++;
      const on = this.on; on.pipe = on.group = on.index = null; on.at = -1; on.rows.length = 0;
      const q = this.enc.beginRenderPass({ colorAttachments: [{ view: spare.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: first ? 'clear' : 'load', depthStoreOp: 'store' } });
      this.gather(scene, cam); this.items(q, this.opaque, scene, cam); this.items(q, this.clear, scene, cam); q.end();
    });
    spare.destroy(); this.now = false;
    this.pictures.set(t, { view, sampler: d.createSampler({ compare: 'less-equal', minFilter: 'linear', magFilter: 'linear' }), version: t.version, sharp: t.anisotropy, desc: null });
  }
  private sunMap: Any = null;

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

  /** The sharp walls: too big to copy back in one go, so they come in pieces beside WebGL's own. */
  array(size: number, layers: number, levels: number, sharp: number): { put(level: number, y: number, z: number, w: number, rows: number, deep: number, from: Uint8Array, at: number): void; done(t: Texture): void } {
    const d = this.device, texture = d.createTexture({ size: [size, size, layers], mipLevelCount: levels, format: PICTURE, usage: IMG.READ | IMG.COPY_DST });
    return {
      put: (mipLevel, y, z, w, rows, deep, from, at) => { if (!this.closed) d.queue.writeTexture({ texture, mipLevel, origin: [0, y, z] }, from, { offset: at, bytesPerRow: w * 4, rowsPerImage: rows }, [w, rows, deep]); },
      done: (t) => {
        const desc = { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', lodMaxClamp: levels - 1, maxAnisotropy: Math.min(16, Math.max(1, sharp)) };
        t.anisotropy = Math.max(1, sharp); this.pictures.set(t, { view: texture.createView({ dimension: '2d-array' }), sampler: d.createSampler(desc), version: t.version, sharp: t.anisotropy, desc });
      },
    };
  }

  // ---- a picture

  private item(o: Any, g: BufferGeometry, m: Any, group: Any, z: number): void {
    const i = this.pool[this.pooled] ??= { o, g, m, group, z }; this.pooled++; i.o = o; i.g = g; i.m = m; i.group = group; i.z = z; (m.transparent ? this.clear : this.opaque).push(i);
  }
  /** what is in view, sorted as three.js sorts it */
  private gather(scene: Any, camera: Any): void {
    this.opaque.length = this.clear.length = 0; this.pooled = 0;
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld(); if (!camera.parent && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv);
    const all = scene.overrideMaterial, v = this.v4;
    const walk = (o: Any): void => {
      if (!o.visible) return;
      if ((o.isMesh || o.isPoints) && (!o.frustumCulled || this.frustum.intersectsObject(o))) {
        const g = o.geometry as BufferGeometry;
        if (o.boundingSphere !== undefined) { if (!o.boundingSphere) o.computeBoundingSphere(); v.copy(o.boundingSphere.center); } else { if (!g.boundingSphere) g.computeBoundingSphere(); v.copy(g.boundingSphere!.center as Any); }
        const z = v.applyMatrix4(o.matrixWorld).applyMatrix4(this.pv).z;
        if (o.isSkinnedMesh && this.posed.get(o.skeleton) !== this.frame) { this.posed.set(o.skeleton, this.frame); o.skeleton.update(); }
        if (all) { if (o.isMesh) this.item(o, g, all, null, z); } // (points painted flat have no size)
        else if (Array.isArray(o.material)) for (const group of g.groups) { const m = o.material[group.materialIndex!]; if (m?.visible) this.item(o, g, m, group, z); }
        else if (o.material.visible) this.item(o, g, o.material, null, z);
      }
      const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i]);
    };
    walk(scene);
    this.opaque.sort((a, b) => a.o.renderOrder - b.o.renderOrder || a.m.id - b.m.id || a.z - b.z || a.o.id - b.o.id);
    this.clear.sort((a, b) => a.o.renderOrder - b.o.renderOrder || b.z - a.z || a.o.id - b.o.id);
  }
  private readonly posed = new WeakMap<object, number>();
  private items(q: Any, list: Item[], scene: Any, camera: Camera): void {
    for (const { o, g, m, group } of list) {
      let from = g.drawRange.start, to = Math.min(g.drawRange.count === Infinity ? 1e9 : from + g.drawRange.count, g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0));
      if (group) { from = Math.max(from, group.start); to = Math.min(to, group.start + group.count); }
      const inst = o.isInstancedMesh ? o.count : (g as Any).isInstancedBufferGeometry ? Math.min((g as Any).instanceCount, 1e6) : 1; if (to <= from || !inst) continue;
      o.onBeforeRender(this.face, scene, camera, g, m, group);
      const p = this.plan(o, m, this.goal.screen, scene, camera), at = this.seat(p, o, m, scene, camera);
      for (const side of sides(m)) {
        const pipe = this.pipe(p, o, m, side); if (!pipe) continue; p.drawn = true;
        // (every word to the chip crosses over to another process on an iPhone: what is set already isn't said again)
        if (pipe !== this.on.pipe) { q.setPipeline(pipe); this.on.pipe = pipe; }
        if (p.group !== this.on.group || at !== this.on.at) { this.at[0] = at; q.setBindGroup(0, p.group, this.at); this.on.group = p.group; this.on.at = at; }
        const w = p.unit.w.attributes; for (let i = 0; i < w.length; i++) { const a = this.attribute(o, g, w[i].name), b = a ? this.vertices(a).b : this.nothing; if (b !== this.on.rows[i]) { q.setVertexBuffer(i, b); this.on.rows[i] = b; } }
        if (o.isPoints) q.draw(6, to - from, 0, from); else if (g.index) { const ix = this.indices(g.index); if (ix.b !== this.on.index) { q.setIndexBuffer(ix.b, ix.format); this.on.index = ix.b; } q.drawIndexed(to - from, inst, from); } else q.draw(to - from, inst, from);
        this.draws++; this.triangles += o.isPoints ? (to - from) * 2 : ((to - from) / 3) * inst;
      }
    }
  }
  private readonly at = [0];
  /** what this pass has set so far */
  private readonly on = { pipe: null as Any, group: null as Any, at: -1, rows: [] as Any[], index: null as Any };
  private wipe(q: Any): void {
    const g = this.goal, key = `${g.format}|${g.count}`; let p = this.wipes.get(key);
    if (!p) {
      // the gun is drawn over the world with the depth emptied in between: a pass can't do that halfway, so a triangle does
      const m = this.device.createShaderModule({ code: '@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u), 1.0, 1.0); }\n@fragment fn f() -> @location(0) vec4f { return vec4f(0.0); }' });
      p = this.device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'v' }, fragment: { module: m, entryPoint: 'f', targets: [{ format: g.format, writeMask: 0 }] }, depthStencil: { format: g.depthFormat, depthCompare: 'always', depthWriteEnabled: true }, multisample: { count: g.count } }); this.wipes.set(key, p);
    }
    q.setPipeline(p); this.on.pipe = p; q.draw(3);
  }

  /** One frame, or something drawn apart from it: begin, any number of passes, end. */
  begin(now = false): void { this.enc = this.device.createCommandEncoder(); this.frame++; this.pass_ = 0; this.used = 0; this.now = now; }
  /** back: the colour it is emptied to first, or null to draw over what is there. view: where the picture goes, scissor: what may change (both from the bottom left, as WebGL counts). */
  pass(goal: Goal, back: readonly number[] | null, parts: (Part | null)[], view?: Rect, scissor = view): void {
    this.goal = goal; const on = this.on; on.pipe = on.group = on.index = null; on.at = -1; on.rows.length = 0;
    const load = back ? 'clear' : 'load', q = this.enc.beginRenderPass({
      colorAttachments: [{ view: goal.color, resolveTarget: goal.resolve, clearValue: back ?? [0, 0, 0, 1], loadOp: load, storeOp: goal.resolve ? 'discard' : 'store' }],
      ...(goal.depth ? { depthStencilAttachment: { view: goal.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } } : {}),
    });
    if (view) q.setViewport(view.x, goal.h - view.y - view.h, view.w, view.h, 0, 1);
    if (scissor) q.setScissorRect(scissor.x, goal.h - scissor.y - scissor.h, scissor.w, scissor.h);
    for (const p of parts) {
      if (!p) continue;
      this.pass_++; if (p.over) this.wipe(q);
      this.gather(p.scene, p.camera); this.items(q, this.opaque, p.scene, p.camera); this.items(q, this.clear, p.scene, p.camera);
    }
    q.end();
  }
  end(): void {
    const d = this.device; if (this.used) d.queue.writeBuffer(this.buf, 0, this.numbers, 0, this.used); d.queue.submit([this.enc.finish()]); this.enc = null;
    if (this.trouble) throw new Error(this.trouble);
  }
  /** Runs `draw` (a begin and all its passes), again with more room if its numbers didn't fit. */
  whole(draw: () => void): void {
    for (;;) try { this.draws = this.triangles = 0; draw(); this.end(); return; } catch (e) {
      if (!(e instanceof Full)) throw e;
      this.numbers = new ArrayBuffer(this.numbers.byteLength * 2); this.bytes = new Uint8Array(this.numbers); this.f32 = new Float32Array(this.numbers); this.i32 = new Int32Array(this.numbers);
      this.buf = this.device.createBuffer({ size: this.numbers.byteLength, usage: BUF.UNIFORM | BUF.COPY_DST });
    }
  }
  /** draws into one of three.js's small pictures */
  paint(rt: WebGLRenderTarget, scene: Object3D, camera: Camera): void { this.whole(() => { this.begin(); this.pass(this.goalOf(rt), [0, 0, 0, 0], [{ scene, camera }]); }); }
  /** What is on the screen, read back from the top down (tests): `draw` draws it into the goal it is given. */
  async read(draw: (screen: Goal) => void): Promise<Uint8Array> {
    const d = this.device, { w, h } = this.screenGoal, row = Math.ceil((w * 4) / 256) * 256, out = d.createTexture({ size: [w, h], format: this.screenFormat, usage: IMG.DRAW | IMG.COPY_SRC }), buf = d.createBuffer({ size: row * h, usage: BUF.COPY_DST | BUF.MAP_READ });
    const goal = { ...this.screenGoal, color: out.createView(), depth: this.screenDepth }; draw(goal);
    const enc = d.createCommandEncoder(); enc.copyTextureToBuffer({ texture: out }, { buffer: buf, bytesPerRow: row }, [w, h]); d.queue.submit([enc.finish()]);
    await buf.mapAsync(1); const p = new Uint8Array(buf.getMappedRange()), o = new Uint8Array(w * h * 4), bgr = /^bgra/.test(this.screenFormat); for (let y = 0; y < h; y++) o.set(p.subarray(y * row, y * row + w * 4), y * w * 4);
    if (bgr) for (let i = 0; i < o.length; i += 4) { const r = o[i]; o[i] = o[i + 2]; o[i + 2] = r; }
    buf.destroy(); out.destroy(); return o;
  }
  done(): Promise<unknown> { return this.device.queue.onSubmittedWorkDone(); }
}

/** more numbers than there is room for */
class Full extends Error {}
const NO_SCENE = new Scene();
/** a flat picture that something is drawn into, not one that was loaded */
const drawnHere = (t: Any): boolean => !!t?.isRenderTargetTexture && !t.isCubeTexture && !t.isDepthTexture;
const BOTH = [BackSide, 0], ONE: number[][] = [[0], [1], [2]];
const sides = (m: Any): number[] => (m.transparent && m.side === DoubleSide && m.forceSinglePass === false ? BOTH : ONE[m.side]);
const turned = (t: Any): Any => { if (!t) return IDENTITY; if (t.matrixAutoUpdate) t.updateMatrix(); return t.matrix; };
/** as many bytes as the chip takes at a time: always four */
const even = (a: Any): Any => { if (!(a.byteLength & 3)) return a; const x = new Uint8Array((a.byteLength + 3) & ~3); x.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return x; };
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
