import { test, webkit } from '@playwright/test';
test('armory pictures', async () => {
  test.setTimeout(500_000);
  const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 });
  await p.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
  await p.goto('http://localhost:4173/project-aural/');
  await p.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 120_000 });
  const shot = (n: string) => p.screenshot({ path: `test-results/screens/${n}.png` });
  await p.locator('.lb-tabs button[data-tab=armory]').click(); await p.waitForTimeout(3000); await shot('first');
  for (let g = 0; g < 15; g++) {
    await p.evaluate((g) => (document.querySelector(`.lb-gun[data-gun="${g}"]`) as HTMLElement).click(), g);
    await p.waitForTimeout(500); await shot(`g${g}-a`);
    await p.waitForTimeout(2600); await shot(`g${g}-b`);
  }
  const has = await p.evaluate(() => !!(window as any).__aural.shopGun);
  if (has) {
    // what a frame of the armory costs, with and without the gun
    const ms = await p.evaluate(() => { const a = (window as any).__aural, gl = a.gfx.renderer.getContext(), px = new Uint8Array(4); const w = () => { a.gfx.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      const t = (f: () => void) => { w(); const s = performance.now(); for (let i = 0; i < 40; i++) f(); w(); return ((performance.now() - s) / 40).toFixed(2); };
      const l = () => a.gfx.render(null), g = () => a.shopGun.render({ x: 700, y: 180, w: 1200, h: 960 }, 0); l(); g(); return [t(l), t(() => { l(); g(); })]; });
    console.log('PAINT lobby alone, with the armory gun (ms):', ms.join(', '));
  }
  await p.evaluate(() => { const a = (window as any).__aural; a.gfx.look = { ...a.gfx.look, msaa: false }; a.gfx.resize(); }); await p.waitForTimeout(600); await shot('noaa');
  const q = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 });
  q.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
  await q.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  await q.goto('http://localhost:4173/project-aural/?autostart&map=piazza');
  await q.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.texturesReady(); }, null, { timeout: 120_000 });
  await q.waitForTimeout(3000); await q.screenshot({ path: 'test-results/screens/match.png' });
  await b.close();
});
