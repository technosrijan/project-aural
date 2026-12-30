import { test } from '@playwright/test';
for (const plant of [false, true]) test(`ways, planted ${plant}`, async ({ page }) => {
  test.setTimeout(700_000);
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`./?bench=ways&map=hanabi&part=${plant ? 3 : 5}`);
  await page.waitForFunction(() => (window as any).__aural?.sim?.match, null, { timeout: 120_000 });
  if (plant) await page.evaluate(() => { const g = (window as any).__aural.gfx, r = g.render.bind(g); let n = 0; g.render = (o: any) => { r(o); if (g.apart && ++n % 25 === 0) { const t = performance.now(); while (performance.now() - t < 34); } }; });
  await page.waitForTimeout(20_000); await page.screenshot({ path: 'test-results/ways.png' });
  await page.waitForFunction(() => (window as any).__aural?.ways, null, { timeout: 600_000 });
  const r = await page.evaluate(() => (window as any).__aural.ways);
  console.log(`PAINT planted ${plant} ${r.backing} ${r.gpu} aim ${r.aimFps} again ${r.startedAgain}`);
  for (const x of r.results) console.log(`PAINT planted ${plant} ${JSON.stringify(x)}`);
});
