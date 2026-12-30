/** Remembers every shader's text as three.js hands it to WebGL, for a phone that may draw through WebGPU (drawer.ts). Before the renderer is made. */
const texts = new WeakMap<object, string>();
export function listen(): void {
  const P = WebGL2RenderingContext.prototype as unknown as { heard?: boolean; shaderSource(s: WebGLShader, t: string): void }; if (P.heard) return;
  const was = P.shaderSource; P.heard = true;
  P.shaderSource = function (this: WebGL2RenderingContext, s: WebGLShader, t: string) { texts.set(s, t); return was.call(this, s, t); };
}
export const shaderText = (s: object): string | undefined => texts.get(s);
