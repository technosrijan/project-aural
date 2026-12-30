import { type Frame, GUN_EYE, H, LAYERS, type Part, rounds, type Scene, SHADOW, SKY, STRIDE, TEX, W } from './scene';

/**
 * The same scene through WebGPU, written by hand (no three.js), so what is timed is the chip and the browser. One pass
 * draws the world and the gun and joins the four samples up at its end; `keep` decides whether the samples themselves are
 * thrown away there ('discard', so they never have to leave the chip) or written out to memory as well ('store').
 */
// (this TypeScript has no types for WebGPU yet, and the page isn't worth a package for them)
type GPUCanvasContext = any;
type GPURenderPipeline = any;
type GPUBuffer = any;
type GPUBindGroup = any;
type GPUTextureView = any;
type GPUDevice = any;
type GPUAdapter = any;
type GPURenderPassEncoder = any;
type GPUVertexState = any;

export type Samples = 'none' | 'discard' | 'store';

// the numbers WebGPU gives these by name (not every TypeScript knows the names)
const BUF = { COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64 }, IMG = { COPY_DST: 2, READ: 4, DRAW: 16 }, STAGE = { VERTEX: 1, FRAGMENT: 2 };

const SHADER = /* wgsl */ `
struct Eye { view: mat4x4f, shadow: mat4x4f, eye: vec3f, gun: f32, sun: vec3f, load: i32 }
struct Place { at: mat4x4f, tint: vec4f }
@group(0) @binding(0) var<uniform> E: Eye;
@group(0) @binding(1) var tex: texture_2d_array<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var shTex: texture_depth_2d;
@group(0) @binding(4) var shSmp: sampler_comparison;
@group(1) @binding(0) var<uniform> P: Place;
struct V { @builtin(position) at: vec4f, @location(0) pos: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) sh: vec3f, @location(4) ao: f32, @location(5) @interpolate(flat) layer: i32 }
@vertex fn vert(@location(0) aPos: vec3f, @location(1) aUv: vec2f, @location(2) aN: vec4f, @location(3) aInfo: vec4f) -> V {
  var o: V; let p = P.at * vec4f(aPos, 1.0);
  o.pos = p.xyz; o.n = (P.at * vec4f(aN.xyz, 0.0)).xyz; o.uv = aUv; o.layer = i32(floor(aInfo.x * 255.0 + 0.5)); o.ao = aInfo.y;
  let s = E.shadow * vec4f(p.xyz + o.n * 0.05, 1.0); o.sh = vec3f(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5, s.z);
  o.at = E.view * p; return o;
}
fn sunlit(sh: vec3f) -> f32 {
  if (E.gun > 0.5) { return 1.0; }
  let z = sh.z - 0.0008; let e = 1.5 / ${SHADOW}.0; let c = sh.xy;
  return (textureSampleCompareLevel(shTex, shSmp, c, z) * 2.0 + textureSampleCompareLevel(shTex, shSmp, c + vec2f(e, 0.0), z) + textureSampleCompareLevel(shTex, shSmp, c - vec2f(e, 0.0), z)
    + textureSampleCompareLevel(shTex, shSmp, c + vec2f(0.0, e), z) + textureSampleCompareLevel(shTex, shSmp, c - vec2f(0.0, e), z)) / 6.0;
}
fn lit(i: V, col: vec3f, N: vec3f, lo: f32) -> vec3f {
  let sun = sunlit(i.sh); let ndl = dot(N, E.sun);
  let light = vec3f(2.1, 1.8, 1.4) * max(ndl * (1.0 - lo) + lo, 0.0) * sun + mix(vec3f(0.16, 0.14, 0.12), vec3f(0.3, 0.4, 0.62), N.y * 0.5 + 0.5) * (0.4 + 0.6 * i.ao);
  var v = clamp(col, vec3f(0.05), vec3f(0.95));
  ${rounds('E.load')}
  let far = length(i.pos - E.eye);
  return mix(col * light + (v - 0.5) * 0.0004, vec3f(${SKY.join(', ')}), smoothstep(14.0, 80.0, far) * 0.85);
}
@fragment fn solid(i: V) -> @location(0) vec4f {
  let dx = dpdx(i.pos); let dy = dpdy(i.pos); let N = normalize(i.n); let A = abs(N); var uv = i.pos.xy; var gx = dx.xy; var gy = dy.xy;
  if (A.y > 0.6) { uv = i.pos.xz; gx = dx.xz; gy = dy.xz; } else if (A.x > 0.6) { uv = i.pos.zy; gx = dx.zy; gy = dy.zy; }
  var k = 0.4; if (E.gun > 0.5) { k = 4.0; }
  var col = textureSampleGrad(tex, smp, uv * k, i.layer, gx * k, gy * k).rgb;
  col *= 0.6 + 0.8 * textureSampleGrad(tex, smp, uv * k * 4.7, i.layer, gx * k * 4.7, gy * k * 4.7).a;
  col *= 0.8 + 0.4 * textureSampleGrad(tex, smp, uv * 0.045, 0, gx * 0.045, gy * 0.045).a;
  return vec4f(lit(i, col * P.tint.rgb, N, 0.0), 1.0);
}
@fragment fn leaf(i: V) -> @location(0) vec4f {
  let t = textureSample(tex, smp, i.uv, i.layer); let cut = clamp((t.a - 0.5) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0);
  if (cut < 0.02) { discard; }
  return vec4f(lit(i, t.rgb * P.tint.rgb, normalize(i.n), 0.4), cut);
}
@fragment fn dark(i: V) { if (textureSample(tex, smp, i.uv, i.layer).a < 0.5) { discard; } }
`;
const COPY = /* wgsl */ `
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> M: vec4f;
struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vert(@builtin(vertex_index) i: u32) -> V { var o: V; let p = vec2f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u)); o.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); o.at = vec4f(p, 0.0, 1.0); return o; }
fn at(uv: vec2f) -> vec3f { return textureSampleLevel(pic, smp, uv, 0.0).rgb; }
@fragment fn frag(i: V) -> @location(0) vec4f {
  let e = vec2f(1.0 / ${W}.0, 1.0 / ${H}.0); var c = at(i.uv);
  let a = at(i.uv + vec2f(0.0, e.y)); let b = at(i.uv - vec2f(0.0, e.y)); let l = at(i.uv - vec2f(e.x, 0.0)); let r = at(i.uv + vec2f(e.x, 0.0));
  c = clamp(c + 0.5 * (c - (a + b + l + r) * 0.25), min(c, min(min(a, b), min(l, r))), max(c, max(max(a, b), max(l, r))));
  let q = i.uv * 2.0 - 1.0; c *= 1.0 - 0.12 * dot(q, q);
  c = c / (1.0 + c * 0.35);
  if (M.x >= 0.0 && abs(i.at.x - M.x) < 4.0 && i.at.y < ${H / 2}.0) { return vec4f(1.0); }
  return vec4f(mix(c * 12.92, 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), c)), 1.0);
}`;

