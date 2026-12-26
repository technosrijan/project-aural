import { test, webkit } from '@playwright/test';
test('armory pictures', async () => {
  test.setTimeout(500_000);
  const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 });
  await p.addInitScript(() => localStorage.setItem('aural.setup', '1'));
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
    for (const k of [1.12, 1.25]) for (const g of [0, 1, 5]) {
      await p.evaluate((g) => (document.querySelector(`.lb-gun[data-gun="${g}"]`) as HTMLElement).click(), g);
      await p.waitForTimeout(300);
      await p.evaluate((k) => { const s = (window as any).__aural.shopGun; s.corners.forEach((c: any) => c.multiplyScalar(1 / k)); s.fitted = 0; }, k);
      await p.waitForTimeout(200); await shot(`fill${k}-g${g}`);
    }
    // what a frame of the armory costs, with and without the gun
    const ms = await p.evaluate(() => { const a = (window as any).__aural, gl = a.gfx.renderer.getContext(), px = new Uint8Array(4); const w = () => { a.gfx.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      const t = (f: () => void) => { w(); const s = performance.now(); for (let i = 0; i < 40; i++) f(); w(); return ((performance.now() - s) / 40).toFixed(2); };
      const l = () => a.gfx.render(null), g = () => a.shopGun.render({ x: 700, y: 180, w: 1200, h: 960 }, 0); l(); g(); return [t(l), t(() => { l(); g(); })]; });
    console.log('PAINT lobby alone, with the armory gun (ms):', ms.join(', '));
  }
  await b.close();
});
