import { type Frame, GUN_EYE, H, LAYERS, type Part, rounds, type Scene, SHADOW, SKY, STRIDE, TEX, W } from './scene';

/**
 * The scene through WebGL2, asked for in the same order as the game asks for it: the world and then the gun into one
 * picture (four samples a pixel, or none), the samples joined up into a plain picture, and that one copied to the screen, sharpened.
 */
const VERT = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aN; layout(location=3) in vec4 aInfo;
uniform mat4 uView, uShadowM, uPlace;
out vec3 vPos; out vec3 vN; out vec2 vUv; out vec3 vSh; out float vAo; flat out float vLayer;
void main() {
  vec4 p = uPlace * vec4(aPos, 1.0);
  vPos = p.xyz; vN = mat3(uPlace) * aN.xyz; vUv = aUv; vLayer = floor(aInfo.x * 255.0 + 0.5); vAo = aInfo.y;
  vec4 s = uShadowM * vec4(p.xyz + vN * 0.05, 1.0); vSh = s.xyz * 0.5 + 0.5;
  gl_Position = uView * p;
}`;
const LIGHT = `
precision highp float; precision highp sampler2DArray; precision highp sampler2DShadow;
in vec3 vPos; in vec3 vN; in vec2 vUv; in vec3 vSh; in float vAo; flat in float vLayer;
uniform sampler2DArray uTex; uniform sampler2DShadow uShadow; uniform vec3 uEye, uSun, uTint; uniform int uLoad; uniform float uGun;
out vec4 o;
float sunlit() {
  if (uGun > 0.5) return 1.0;
  vec3 c = vSh - vec3(0.0, 0.0, 0.0008); float e = 1.5 / ${SHADOW}.0;
  return (texture(uShadow, c) * 2.0 + texture(uShadow, c + vec3(e, 0.0, 0.0)) + texture(uShadow, c - vec3(e, 0.0, 0.0)) + texture(uShadow, c + vec3(0.0, e, 0.0)) + texture(uShadow, c - vec3(0.0, e, 0.0))) / 6.0;
}
vec3 lit(vec3 col, vec3 N, float lo) {
  float sun = sunlit(), ndl = dot(N, uSun);
  vec3 light = vec3(2.1, 1.8, 1.4) * max(ndl * (1.0 - lo) + lo, 0.0) * sun + mix(vec3(0.16, 0.14, 0.12), vec3(0.3, 0.4, 0.62), N.y * 0.5 + 0.5) * (0.4 + 0.6 * vAo);
  // the rest of the game's painting, as plain sums: how many is what sets the load
  vec3 v = clamp(col, 0.05, 0.95);
  ${rounds('uLoad')}
  float far = length(vPos - uEye);
  return mix(col * light + (v - 0.5) * 0.0004, vec3(${SKY.join(', ')}), smoothstep(14.0, 80.0, far) * 0.85);
}`;
const SOLID = `#version 300 es
${LIGHT}
void main() {
  vec3 dx = dFdx(vPos), dy = dFdy(vPos), N = normalize(vN), A = abs(N); vec2 uv = vPos.xy, gx = dx.xy, gy = dy.xy;
  if (A.y > 0.6) { uv = vPos.xz; gx = dx.xz; gy = dy.xz; } else if (A.x > 0.6) { uv = vPos.zy; gx = dx.zy; gy = dy.zy; }
  float k = uGun > 0.5 ? 4.0 : 0.4;
  vec3 col = textureGrad(uTex, vec3(uv * k, vLayer), gx * k, gy * k).rgb;
  col *= 0.6 + 0.8 * textureGrad(uTex, vec3(uv * k * 4.7, vLayer), gx * k * 4.7, gy * k * 4.7).a;
  col *= 0.8 + 0.4 * textureGrad(uTex, vec3(uv * 0.045, 0.0), gx * 0.045, gy * 0.045).a;
  o = vec4(lit(col * uTint, N, 0.0), 1.0);
}`;
const LEAF = `#version 300 es
${LIGHT}
void main() {
  vec4 t = texture(uTex, vec3(vUv, vLayer)); float cut = clamp((t.a - 0.5) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0);
  if (cut < 0.02) discard;
  o = vec4(lit(t.rgb * uTint, normalize(vN), 0.4), cut);
}`;
const DARK = `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 vUv; flat in float vLayer; uniform sampler2DArray uTex; uniform float uGun; out vec4 o;
void main() { if (uGun > 0.5 && texture(uTex, vec3(vUv, vLayer)).a < 0.5) discard; o = vec4(1.0); }`;
const FULL = `#version 300 es
out vec2 vUv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const COPY = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uPic; uniform float uMark; out vec4 o;
void main() {
  vec2 e = vec2(1.0 / ${W}.0, 1.0 / ${H}.0); vec3 c = texture(uPic, vUv).rgb;
  vec3 a = texture(uPic, vUv + vec2(0.0, e.y)).rgb, b = texture(uPic, vUv - vec2(0.0, e.y)).rgb, l = texture(uPic, vUv - vec2(e.x, 0.0)).rgb, r = texture(uPic, vUv + vec2(e.x, 0.0)).rgb;
  c = clamp(c + 0.5 * (c - (a + b + l + r) * 0.25), min(c, min(min(a, b), min(l, r))), max(c, max(max(a, b), max(l, r))));
  vec2 q = vUv * 2.0 - 1.0; c *= 1.0 - 0.12 * dot(q, q);
  c = c / (1.0 + c * 0.35);
  o = vec4(mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0);
  // the upper half of a white line (the page draws the lower half itself)
  if (uMark >= 0.0 && abs(gl_FragCoord.x - uMark) < 4.0 && gl_FragCoord.y > ${H / 2}.0) o = vec4(1.0);
}`;

export class GlDraw {
  /** what went wrong, if anything did */
  trouble = '';
  readonly gl: WebGL2RenderingContext;
  readonly chip: string;
  private readonly progs: Record<string, { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }> = {};
  private readonly vao: WebGLVertexArrayObject;
  private readonly none: WebGLVertexArrayObject;
  private readonly plain: WebGLFramebuffer;
  private readonly many: WebGLFramebuffer;
  private readonly single: WebGLFramebuffer;
  private readonly pic: WebGLTexture;
  private readonly shadowTex: WebGLTexture;
  private readonly tex: WebGLTexture;

  constructor(readonly canvas: HTMLCanvasElement, private readonly scene: Scene, mips: Uint8Array<ArrayBuffer>[], first: Frame) {
    canvas.width = W; canvas.height = H;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('This browser has no WebGL2');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', () => { this.trouble ||= 'The browser took WebGL away from the page.'; });
    // (as the game does: see render/gameRenderer.ts)
    const corner = gl.getExtension('WEBGL_provoking_vertex'); corner?.provokingVertexWEBGL(corner.FIRST_VERTEX_CONVENTION_WEBGL);
    const ext = gl.getExtension('WEBGL_debug_renderer_info'); this.chip = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.program('solid', VERT, SOLID); this.program('leaf', VERT, LEAF); this.program('dark', VERT, DARK); this.program('copy', FULL, COPY);
    this.vao = gl.createVertexArray()!; this.none = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, scene.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.indices, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, 12);
    gl.vertexAttribPointer(2, 4, gl.BYTE, true, STRIDE, 20); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);

    this.tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mips.length, gl.SRGB8_ALPHA8, TEX, TEX, LAYERS);
    mips.forEach((m, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, i, 0, 0, 0, TEX >> i, TEX >> i, LAYERS, gl.RGBA, gl.UNSIGNED_BYTE, m));
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);

    this.shadowTex = this.flat(gl.DEPTH_COMPONENT32F, SHADOW, SHADOW);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const sf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0); gl.drawBuffers([gl.NONE]);
    gl.viewport(0, 0, SHADOW, SHADOW); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    const d = this.progs.dark; gl.useProgram(d.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(d.u('uTex'), 0); gl.uniformMatrix4fv(d.u('uView'), false, first.shadow); gl.uniformMatrix4fv(d.u('uPlace'), false, first.places[0]);
    for (const p of scene.parts) if (p.shadow) { gl.uniform1f(d.u('uGun'), p.leaf ? 1 : 0); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, p.first * 4); }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    this.pic = this.flat(gl.SRGB8_ALPHA8, W, H);
    const depth = (samples: number) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H); else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); };
    const pic = () => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pic, 0);
    this.plain = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.plain); pic();
    this.single = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.single); pic(); depth(0);
    this.many = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.many); depth(4);
    const c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.SRGB8_ALPHA8, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('WebGL could not make its picture');
    const e = gl.getError(); if (e) throw new Error(`WebGL error ${e} while setting up`);
  }
  private flat(format: GLenum, w: number, h: number): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  private program(name: string, vs: string, fs: string): void {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(`WebGL shader ${name}: ${gl.getShaderInfoLog(x)}`); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`WebGL program ${name}: ${gl.getProgramInfoLog(p)}`);
    const seen = new Map<string, WebGLUniformLocation | null>();
    this.progs[name] = { p, u: (n) => { if (!seen.has(n)) seen.set(n, gl.getUniformLocation(p, n)); return seen.get(n)!; } };
  }

  draw(f: Frame, samples: boolean, mark = -1): void { this.world(f, samples); this.present(mark); }
  /** the scene into a picture of its own */
  world(f: Frame, samples: boolean): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, samples ? this.many : this.single); gl.viewport(0, 0, W, H);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(...SKY, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    const go = (name: 'solid' | 'leaf', want: (p: Part) => boolean, gun: boolean) => {
      const { p, u } = this.progs[name]; gl.useProgram(p);
      gl.uniform1i(u('uTex'), 0); gl.uniform1i(u('uShadow'), 1); gl.uniformMatrix4fv(u('uView'), false, gun ? f.gunView : f.view); gl.uniformMatrix4fv(u('uShadowM'), false, f.shadow);
      gl.uniform3fv(u('uEye'), gun ? GUN_EYE : f.eye); gl.uniform3fv(u('uSun'), f.sun); gl.uniform1i(u('uLoad'), f.load); gl.uniform1f(u('uGun'), gun ? 1 : 0);
      for (const q of this.scene.parts) if (want(q)) { gl.uniformMatrix4fv(u('uPlace'), false, f.places[q.who]); gl.uniform3fv(u('uTint'), q.tint); gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_INT, q.first * 4); }
    };
    gl.enable(gl.CULL_FACE); go('solid', (q) => !q.leaf && !q.gun, false);
    gl.disable(gl.CULL_FACE); if (samples) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); go('leaf', (q) => q.leaf, false); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.enable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); go('solid', (q) => q.gun, true);
    if (samples) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.plain); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  }
  /** that picture onto the canvas. mark: where the white line stands (pixels; under 0: nowhere) */
  present(mark: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.none);
    const c = this.progs.copy; gl.useProgram(c.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pic); gl.uniform1i(c.u('uPic'), 0); gl.uniform1f(c.u('uMark'), mark); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** what is on the canvas right after draw(), from the top down (not through a 2D canvas: Safari takes WebGL away after that) */
  shot(): Promise<Uint8Array> {
    const gl = this.gl, p = new Uint8Array(W * H * 4), o = new Uint8Array(W * H * 4), row = W * 4; gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p);
    for (let y = 0; y < H; y++) o.set(p.subarray(y * row, (y + 1) * row), (H - 1 - y) * row);
    return Promise.resolve(o);
  }
  /** resolves when the chip is done with everything asked for */
  done(): Promise<void> { const gl = this.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return Promise.resolve(); }
}