const EYE = 256, SLOT = 256;

export class GpuDraw {
  /** what went wrong, if anything did */
  trouble = '';
  /** the samples' picture is one that lives on the chip only, where the browser has those */
  onChipOnly = false;
  private readonly ctx: GPUCanvasContext;
  private readonly pipes: Record<string, GPURenderPipeline> = {};
  private readonly copy: GPURenderPipeline;
  private readonly copyModule: any;
  private readonly markBuf: GPUBuffer;
  private readonly vb: GPUBuffer;
  private readonly ib: GPUBuffer;
  private readonly eyes: GPUBuffer;
  private readonly slots: GPUBuffer;
  private readonly eyeBind: GPUBindGroup[];
  private readonly slotBind: GPUBindGroup;
  private readonly copyBind: GPUBindGroup;
  private readonly pic: GPUTextureView;
  private readonly depth1: GPUTextureView;
  /** the samples, colour and depth: thrown away at the end of the pass, or kept */
  private readonly gone: [GPUTextureView, GPUTextureView];
  private readonly kept: [GPUTextureView, GPUTextureView];
  private marked = -1;
  private readonly eyeData = new ArrayBuffer(EYE * 2);
  private readonly slotData: Float32Array<ArrayBuffer>;

  static async make(canvas: HTMLCanvasElement, scene: Scene, mips: Uint8Array<ArrayBuffer>[], first: Frame): Promise<GpuDraw> {
    const nav = (navigator as any).gpu;
    if (!nav) throw new Error('no WebGPU');
    const adapter = await nav.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('no WebGPU chip');
    const device = await adapter.requestDevice();
    // a picture that never leaves the chip, where the browser has those; an ordinary one, thrown away, where that fails
    const onChip = (globalThis as { GPUTextureUsage?: { TRANSIENT_ATTACHMENT?: number } }).GPUTextureUsage?.TRANSIENT_ATTACHMENT ?? 0;
    for (const flag of onChip ? [onChip, 0] : [0]) {
      device.pushErrorScope('validation');
      const g = new GpuDraw(device, adapter, canvas, scene, mips, first, flag); g.draw(first, 'discard');
      const e = await device.popErrorScope(); if (e && flag) continue;
      if (e) throw new Error(`WebGPU: ${e.message}`);
      await device.queue.onSubmittedWorkDone();
      return g;
    }
    throw new Error('WebGPU');
  }

