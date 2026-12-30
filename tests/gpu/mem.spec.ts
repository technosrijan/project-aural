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
    const make = (samples: number, depth: number, color = gl.RGBA8 as number, texf = gl.RGBA8 as number) => {
      const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, texf, W, H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let m = f;
      if (samples) { m = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, m); const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, color, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); }
      if (depth) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, depth, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) out.push(`incomplete ${samples} ${depth}`);
      return { m, f, tex };
    };
    const D = gl.DEPTH_COMPONENT24;
    const noisy = prog('#version 300 es\nprecision highp float;out vec4 o;void main(){vec3 q=fract(vec3(gl_FragCoord.xyx)*.1031);q+=dot(q,q.yzx+33.33);o=vec4(fract((q.xxy+q.yzz)*q.zyx),1.);}');
    const F: Record<string, number> = { RGBA8: gl.RGBA8, SRGB8_ALPHA8: gl.SRGB8_ALPHA8, RGB8: gl.RGB8, RGB10_A2: gl.RGB10_A2, R11F_G11F_B10F: gl.R11F_G11F_B10F, RGBA4: gl.RGBA4, RGB565: gl.RGB565 };
    const ways: Record<string, () => void> = {};
    const pass = (t: any, p: WebGLProgram) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.m); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(p); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const show = (t: any) => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(copy); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const blit = (t: any) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.m); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); };
    for (const [n, f] of Object.entries(F)) for (const s of [0, 2, 4]) { const t = make(s, D, f, f); if (gl.getError()) { out.push('no ' + n + s); continue; } for (const [k, p] of Object.entries({ plain, noisy })) ways[`${n} ${s}x ${k}`] = () => { pass(t, p); if (s) blit(t); show(t); }; }
    const px = new Uint8Array(4), wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const t: Record<string, number[]> = {}, names = Object.keys(ways);
    for (let q = 0; q < 15; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { ways[n](); wait(); const s = performance.now(); for (let i = 0; i < 40; i++) ways[n](); wait(); (t[n] ??= []).push((performance.now() - s) / 40); if (q % 5 === 0) await new Promise((r) => setTimeout(r)); }
    for (const n of names) { const s = t[n].sort((a, b) => a - b); out.push(`${n.padEnd(34)} ${s[7].toFixed(3)} ms (best ${s[1].toFixed(3)})`); }
    out.push('gl error ' + gl.getError()); return out;
  });
  for (const l of out) console.log(`PAINT ${l}`);
});
