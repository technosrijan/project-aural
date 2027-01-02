/** Remembers every shader's text as three.js hands it to WebGL, for a phone that may draw through WebGPU (drawer.ts). Before the renderer is made. */
const texts = new WeakMap<object, string>();
export function listen(): void {
  const P = WebGL2RenderingContext.prototype as unknown as { heard?: boolean; shaderSource(s: WebGLShader, t: string): void }; if (P.heard) return;
  const was = P.shaderSource; P.heard = true;
  P.shaderSource = function (this: WebGL2RenderingContext, s: WebGLShader, t: string) { texts.set(s, t); return was.call(this, s, t); };
}
export const shaderText = (s: object): string | undefined => texts.get(s);

/**
 * On a phone that draws through WebGPU three.js still writes the shaders, but WebGL doesn't have to build them: each waits
 * until something is really drawn with it there (a few are, while the game loads), or until WebGL has to take over.
 */
export interface Waiting { on: boolean; /** how many wait */ readonly count: number; /** builds all that wait, a little at a time, and is done when the chip is */ all(): Promise<void> }
export function putOff(gl: WebGL2RenderingContext): Waiting {
  const G = gl as any, own = { compile: gl.compileShader.bind(gl), link: gl.linkProgram.bind(gl), attach: gl.attachShader.bind(gl), ask: gl.getProgramParameter.bind(gl), drop: gl.deleteProgram.bind(gl) };
  const parts = new WeakMap<WebGLProgram, WebGLShader[]>(), raw = new WeakSet<WebGLShader>(), waiting = new Set<WebGLProgram>();
  const build = (p: WebGLProgram) => { if (!waiting.delete(p)) return; for (const s of parts.get(p) ?? []) if (raw.delete(s)) own.compile(s); own.link(p); };
  const w: Waiting = {
    on: false, get count() { return waiting.size; },
    async all() {
      w.on = false;
      const mine = [...waiting], done = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR, breathe = () => new Promise<void>((r) => setTimeout(r, 0));
      for (let i = 0; i < mine.length; i++) { build(mine[i]); if (i % 4 === 3) await breathe(); }
      if (done) for (const p of mine) while (gl.isProgram(p) && !own.ask(p, done) && !gl.isContextLost()) await new Promise<void>((r) => setTimeout(r, 10));
    },
  };
  G.compileShader = (s: WebGLShader) => { if (w.on && s) raw.add(s); else own.compile(s); };
  G.attachShader = (p: WebGLProgram, s: WebGLShader) => { own.attach(p, s); if (raw.has(s)) parts.set(p, [...(parts.get(p) ?? []), s]); };
  G.linkProgram = (p: WebGLProgram) => { if (parts.get(p)?.some((s) => raw.has(s))) waiting.add(p); else own.link(p); };
  G.deleteProgram = (p: WebGLProgram | null) => { if (p) waiting.delete(p); own.drop(p); };
  for (const k of ['getProgramParameter', 'getProgramInfoLog', 'useProgram', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib', 'getAttribLocation']) {
    const was = G[k].bind(gl); G[k] = (p: WebGLProgram, ...a: unknown[]) => { if (waiting.size && p) build(p); return was(p, ...a); };
  }
  return w;
}
