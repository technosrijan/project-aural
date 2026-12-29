import { test } from '@playwright/test';
/** what a finger landing sets off on the page, one thing at a time and in turns, while the chip is close to its limit */
for (const map of ['hanabi', 'jantar']) for (const load of [1]) test(`shot ${map} ${load}`, async ({ page }) => {
  test.setTimeout(700_000);
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(async (load) => {
    const a = (window as any).__aural, T = 1000 / 60, hud = a.hud ?? null;
    a.sim.you.godMode = true; a.sim.match.phaseEnd = a.sim.tick + 1e6;
    const btn = (id: string) => document.querySelector<HTMLElement>(`.hud-${id}`)!;
    const base = document.querySelector<HTMLElement>('.joy-base')!, fires = [btn('fire'), btn('fireLeft')];
    const twin = document.createElement('div'); twin.style.cssText = 'position:fixed;left:560px;top:250px;width:64px;height:64px;border-radius:50%;background:rgba(240,246,255,.9);will-change:opacity;opacity:0;pointer-events:none;z-index:5'; document.body.appendChild(twin);
    const css = document.createElement('style'); css.textContent = '.t-pulse .hud-fire .hud-icon, .t-pulse .hud-fireLeft .hud-icon { will-change: transform; } .t-ring .hud-fire.ring::before, .t-ring .hud-fireLeft.ring::before { will-change: transform; }'; document.head.appendChild(css);
    const pulse = () => { for (const b of fires) (b.querySelector('.hud-icon') as any).animate([{ transform: 'scale(0.84)' }, { transform: 'scale(1)' }], { duration: 110, easing: 'ease-out' }); };
    const ring = (k: number) => { for (const b of fires) b.style.setProperty('--p', String((k % 180) / 180)); };
    const every = (k: number, n: number, f: (on: boolean) => void) => { if (k % n === 0) f((k / n) % 2 === 0); };
    const kinds: Record<string, { go: (k: number) => void; end: () => void }> = {
      none: { go() {}, end() {} },
      pulse: { go: (k) => { if (k % 6 === 0) pulse(); }, end() {} },
      ring: { go: (k) => { if (k % 6 === 0) ring(k); }, end() {} },
      both: { go: (k) => { if (k % 6 === 0) { pulse(); ring(k); } }, end() {} },
      'pulse, own layer': { go: (k) => { document.body.classList.add('t-pulse'); if (k % 6 === 0) pulse(); }, end: () => document.body.classList.remove('t-pulse') },
      'ring, own layer': { go: (k) => { document.body.classList.add('t-ring'); if (k % 6 === 0) ring(k); }, end: () => document.body.classList.remove('t-ring') },
      'both, own layers': { go: (k) => { document.body.classList.add('t-pulse', 't-ring'); if (k % 6 === 0) { pulse(); ring(k); } }, end: () => document.body.classList.remove('t-pulse', 't-ring') },
    };
    const one = a.gfx.timePicture(12) as number, extra = load ? Math.max(0, Math.round(11 / one) - 1) : 0;
    const names = Object.keys(kinds), out: Record<string, { f: number; ms: number; js: number[]; paint: number[]; over: number }> = {}; for (const n of names) out[n] = { f: 0, ms: 0, js: [], paint: [], over: 0 };
    const ch = new MessageChannel(); let end = 0, cur = 'none', skip = 0; ch.port1.onmessage = () => { if (skip <= 0) out[cur].paint.push(performance.now() - end); };
    let last = 0;
    const part = (n: string) => new Promise<void>((done) => { cur = n; skip = 20; let k = 0; const f = (now: number) => {
      const dt = now - last; last = now; for (let i = 0; i < extra; i++) a.gfx.render(null); kinds[n].go(k); end = performance.now();
      if (--skip < 0) { const o = out[n]; o.f++; o.ms += dt; o.js.push(end - now); if (dt > 1.25 * T) o.over++; } ch.port2.postMessage(0);
      if (++k < 170) requestAnimationFrame(f); else { kinds[n].end(); done(); } }; requestAnimationFrame(f); });
    for (let round = 0; round < 20; round++) for (const n of [...names].sort(() => Math.random() - 0.5)) await part(n);
    const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length, q = (x: number[], p: number) => +[...x].sort((m, n) => m - n)[Math.floor((x.length - 1) * p)].toFixed(1);
    return { one: +one.toFixed(2), extra, hud: !!hud, res: names.map((n) => { const o = out[n]; return `${n}: lost/1000 ${(1000 * (o.ms / T - o.f) / o.f).toFixed(0)} late/1000 ${(1000 * o.over / o.f).toFixed(0)} page mean ${mean(o.paint).toFixed(2)} p50 ${q(o.paint, 0.5)} p95 ${q(o.paint, 0.95)}`; }) };
  }, load);
  console.log(`PAINT ${map} load ${load} one ${r.one} extra ${r.extra}\nPAINT   ` + r.res.join('\nPAINT   '));
});
