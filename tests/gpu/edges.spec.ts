import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
for (const map of ['hanabi', 'jantar', 'taj']) test(`edges, ${map}`, async ({ page }) => {
  test.setTimeout(900_000); mkdirSync('shots', { recursive: true });
  page.on('pageerror', (e) => console.log('PAINT ERR', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('PAINT CON', m.text().slice(0, 600)); });
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(9000); await page.evaluate(() => { let d = 3; Object.defineProperty(window, 'devicePixelRatio', { get: () => d }); (window as any).__dpr = (n: number) => { d = n; }; });
  const r = await page.evaluate(async () => {
    const a = (window as any).__aural, g = a.gfx, gl = g.renderer.getContext() as WebGL2RenderingContext, out: string[] = [], shots: Record<string, string> = {};
    a.sim.you.godMode = true; a.sim.match.phaseEnd = a.sim.tick + 1e6; let fol: any; g.scene.traverse((o: any) => { if (o.name === 'foliage') fol = o; });
    const AA = { ...g.look, msaa: true, light: false, smooth: false, edges: false }, OFF = { ...AA, msaa: false, smooth: true }, NEW = { ...OFF, edges: true };
    const ways: Record<string, any> = { today: [AA, 4], offNow: [OFF, 0], raw: [{ ...OFF, smooth: false }, 0], new: [NEW, 0, [0.35, 0.125, 0.045, 0.5]], noSpeck: [NEW, 0, [0.35, 0.125, 0.045, 0]], sub0: [NEW, 0, [0, 0.125, 0.045, 0.5]], sub75: [NEW, 0, [0.75, 0.125, 0.045, 0.5]], fine: [NEW, 0, [0.35, 0.08, 0.03, 0.5]], strong: [NEW, 0, [0.75, 0.08, 0.03, 0.9]] };
    let cur = '', ov: any = null; const base = g.look.sharpen;
    const set = (n: string, sharpen = base, dpr = 2) => { const [l, s] = ways[n]; g.look = { ...l, sharpen, maxDpr: dpr }; g.msaaSamples = s || 4; const k = `${l.msaa}${s}${dpr}`; if (k !== cur) { cur = k; g.resize(); } fol.material.uniforms.uCut.value = l.edges ? 0.5 : 0.02; if (ways[n][2]) g.ek.value = ways[n][2]; };
    const read = () => { const W = g.width, H = g.height, p = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const png = (p: Uint8Array, W: number, H: number) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!, d = x.createImageData(W, H); for (let y = 0; y < H; y++) d.data.set(p.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; x.putImageData(d, 0, 0); return c.toDataURL('image/png'); };
    const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), sr = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
    const names = Object.keys(ways), err: Record<string, number[]> = {}, wob: Record<string, number[]> = {}, K = 3;
    for (let v = 0; v < 6; v++) {
      a.stepFrames(40); const who = a.sim.actors.filter((x: any, i: number) => i && x.alive)[(v * 3) % 8]; let yaw = v;
      if (who) { const p = a.sim.player.pos; p.copy(who.s.pos); a.sim.player.prevPos.copy(p); yaw = who.s.yaw ?? v; a.setView(yaw, 0.02); }
      set('today'); a.stepFrames(3); ov = g.lastOverlay;
      const W = g.width, H = g.height, cam = g.camera, rx = cam.rotation.y;
      for (const n of v % 2 ? [] : ['today', 'new', 'strong']) { set(n); g.render(ov); shots[`${v}-${n}`] = png(read(), W, H); }
      // against the same picture drawn with 36 samples a pixel, and while the view turns a fifth of a pixel at a time: how far off, and how much that wobbles
      const step = (cam.fov * Math.PI / 180) * (W / H) / W * 0.2, off: Record<string, Float32Array[]> = {};
      for (let s = 0; s < 6; s++) {
        cam.rotation.y = rx + s * step; cam.updateMatrixWorld();
        (window as any).__dpr(2 * K); set('today', 0, 2 * K); g.render(ov); const big = read(), BW = g.width; (window as any).__dpr(3); const ref = new Float32Array(W * H);
        const px = (p: Uint8Array, i: number) => 0.3 * lin[p[i]] + 0.59 * lin[p[i + 1]] + 0.11 * lin[p[i + 2]];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) t += px(big, ((y * K + j) * BW + x * K + i) * 4); ref[y * W + x] = sr(t / (K * K)); }
        for (const n of names) { set(n, 0); g.render(ov); const p = read(), d = new Float32Array(W * H); for (let i = 0; i < d.length; i++) d[i] = sr(px(p, i * 4)) - ref[i]; (off[n] ??= []).push(d); }
      }
      cam.rotation.y = rx; cam.updateMatrixWorld();
      for (const n of names) { let e = 0, w = 0; const N = W * H; for (let i = 0; i < N; i++) { let m = 0, q = 0; for (const d of off[n]) { m += d[i]; q += d[i] * d[i]; } m /= 6; q /= 6; e += q; w += q - m * m; } (err[n] ??= []).push(Math.sqrt(e / N)); (wob[n] ??= []).push(Math.sqrt(Math.max(0, w) / N)); }
    }
    const mean = (x: number[]) => (x.reduce((p, q) => p + q, 0) / x.length).toFixed(2);
    for (const n of names) out.push(`${n.padEnd(8)} off by ${mean(err[n])}, wobbles by ${mean(wob[n])} (of 255)`);
    const t: Record<string, number[]> = {}; for (let q = 0; q < 18; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { set(n); g.timePicture(4); (t[n] ??= []).push(g.timePicture(20)); }
    out.push('ms ' + names.map((n) => `${n} ${t[n].sort((p, q) => p - q)[9].toFixed(2)}`).join(' | ')); return { out, shots };
  });
  for (const l of r.out) console.log(`PAINT ${map} ${l}`);
  for (const [n, d] of Object.entries(r.shots)) writeFileSync(`shots/${map}-${n}.png`, Buffer.from((d as string).split(',')[1], 'base64'));
});
