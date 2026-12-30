import { test } from '@playwright/test';
for (const map of ['hanabi', 'taj']) test(`parts, ${map}`, async ({ page }) => {
  test.setTimeout(900_000);
  page.on('pageerror', (e) => console.log('PAINT ERR', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('PAINT CON', m.text().slice(0, 400)); });
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(9000);
  const out = await page.evaluate(async () => {
    const a = (window as any).__aural, g = a.gfx, gl = g.renderer.getContext() as WebGL2RenderingContext, out: string[] = [];
    a.sim.you.godMode = true; a.sim.match.phaseEnd = a.sim.tick + 1e6;
    const AA = { ...g.look, msaa: true, light: false, smooth: false }, NO = { ...AA, msaa: false, smooth: true };
    const sc = g.scene, worlds: any[] = [], fol: any[] = []; sc.traverse((o: any) => { if (o.name === 'world') worlds.push(o); if (o.name === 'foliage') fol.push(o); });
    const M0 = worlds[0].material, mk = (d: any) => [1, 2, 3].map((k) => new M0.constructor({ vertexShader: M0.vertexShader, fragmentShader: M0.fragmentShader, uniforms: M0.uniforms, defines: { PART: k, ...d } }));
    const parts = mk({}), light = mk({ LIGHT: 1 }), three3 = mk({}); // the floor, wall and window shaders apart
    const two = [1, 2, 3].map((k) => new M0.constructor({ vertexShader: M0.vertexShader, fragmentShader: M0.fragmentShader.replace('#ifdef LIGHT\n  // two readings', '#ifndef LIGHT\n  // two readings'), uniforms: M0.uniforms, defines: { PART: k } }));
    void three3;
    // the depth of the anti-aliased picture thrown away before its samples are copied; and the canvas's own
    let dropDepth = false, dropCanvas = false; const bind = gl.bindFramebuffer.bind(gl);
    (gl as any).bindFramebuffer = (t: number, f: any) => { if (dropDepth && t === gl.READ_FRAMEBUFFER && f && !g.holdResolve) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); bind(t, f); };
    const draw = g.render.bind(g), gun = () => g.lastOverlay ?? null;
    const kids = sc.children as any[], hide = (f: (o: any) => boolean) => { const was: any[] = []; sc.traverse((o: any) => { if (o !== sc && o.visible && f(o)) { o.visible = false; was.push(o); } }); return () => { for (const o of was) o.visible = true; }; };
    const useMat = (m: any) => { for (const w of worlds) w.material = m; return () => { for (const w of worlds) w.material = M0; }; };
    type Way = { look?: any; samples?: number; on?: () => () => void; noGun?: boolean };
    const both = (...f: (() => () => void)[]) => () => { const u = f.map((x) => x()); return () => u.forEach((x) => x()); };
    const depthOff = () => { dropDepth = true; return () => { dropDepth = false; }; }, folLast = () => { for (const f of fol) f.renderOrder = 900; return () => { for (const f of fol) f.renderOrder = 0; }; };
    const an = (n: number) => () => { const e = gl.getExtension('EXT_texture_filter_anisotropic')!; const put = (v: number) => { for (const k of ['uTex', 'uTexHi']) { const t = g.renderer.properties.get(M0.uniforms[k].value).__webglTexture; g.renderer.state.activeTexture(gl.TEXTURE0); g.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, v); } }; put(n); return () => put(4); };
    const uni = (k: string, v: any) => () => { const w = M0.uniforms[k].value; M0.uniforms[k].value = v; return () => { M0.uniforms[k].value = w; }; };
    const flat = new M0.constructor({ vertexShader: M0.vertexShader, fragmentShader: 'varying vec3 vPos; varying vec3 vGi; void main() { gl_FragColor = vec4(vGi * fract(vPos * 0.1), 1.0); }', uniforms: M0.uniforms });
    const simple = new M0.constructor({ vertexShader: M0.vertexShader, fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uTex; varying vec2 vUv; varying vec3 vGi; void main() { gl_FragColor = vec4(vGi * texture(uTex, vec3(vUv, 1.0)).rgb, 1.0); }`, uniforms: M0.uniforms });
    const B0 = g.blitQuad.material, thin = B0.clone(); thin.onBeforeCompile = () => {}; thin.customProgramCacheKey = () => 'thin'; thin.map = B0.map;
    const plainCopy = () => { thin.map = B0.map; g.blitQuad.material = thin; return () => { g.blitQuad.material = B0; }; };
    const ways: Record<string, Way> = {
      base: {}, base2: {}, aniso2: { on: an(2) }, aniso1: { on: an(1) }, noSharpSet: { on: uni('uHiOn', 0) }, noShadow: { on: uni('uShadowOn', 0) }, light: { on: () => useMat(light) }, flat: { on: () => useMat(flat) }, oneRead: { on: () => useMat(simple) },
      plainCopy: { on: plainCopy }, noWorld: { on: () => hide((o) => o.name === 'world') }, nothing: { on: () => hide((o) => o.isMesh || o.isPoints), noGun: true }, nothingPlain: { on: () => { const u = hide((o) => (o.isMesh || o.isPoints)), v = plainCopy(); return () => { u(); v(); }; }, noGun: true }, off: { look: NO }, offPlain: { look: { ...NO, smooth: false } }, offPlainCopy: { look: { ...NO, smooth: false }, on: plainCopy }, s2: { samples: 2 },
    };
    const names = Object.keys(ways), med = (x: number[]) => [...x].sort((p, q) => p - q)[x.length >> 1];
    let cur = '';
    const set = async (n: string) => { const w = ways[n], l = w.look ?? AA, s = w.samples ?? 4, k = `${l.msaa}${s}`; g.look = l; if (k !== cur) { cur = k; g.msaaSamples = s; g.resize(); draw(ov); gl.finish(); } return w.on?.() ?? (() => {}); };
    let ov: any = null;
    const time = (n: number, o: any) => { const px = new Uint8Array(4), wait = () => { g.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; wait(); const t = performance.now(); for (let i = 0; i < n; i++) draw(o); wait(); return (performance.now() - t) / n; };
    const t: Record<string, number[]> = {}, W = g.width, H = g.height, ex = ['base2', 'aniso2'], df: Record<string, number[]> = {};
    const shot = async (n: string) => { const u = await set(n); draw(ways[n].noGun ? null : ov); const p = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); u(); return p; };
    for (let v = 0; v < 7; v++) {
      a.stepFrames(40); ov = gun();
      const who = a.sim.actors.filter((x: any, i: number) => i && x.alive)[v % 8]; if (who) { const p = a.sim.player.pos; p.copy(who.s.pos); a.sim.player.prevPos.copy(p); a.setView(who.s.yaw ?? v, 0.02); }
      a.stepFrames(3); ov = gun(); if (v === 0) out.push(`${W}x${H} ${g.gpuName} gun ${!!ov} worlds ${worlds.length} foliage ${fol.length} kids ${kids.map((k) => k.name || k.type).join(',')}`);
      const b = await shot('base'); out.push(`view ${v}: ${g.triangles} triangles, ${g.drawCalls} draws`);
      for (const n of ex) { const p = await shot(n); let d = 0, big = 0; for (let i = 0; i < b.length; i += 4) { const e = Math.max(Math.abs(p[i] - b[i]), Math.abs(p[i + 1] - b[i + 1]), Math.abs(p[i + 2] - b[i + 2])); if (e) d++; if (e > 8) big++; } const q = (df[n] ??= [0, 0]); q[0] += d; q[1] += big; }
      for (let q = 0; q < 5; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { const u = await set(n), o = ways[n].noGun ? null : ov; time(3, o); (t[`${n}@${v}`] ??= []).push(time(14, o)); u(); }
    }
    const per = (n: string) => { const x: number[] = []; for (let v = 0; v < 7; v++) x.push(med(t[`${n}@${v}`])); return x; }, mean = (x: number[]) => x.reduce((p, q) => p + q, 0) / x.length, B = per('base');
    for (const n of names) { const p = per(n); out.push(`${n.padEnd(14)} ${mean(p).toFixed(2)} ms, against base ${(mean(p) - mean(B)).toFixed(2)}  by view ${p.map((x) => x.toFixed(2)).join(' ')}`); }
    for (const n of ex) out.push(`pixels ${n}: ${df[n][0]} differ, ${df[n][1]} by more than 8, of ${W * H * 7}`);
    a.stepFrames(0); return out;
  });
  for (const l of out) console.log(`PAINT ${map} ${l}`);
});
