import { test } from '@playwright/test';
for (const map of ['jantar', 'piazza']) test(`live ${map}`, async ({ page }) => {
  test.setTimeout(500_000);
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => {
    const w = window as any, G = WebGL2RenderingContext.prototype as any; w.calls = {}; w.bytes = 0;
    for (const k of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texSubImage3D', 'texStorage2D', 'compileShader', 'linkProgram', 'getError', 'readPixels', 'generateMipmap', 'createTexture', 'createBuffer', 'fenceSync', 'finish', 'flush', 'getProgramParameter', 'blitFramebuffer', 'invalidateFramebuffer', 'renderbufferStorageMultisample']) {
      const was = G[k]; if (was) G[k] = function (...a: any[]) { w.calls[k] = (w.calls[k] ?? 0) + 1; for (const x of a) if (x && x.byteLength && k.startsWith('buffer')) w.bytes += x.byteLength; return was.apply(this, a); }; }
    for (const [o, k] of [[Element.prototype, 'getBoundingClientRect'], [CanvasRenderingContext2D.prototype, 'clearRect'], [CanvasRenderingContext2D.prototype, 'fillText'], [BaseAudioContext.prototype, 'createGain'], [BaseAudioContext.prototype, 'createBufferSource'], [BaseAudioContext.prototype, 'createPanner'], [BaseAudioContext.prototype, 'createStereoPanner'], [BaseAudioContext.prototype, 'createBiquadFilter']] as any) { const was = o[k]; o[k] = function (...a: any[]) { w.calls[k] = (w.calls[k] ?? 0) + 1; return was.apply(this, a); }; }
    for (const k of ['offsetWidth', 'offsetHeight', 'clientWidth']) { const p = k[0] === 'c' ? Element.prototype : HTMLElement.prototype, d = Object.getOwnPropertyDescriptor(p, k)!; Object.defineProperty(p, k, { get() { w.calls[k] = (w.calls[k] ?? 0) + 1; return d.get!.call(this); } }); }
    addEventListener('DOMContentLoaded', () => { w.muts = {}; new MutationObserver((l) => { for (const m of l) { const e = m.target as any, k = `${(e.className?.baseVal ?? e.className ?? e.nodeName) || e.id || e.nodeName}`.toString().slice(0, 30) + ' ' + (m.attributeName ?? m.type); w.muts[k] = (w.muts[k] ?? 0) + 1; } }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); });
  });
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(6000);
  const kinds = ['still', 'fight', 'fight+hands', 'fight+hands no hud', 'fight+hands no sound', 'fight', 'still'];
  for (const kind of kinds) {
    const r = await page.evaluate(async (kind) => {
      const w = window as any, a = w.__aural, fight = kind.startsWith('fight'), hands = kind.includes('hands');
      a.sim.you.godMode = true; a.sim.match.phaseEnd = a.sim.tick + 1e6;
      document.body.classList.toggle('lab-nohud', kind.includes('no hud'));
      const ctx = [...Object.values(a)].length && (a.audioCtx ?? null);
      const ch = new MessageChannel(); let end = 0; const paint: number[] = [], dt: number[] = [], js: number[] = [];
      ch.port1.onmessage = () => paint.push(performance.now() - end);
      let on = true, last = 0, k = 0, t0 = performance.now();
      const el = document.querySelector('#game')!, ev = (type: string, x: number, y: number) => (document.elementFromPoint(x, y) ?? el).dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
      if (hands) ev('pointerdown', 560, 180);
      const timer = hands ? setInterval(() => { const s = performance.now() / 300; window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, pointerType: 'touch', clientX: 560 + 60 * Math.sin(s), clientY: 180 + 20 * Math.cos(s), bubbles: true, cancelable: true })); }, 16) : 0;
      w.calls = {}; w.muts = {}; w.bytes = 0;
      await new Promise<void>((done) => { const f = (now: number) => {
        if (last) dt.push(now - last); last = now; end = performance.now(); js.push(end - now); ch.port2.postMessage(0);
        k++;
        if (fight) { a.controls.fireHeld = k % 90 < 50; if (!hands) a.setView(Math.sin(k / 70) * 2.5, 0); if (a.sim.you.w.reserve[0] < 60) a.sim.you.w.reserve[0] = 200; }
        a.controls.moveY = fight ? Math.sin(k / 200) : 0;
        if (now - t0 < 20000) requestAnimationFrame(f); else { on = false; done(); } }; requestAnimationFrame(f); });
      clearInterval(timer); if (hands) window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true })); a.controls.fireHeld = false;
      const q = (x: number[], p: number) => +[...x].sort((m, n) => m - n)[Math.floor((x.length - 1) * p)].toFixed(1), sum = dt.reduce((m, n) => m + n, 0), n = dt.length;
      const top = Object.entries(w.muts as Record<string, number>).sort((m, n) => n[1] - m[1]).slice(0, 14).map(([m, c]) => `${m}:${(c / n).toFixed(2)}`).join(' | ');
      return { kind, fps: +(1000 * n / sum).toFixed(1), missed: Math.round(sum / (1000 / 60)) - n, dt: [0.5, 0.95, 0.99, 1].map((p) => q(dt, p)), late: js.length && [0.5, 0.95, 0.99, 1].map((p) => q(js, p)), paint: [0.5, 0.95, 0.99, 1].map((p) => q(paint, p)), agents: a.bots(), calls: Object.fromEntries(Object.entries(w.calls as Record<string, number>).map(([m, c]) => [m, +(c / n).toFixed(2)])), kb: +(w.bytes / n / 1024).toFixed(1), top };
    }, kind);
    console.log('PAINT ' + map + ' ' + JSON.stringify(r));
  }
});