  private constructor(readonly device: GPUDevice, readonly adapter: GPUAdapter, readonly canvas: HTMLCanvasElement, private readonly scene: Scene, mips: Uint8Array<ArrayBuffer>[], first: Frame, onChip: number) {
    const d = device;
    device.addEventListener('uncapturederror', (e: any) => { this.trouble ||= e.error.message; });
    void device.lost.then((i: any) => { this.trouble ||= `the chip was taken away: ${i.message || i.reason}`; });
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext('webgpu' as any);
    const screen = (navigator as any).gpu.getPreferredCanvasFormat(); this.ctx.configure({ device, format: screen, alphaMode: 'opaque' });

    const fill = (data: ArrayBuffer | Uint32Array<ArrayBuffer>, usage: number) => { const b = d.createBuffer({ size: data.byteLength, usage: usage | BUF.COPY_DST }); d.queue.writeBuffer(b, 0, data); return b; };
    this.vb = fill(scene.vertices, BUF.VERTEX); this.ib = fill(scene.indices as Uint32Array<ArrayBuffer>, BUF.INDEX);
    this.slotData = new Float32Array((scene.parts.length * SLOT) / 4);
    this.eyes = d.createBuffer({ size: EYE * 3, usage: BUF.UNIFORM | BUF.COPY_DST });
    this.slots = d.createBuffer({ size: scene.parts.length * SLOT, usage: BUF.UNIFORM | BUF.COPY_DST });

    const tex = d.createTexture({ size: [TEX, TEX, LAYERS], mipLevelCount: mips.length, format: 'rgba8unorm-srgb', usage: IMG.READ | IMG.COPY_DST });
    mips.forEach((m, i) => d.queue.writeTexture({ texture: tex, mipLevel: i }, m, { bytesPerRow: (TEX >> i) * 4, rowsPerImage: TEX >> i }, [TEX >> i, TEX >> i, LAYERS]));
    const smp = d.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
    const shadow = d.createTexture({ size: [SHADOW, SHADOW], format: 'depth32float', usage: IMG.READ | IMG.DRAW });
    const blank = d.createTexture({ size: [1, 1], format: 'depth32float', usage: IMG.READ | IMG.DRAW });
    const shSmp = d.createSampler({ compare: 'less-equal', minFilter: 'linear', magFilter: 'linear' });

    const both = STAGE.VERTEX | STAGE.FRAGMENT, F = STAGE.FRAGMENT;
    const g0 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: both, buffer: {} }, { binding: 1, visibility: F, texture: { viewDimension: '2d-array' } }, { binding: 2, visibility: F, sampler: {} }, { binding: 3, visibility: F, texture: { sampleType: 'depth' } }, { binding: 4, visibility: F, sampler: { type: 'comparison' } }] });
    const g1 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: both, buffer: { hasDynamicOffset: true, minBindingSize: 80 } }] });
    this.eyeBind = [0, 1, 2].map((i) => d.createBindGroup({ layout: g0, entries: [{ binding: 0, resource: { buffer: this.eyes, offset: i * EYE, size: 160 } }, { binding: 1, resource: tex.createView({ dimension: '2d-array' }) }, { binding: 2, resource: smp }, { binding: 3, resource: (i === 2 ? blank : shadow).createView() }, { binding: 4, resource: shSmp }] }));
    this.slotBind = d.createBindGroup({ layout: g1, entries: [{ binding: 0, resource: { buffer: this.slots, size: 80 } }] });

    const module = d.createShaderModule({ code: SHADER }), layout = d.createPipelineLayout({ bindGroupLayouts: [g0, g1] });
    const vertex: GPUVertexState = { module, entryPoint: 'vert', buffers: [{ arrayStride: STRIDE, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x2' }, { shaderLocation: 2, offset: 20, format: 'snorm8x4' }, { shaderLocation: 3, offset: 24, format: 'unorm8x4' }] }] };
    for (const count of [1, 4]) for (const kind of ['solid', 'leaf']) this.pipes[kind + count] = d.createRenderPipeline({
      layout, vertex, fragment: { module, entryPoint: kind, targets: [{ format: 'rgba8unorm-srgb' }] }, primitive: { cullMode: kind === 'leaf' ? 'none' : 'back' },
      depthStencil: { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true }, multisample: { count, alphaToCoverageEnabled: kind === 'leaf' && count > 1 },
    });
    const dark = (leaf: boolean) => d.createRenderPipeline({ layout, vertex, ...(leaf ? { fragment: { module, entryPoint: 'dark', targets: [] } } : {}), depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true, depthBias: 2, depthBiasSlopeScale: 1.5 } });
    const cm = d.createShaderModule({ code: COPY });
    this.copyModule = cm; this.copy = d.createRenderPipeline({ layout: 'auto', vertex: { module: cm, entryPoint: 'vert' }, fragment: { module: cm, entryPoint: 'frag', targets: [{ format: screen }] } });

    const A = IMG.DRAW;
    const make = (format: string, sampleCount: number, usage: number) => d.createTexture({ size: [W, H], format, sampleCount, usage }).createView();
    const pic = d.createTexture({ size: [W, H], format: 'rgba8unorm-srgb', usage: A | IMG.READ });
    this.onChipOnly = !!onChip; const passing = A | onChip;
    this.pic = pic.createView(); this.depth1 = make('depth24plus', 1, passing);
    this.gone = [make('rgba8unorm-srgb', 4, passing), make('depth24plus', 4, passing)];
    this.kept = [make('rgba8unorm-srgb', 4, A), make('depth24plus', 4, A)];
    this.markBuf = d.createBuffer({ size: 16, usage: BUF.UNIFORM | BUF.COPY_DST }); d.queue.writeBuffer(this.markBuf, 0, new Float32Array([-1, 0, 0, 0]));
    this.copyBind = d.createBindGroup({ layout: this.copy.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.pic }, { binding: 1, resource: d.createSampler({ minFilter: 'linear', magFilter: 'linear' }) }, { binding: 2, resource: { buffer: this.markBuf } }] });

    // the sun's shadows, once: nothing that casts one moves
    this.fillSlots(first); this.writeEye(2, first.shadow, first, 0);
    d.queue.writeBuffer(this.eyes, EYE * 2, this.eyeData, 0, 160);
    const enc = d.createCommandEncoder();
    enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: blank.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }).end();
    const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadow.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    this.start(p, 2); for (const leaf of [false, true]) this.parts(p, dark(leaf), (q) => q.shadow && q.leaf === leaf);
    p.end(); d.queue.submit([enc.finish()]);
  }

  /** (into the front of eyeData for 2, its own place for the others) */
  private writeEye(i: number, view: Float32Array, f: Frame, gun: number): void {
    const at = i === 2 ? 0 : i * EYE, a = new Float32Array(this.eyeData, at, 40);
    a.set(view, 0); a.set(f.shadow, 16); a.set(gun ? GUN_EYE : f.eye, 32); a[35] = gun; a.set(f.sun, 36); new Int32Array(this.eyeData, at, 40)[39] = f.load;
  }
  private fillSlots(f: Frame): void {
    this.scene.parts.forEach((q, i) => { const o = (i * SLOT) / 4; this.slotData.set(f.places[q.who], o); this.slotData.set(q.tint, o + 16); });
    this.device.queue.writeBuffer(this.slots, 0, this.slotData);
  }
  private start(p: GPURenderPassEncoder, eye: number): void { p.setVertexBuffer(0, this.vb); p.setIndexBuffer(this.ib, 'uint32'); p.setBindGroup(0, this.eyeBind[eye]); }
  private parts(p: GPURenderPassEncoder, pipe: GPURenderPipeline, want: (q: Part) => boolean): void {
    p.setPipeline(pipe);
    this.scene.parts.forEach((q, i) => { if (want(q)) { p.setBindGroup(1, this.slotBind, [i * SLOT]); p.drawIndexed(q.count, 1, q.first); } });
  }

  draw(f: Frame, samples: Samples, mark = -1): void {
    if (mark !== this.marked) { this.marked = mark; this.device.queue.writeBuffer(this.markBuf, 0, new Float32Array([mark, 0, 0, 0])); }
    const d = this.device, n = samples === 'none' ? 1 : 4, [color, depth] = samples === 'discard' ? this.gone : this.kept, end = samples === 'store' ? 'store' : 'discard';
    this.fillSlots(f); this.writeEye(0, f.view, f, 0); this.writeEye(1, f.gunView, f, 1); d.queue.writeBuffer(this.eyes, 0, this.eyeData);
    const enc = d.createCommandEncoder(), clearValue = [...SKY, 1];
    const p = enc.beginRenderPass({
      colorAttachments: [n === 1 ? { view: this.pic, clearValue, loadOp: 'clear', storeOp: 'store' } : { view: color, resolveTarget: this.pic, clearValue, loadOp: 'clear', storeOp: end }],
      depthStencilAttachment: { view: n === 1 ? this.depth1 : depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: end },
    });
    // a pass can't clear its depth halfway as the game does for the gun, so the gun gets the nearest tenth of it to itself
    p.setViewport(0, 0, W, H, 0.1, 1); this.start(p, 0);
    this.parts(p, this.pipes['solid' + n], (q) => !q.leaf && !q.gun); this.parts(p, this.pipes['leaf' + n], (q) => q.leaf);
    p.setViewport(0, 0, W, H, 0, 0.1); p.setBindGroup(0, this.eyeBind[1]); this.parts(p, this.pipes['solid' + n], (q) => q.gun);
    p.end();
    const c = enc.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
    c.setPipeline(this.copy); c.setBindGroup(0, this.copyBind); c.draw(3); c.end();
    d.queue.submit([enc.finish()]);
  }
  /** the last picture's final step once more, into something that can be read: from the top down */
  async shot(): Promise<Uint8Array> {
    const d = this.device, m = this.copyModule, format = 'rgba8unorm', row = Math.ceil((W * 4) / 256) * 256, out = d.createTexture({ size: [W, H], format, usage: IMG.DRAW | 1 }), buf = d.createBuffer({ size: row * H, usage: BUF.COPY_DST | 1 });
    const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vert' }, fragment: { module: m, entryPoint: 'frag', targets: [{ format }] } }), enc = d.createCommandEncoder();
    const c = enc.beginRenderPass({ colorAttachments: [{ view: out.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
    c.setPipeline(pipe); c.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.pic }, { binding: 1, resource: d.createSampler({ minFilter: 'linear', magFilter: 'linear' }) }, { binding: 2, resource: { buffer: this.markBuf } }] })); c.draw(3); c.end();
    enc.copyTextureToBuffer({ texture: out }, { buffer: buf, bytesPerRow: row }, [W, H]); d.queue.submit([enc.finish()]);
    await buf.mapAsync(1); const p = new Uint8Array(buf.getMappedRange()), o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) o.set(p.subarray(y * row, y * row + W * 4), y * W * 4);
    buf.destroy(); out.destroy(); return o;
  }
  done(): Promise<unknown> { return this.device.queue.onSubmittedWorkDone(); }
}
