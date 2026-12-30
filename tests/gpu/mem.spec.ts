import { test } from '@playwright/test';
test('what moving the samples costs', async ({ page }) => {
  test.setTimeout(600_000);
  page.on('pageerror', (e) => console.log('PAINT ERR', e.message));
  await page.goto('./?nowarm'); await page.waitForTimeout(3000);
  const out = await page.evaluate(async () => {
    document.body.innerHTML = ''; const out: string[] = [], W = 1704, H = 786;
    const c = document.createElement('canvas'); c.width = W; c.height = H; document.body.append(c);
    const gl = c.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' })!;
    out.push('ext ' + gl.getSupportedExtensions()!.join(' '));
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
    const prog = (f: string) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,.5,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; };
    const plain = prog('#version 300 es\nprecision highp float;out vec4 o;void main(){o=vec4(fract(gl_FragCoord.xy*.01),.3,1.);}'), copy = prog('#version 300 es\nprecision highp float;uniform sampler2D t;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy),0);}');
    const make = (samples: number, depth: number, color = gl.RGBA8 as number) => {
      const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let m = f;
      if (samples) { m = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, m); const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, color, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); }
      if (depth) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, depth, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) out.push(`incomplete ${samples} ${depth}`);
      return { m, f, tex };
    };
    const D = gl.DEPTH_COMPONENT24, C0 = gl.COLOR_ATTACHMENT0, DA = gl.DEPTH_ATTACHMENT;
    const t4 = make(4, D), t4n = make(4, 0), t4s = make(4, gl.DEPTH_COMPONENT16), t2 = make(2, D), t0 = make(0, D), t0n = make(0, 0), t565 = make(4, D, gl.RGB565);
    const blit = (t: any, bits: number = gl.COLOR_BUFFER_BIT) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.m); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, bits, gl.NEAREST); };
    const pass = (t: any) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.m); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(plain); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const show = (t: any) => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(copy); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const ways: Record<string, () => void> = {
      'show only': () => show(t4), 'show, canvas depth dropped': () => { show(t4); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH]); },
      'off + show': () => { pass(t0); show(t0); }, 'off, depth dropped + show': () => { pass(t0); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [DA]); show(t0); }, 'off, no depth + show': () => { pass(t0n); show(t0n); },
      '4x + show': () => { pass(t4); blit(t4); show(t4); }, '4x again': () => { pass(t4); blit(t4); show(t4); },
      '4x, depth dropped before': () => { pass(t4); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [DA]); blit(t4); show(t4); },
      '4x, depth dropped by draw': () => { pass(t4); gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, [DA]); blit(t4); show(t4); },
      '4x, all dropped after': () => { pass(t4); blit(t4); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [C0, DA]); show(t4); },
      '4x, both': () => { pass(t4); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [DA]); blit(t4); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [C0, DA]); show(t4); },
      '4x, no depth at all': () => { pass(t4n); blit(t4n); show(t4n); }, '4x, 16 bit depth': () => { pass(t4s); blit(t4s); show(t4s); }, '4x, 565': () => { pass(t565); blit(t565); show(t565); },
      '4x, never resolved': () => { pass(t4); show(t4); }, '4x, never resolved, all dropped': () => { pass(t4); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [C0, DA]); show(t4); },
      '4x, depth unhooked first': () => { pass(t4n); blit(t4n); show(t4n); },
      '2x + show': () => { pass(t2); blit(t2); show(t2); }, '2x, depth dropped before': () => { pass(t2); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [DA]); blit(t2); show(t2); },
    };
    const px = new Uint8Array(4), wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const t: Record<string, number[]> = {}, names = Object.keys(ways);
    for (let q = 0; q < 25; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { ways[n](); wait(); const s = performance.now(); for (let i = 0; i < 40; i++) ways[n](); wait(); (t[n] ??= []).push((performance.now() - s) / 40); if (q % 5 === 0) await new Promise((r) => setTimeout(r)); }
    for (const n of names) { const s = t[n].sort((a, b) => a - b); out.push(`${n.padEnd(34)} ${s[12].toFixed(3)} ms (best ${s[2].toFixed(3)})`); }
    out.push('gl error ' + gl.getError()); return out;
  });
  for (const l of out) console.log(`PAINT ${l}`);
});
