import { test } from '@playwright/test';
// (never on main) what happens, and when, in a start right after a restore: with another lobby open, as in the save test
test('diag notice: the start after a restore, five times', async ({ page, browser }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 90000 });
  for (let k = 0; k < 5; k++) {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 852, height: 393 }, baseURL: test.info().project.use.baseURL });
    const p = await ctx.newPage();
    const restored = k !== 4; // the last one is a plain first start
    await p.addInitScript((restored) => {
      const w = window as any, T: any[] = w.__t = [], at = (s: string) => T.push([s, Math.round(performance.now())]);
      if (restored) { localStorage.setItem('aural.setup', '1'); localStorage.setItem('aural.name', 'Sriracha'); localStorage.setItem('aural.map', 'kora'); localStorage.setItem('aural.profile', JSON.stringify({ agent: 5, xp: 9000 })); if (!sessionStorage.getItem('d')) { sessionStorage.setItem('d', '1'); sessionStorage.setItem('aural-restored', '1'); } }
      let out = false;
      new MutationObserver((ms) => { for (const m of ms) {
        for (const n of m.addedNodes as any) if (n.className === 'sv-toast') at('notice on');
        for (const n of m.removedNodes as any) { if (n.className === 'sv-toast') at('notice off'); if (n.id === 'boot') at('loading gone'); }
        const b = document.getElementById('boot'); if (b?.classList.contains('out') && !out) { out = true; at('loading fades'); }
      } }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      let last = 0, n = 0; const f = (t: number) => { n++; const now = performance.now(); if (last && now - last > 700) T.push(['gap ' + Math.round(now - last), Math.round(now)]); last = now; if (w.__aural && !w.__first && w.__aural.menuFrames?.() > 0) { w.__first = 1; at('first lobby picture'); } if (w.__aural && !w.__third && w.__aural.menuFrames?.() > 2) { w.__third = 1; at('third'); } requestAnimationFrame(f); }; requestAnimationFrame(f);
    }, restored);
    const t0 = Date.now();
    await p.goto('./');
    const loaded = Date.now() - t0;
    await p.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 120000 });
    const seen = Date.now() - t0, there = await p.locator('.sv-toast').count(), asked = Date.now() - t0;
    await p.waitForTimeout(6000);
    const r = await p.evaluate(() => ({ t: (window as any).__t, big: performance.getEntriesByType('resource').map((e: any) => [e.name.split('/').pop(), Math.round(e.startTime), Math.round(e.responseEnd)]).filter((e: any) => e[2] - e[1] > 300 || /main|index|three|sky|light|own/.test(e[0])) }));
    console.log(`DIAG ${restored ? 'restored' : 'first start'} ${k}: load ${loaded}, test saw loading gone ${seen}, notice there ${there} at ${asked} | ${r.t.map((x: any) => x.join(' @')).join(', ')} | ${JSON.stringify(r.big)}`);
    await ctx.close();
  }
});
