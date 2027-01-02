import { expect, test } from '@playwright/test';
test('shipped build: starts, plays a match and runs a benchmark with no way in', async ({ page }) => {
  test.setTimeout(300_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./'); await page.waitForFunction(() => !document.getElementById('boot') && document.querySelector('.ss-act[data-a=settings]'), null, { timeout: 90_000 });
  expect(await page.evaluate(() => typeof (window as any).__aural)).toBe('undefined');
  await page.locator('.ss-act[data-a=settings]').dispatchEvent('click'); await expect(page.locator('.settings')).toBeVisible(); await page.locator('.st-mode button[data-m=adv]').dispatchEvent('click');
  await expect(page.locator('.st-cat')).toHaveCount(7); await page.screenshot({ path: 'test-results/screens/shipped-settings.png' });
  await page.goto('./?autostart=match&mode=tdm'); await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 90_000 }); await page.waitForTimeout(8000);
  await page.screenshot({ path: 'test-results/screens/shipped-match.png' });
  await page.goto('./?bench=auto&seconds=8'); await expect(page.locator('.bench-modal textarea')).toHaveValue(/avgFps/, { timeout: 150_000 });
  await page.screenshot({ path: 'test-results/screens/shipped-bench.png' });
  expect(errors).toEqual([]);
});
