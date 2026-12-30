import { test } from '@playwright/test';
test('counting calls', async ({ page }) => {
  test.setTimeout(600_000);
  await page.addInitScript(() => {
    localStorage.setItem('aural.setup', '1'); const c: any = ((window as any).calls = {}), P: any = WebGL2RenderingContext.prototype;
    for (const k of Object.getOwnPropertyNames(P)) { let f: any; try { f = P[k]; } catch { continue; } if (typeof f !== 'function') continue; P[k] = function (...a: any[]) { c[k] = (c[k] ?? 0) + 1; return f.apply(this, a); }; }
  });
  const count = async (what: string, ms: number) => {
    const r = await page.evaluate(async (ms) => {
      const c = (window as any).calls, tick = () => new Promise((d) => requestAnimationFrame(d));
      for (const k in c) c[k] = 0; const t0 = performance.now(); let n = 0; while (performance.now() - t0 < ms || n < 12) { await tick(); n++; }
      const o: any = {}; let all = 0; for (const k in c) if (c[k]) { all += c[k]; o[k] = +(c[k] / n).toFixed(2); }
      return { frames: n, msEach: Math.round((performance.now() - t0) / n), callsEach: +(all / n).toFixed(1), top: Object.entries(o).sort((a: any, b: any) => b[1] - a[1]).slice(0, 16).map(([k, v]) => k + ' ' + v).join(', ') };
    }, ms); console.log('COUNT', what, JSON.stringify(r));
  };
  await page.goto('./?map=hanabi'); await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 120_000 }); await page.waitForTimeout(20000);
  await count('lobby', 20000); await count('lobby again', 20000);
  await page.goto('./?map=hanabi&autostart=match&mode=strike'); await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5, null, { timeout: 120_000 }); await page.waitForTimeout(20000);
  await count('match', 20000);
});
