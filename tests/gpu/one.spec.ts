import { test } from '@playwright/test';
for (const map of ['hanabi', 'jantar', 'taj']) test(`one go, ${map}`, async ({ page }) => {
  test.setTimeout(600_000);
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(async () => {
    const a = (window as any).__aural, g = a.gfx, base = { ...g.look }, gl = g.renderer.getContext() as WebGL2RenderingContext, out: string[] = [];
    a.sim.you.godMode = true; a.sim.match.phaseEnd = a.sim.tick + 1e6;
    const AA = { ...base, msaa: true, light: false, smooth: false }, NO = { ...base, msaa: false, light: false, smooth: true };
    const ways: Record<string, [any, boolean, boolean, boolean]> = { old: [AA, false, false, false], 'no switch': [AA, true, false, false], 'no depth clear': [AA, false, true, false], 'one go': [AA, true, true, false], 'one go, no scissor': [AA, true, true, true], 'AA off, old': [NO, false, false, false], 'AA off, one go': [NO, true, true, false] };
    const set = async (n: string) => { const [l, s, d, c] = ways[n], re = g.look.msaa !== l.msaa; g.look = l; g.noSwitch = s; g.slice = d; g.noScissor = c; if (re) { g.resize(); await new Promise((q) => setTimeout(q, 200)); } };
    const med = (x: number[]) => [...x].sort((p, q) => p - q)[x.length >> 1], names = Object.keys(ways);
    // the same moment drawn both ways: how many pixels differ
    a.stepFrames(3); const W = g.width, H = g.height, shot = async (n: string) => { await set(n); g.render(g.lastOverlay); const p = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    for (let k = 0; k < 6; k++) { a.setView(k * 1.05, k % 2 ? -0.12 : 0.05); a.stepFrames(4); const o = await shot('old'), o2 = await shot('old'), n = await shot('one go'); let d = 0, big = 0, dd = 0; for (let i = 0; i < o.length; i += 4) { const e = Math.max(Math.abs(o[i] - n[i]), Math.abs(o[i + 1] - n[i + 1]), Math.abs(o[i + 2] - n[i + 2])); if (e) d++; if (e > 8) big++; if (o[i] !== o2[i]) dd++; } out.push(`pixels: view ${k} of ${W * H}: ${d} differ, ${big} by more than 8 (old against itself ${dd}) gun ${!!g.lastOverlay}`); }
    a.stepFrames(0);
    // flat out
    const t: Record<string, number[]> = {};
    for (let q = 0; q < 14; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { await set(n); g.timePicture(5); (t[n] ??= []).push(g.timePicture(25)); }
    out.push('flat out: ' + names.map((n) => `${n} ${med(t[n]).toFixed(2)}`).join(' | '));
    // at the screen's pace: from the end of the game's code until the chip is done
    const f: Record<string, number[]> = {}, ch = new MessageChannel(); let at = 0, sync: WebGLSync | null = null, cur = 'old';
    ch.port1.onmessage = () => { if (!sync) return; if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) { (f[cur] ??= []).push(performance.now() - at); gl.deleteSync(sync); sync = null; } else setTimeout(() => ch.port2.postMessage(0), 0); };
    for (let q = 0; q < 6; q++) for (const n of [...names].sort(() => Math.random() - 0.5)) { await set(n); cur = n; await new Promise<void>((done) => { let k = 0; const go = () => { if (k > 15 && k % 4 === 0 && !sync) { sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); at = performance.now(); ch.port2.postMessage(0); } if (++k < 130) requestAnimationFrame(go); else done(); }; requestAnimationFrame(go); }); await new Promise((d) => setTimeout(d, 60)); }
    out.push('at 60: ' + names.map((n) => `${n} ${med(f[n]).toFixed(1)}`).join(' | '));
    return out;
  });
  for (const l of r) console.log(`PAINT ${map} ${l}`);
});
