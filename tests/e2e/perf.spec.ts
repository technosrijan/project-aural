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
  expect(result.frames).toBeGreaterThan(6);
  expect(Number.isFinite(result.p95Ms)).toBe(true);
  expect(result.drawCalls).toBeLessThanOrEqual(100);
  expect(result.triangles).toBeLessThanOrEqual(250000);
});
