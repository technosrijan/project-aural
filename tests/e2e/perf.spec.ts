import { expect, test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

// Scripted benchmark run. In CI this is software-rendered WebKit, so the numbers
// only catch regressions (hitches, allocation storms, broken loops), not iPhone speed.
test('scripted benchmark run', async ({ page }) => {
  const seconds = Number(process.env.BENCH_SECONDS ?? 20);
  test.setTimeout((seconds + 60) * 1000);
  await page.goto(`./?bench=auto&seconds=${seconds}`);
  await page.waitForFunction(() => (window as any).__aural?.bench, null, { timeout: (seconds + 40) * 1000 });
  const result = await page.evaluate(() => (window as any).__aural.bench);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/perf.json', JSON.stringify(result, null, 2));
  console.log('BENCH', JSON.stringify(result));
  // CI renders on a software GPU at under 1 fps (a texture decode on the other core costs it a frame or
  // two), so this only checks that the loop kept running; real numbers come from the iPhone
  expect(result.frames).toBeGreaterThan(5); // (one fewer than it draws: the first one's time began before the run)
  expect(Number.isFinite(result.p95Ms)).toBe(true);
  // the aim is named as one, and lost frames are counted from time: this machine loses nearly all of them, and the card says so
  expect(result.aimFps).toBeGreaterThanOrEqual(30); expect(result.lockedFps).toBeUndefined();
  expect(Math.abs(result.missedFrames + result.frames - result.seconds * result.aimFps)).toBeLessThan(result.seconds * result.aimFps * 0.02 + 2);
  const card = page.locator('.bench-modal');
  await expect(card.locator('p')).toContainText('frames never came');
  await expect(card).toContainText(`average, aim ${result.aimFps}`);
  mkdirSync('test-results/screens', { recursive: true });
  await page.screenshot({ path: 'test-results/screens/perf-run.png' });
  expect(result.drawCalls).toBeLessThanOrEqual(100);
  // the number used to be whatever the last frame drew; now it's the whole run: its average, and its heaviest frame (the same limit as any view)
  expect(result.trianglesMean).toBeGreaterThan(10_000);
  expect(result.trianglesMean).toBeLessThanOrEqual(250_000);
  expect(result.triangles).toBeLessThanOrEqual(320_000);
});

test('full performance check: every part runs and the result comes up', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?bench=lab&part=1');
  await page.waitForFunction(() => (window as any).__aural?.lab, null, { timeout: 220_000 });
  const r = await page.evaluate(() => (window as any).__aural.lab);
  console.log('LAB', JSON.stringify(r));
  mkdirSync('test-results/screens', { recursive: true });
  await page.screenshot({ path: 'test-results/screens/perf-check.png' });
  expect(r.parts.map((p: any) => p.id)).toEqual(['normal', 'noHud', 'noRadar', 'noAgents', 'noGun', 'flatPaint', 'scale70', 'asHigh', 'asLighter', 'cost']);
  expect(r.map).toBeTruthy();
  for (const p of r.parts.slice(0, -1)) { expect(p.missed).toBeGreaterThanOrEqual(0); expect(p.avgFps).toBeGreaterThan(0); }
  for (const p of r.parts.slice(-1)) { expect(p.times).toBeGreaterThan(0); expect(p.msPerPicture[0]).toBeGreaterThan(0); }
  expect(errors).toEqual([]);
});

test('a performance check started from Settings in the lobby leaves the lobby and runs, and a trial setting left on the phone changes nothing', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('aural.edges', 'new')); // (the new edges, tried on 30 Dec 2026)
  await page.goto('./?part=0.2');
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.ready && document.body.dataset.base === 'lobby' && a.texturesReady(); }, null, { timeout: 120_000 });
  await page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  await page.locator('.st-cat[data-cat=performance]').click();
  await page.locator('.st-row[data-id=lab] button').click();
  await page.waitForFunction(() => document.body.dataset.base === 'play', null, { timeout: 60_000 });
  expect(await page.evaluate(() => { const g = (window as any).__aural.gfx; return [g.look.msaa, g.rt.samples]; })).toEqual([true, 4]);
  const n = await page.evaluate(() => (window as any).__aural.stats.totalFrames);
  await page.waitForFunction((k) => (window as any).__aural.stats.totalFrames > k + 3, n, { timeout: 60_000 }); // it draws, so it counts
});

test('lost frames check: plays by itself on High, asks the chip in six ways, and leaves the game as it was', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // what is set before it begins (it puts more bots on the map while it runs)
  await page.addInitScript(() => { const t = setInterval(() => { const a = (window as any).__aural; if (!a) return; clearInterval(t); (window as any).before = { render: JSON.stringify(a.tuning.render), bots: JSON.stringify(a.tuning.bots) }; }, 1); });
  await page.goto('./?bench=ask&part=0.2');
  await page.waitForFunction(() => (window as any).__aural?.sim?.match, null, { timeout: 120_000 });
  expect(await page.evaluate(() => (window as any).__aural.sim.actors.length)).toBe(10); // a real five a side
  await page.waitForFunction(() => (window as any).__aural?.ask, null, { timeout: 380_000 });
  const r = await page.evaluate(() => (window as any).__aural.ask);
  console.log('ASK', JSON.stringify(r));
  expect(r.results.map((x: any) => x.id)).toEqual(['now', 'marker', 'fifth', 'few', 'always', 'awake']);
  for (const x of r.results) { expect(x.byRound.split(' ').length, x.id).toBe(5); expect(x.frames, x.id).toBeGreaterThanOrEqual(5); }
  const asks = Object.fromEntries(r.results.map((x: any) => [x.id, x.asksPerFrame]));
  expect([asks.now, asks.marker, asks.awake]).toEqual([0, 0, 0]); expect(asks.few).toBeGreaterThan(0); expect(asks.always).toBeGreaterThan(0);
  const after = await page.evaluate(() => { const a = (window as any).__aural; return { render: JSON.stringify(a.tuning.render), bots: JSON.stringify(a.tuning.bots), match: !!a.sim.match, god: a.sim.you.godMode, msaa: a.gfx.look.msaa === a.tuning.render.msaa }; });
  expect(after).toEqual({ ...(await page.evaluate(() => (window as any).before)), match: false, god: false, msaa: true });
  await expect(page.locator('.bench-modal')).toContainText('frames');
  await page.screenshot({ path: 'test-results/screens/ask-check.png' });
  expect(errors).toEqual([]);
});
