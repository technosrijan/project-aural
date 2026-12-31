import { expect, test, type Page } from '@playwright/test';

// what a player sees when something goes wrong (src/platform/trouble.ts), and what isn't drawn because nobody can see it
const A = '(window as any).__aural';
const lobby = async (page: Page) => { await page.goto('./'); await page.waitForFunction(`${A}?.bootDone?.() && ${A}.menuFrames() > 3`, null, { timeout: 90_000 }); };
const lose = (page: Page) => page.evaluate(() => { (window as any).stays = 1; (window as any).__aural.gfx.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });

test('trouble: with the graphics chip taken away the lobby starts again by itself, and a match says so', async ({ page }) => {
  test.setTimeout(240_000);
  await lobby(page);
  await lose(page);
  await page.waitForFunction(`!window.stays && ${A}?.bootDone?.() && ${A}.menuFrames() > 3`, null, { timeout: 90_000 });
  // a second time so soon after isn't tried again and again
  await lose(page);
  await expect(page.locator('.oops')).toContainText('The picture was lost', { timeout: 10_000 });
  await page.goto('./?autostart=match&mode=tdm'); await page.waitForFunction(`${A}?.sim?.match && ${A}.stats.totalFrames > 5`, null, { timeout: 120_000 });
  await lose(page);
  const card = page.locator('.oops'); await expect(card).toContainText('Your progress is saved', { timeout: 10_000 });
  await page.screenshot({ path: 'test-results/screens/trouble-picture-lost.png' });
  await card.locator('button', { hasText: 'Start again' }).dispatchEvent('click');
  await page.waitForFunction(`!window.stays && ${A}?.sim?.match`, null, { timeout: 120_000 });
});

test('trouble: one error is only noted, a game that fails on every frame says it has stopped', async ({ page }) => {
  test.setTimeout(180_000);
  await lobby(page);
  await page.evaluate(() => { setTimeout(() => { throw new Error('once'); }, 0); void Promise.reject(new Error('and once more')); });
  await page.waitForTimeout(1500); await expect(page.locator('.oops')).toHaveCount(0);
  await page.evaluate(() => { (window as any).__aural.gfx.render = () => { throw new Error('again and again'); }; });
  await expect(page.locator('.oops')).toContainText('The game has stopped', { timeout: 60_000 });
  await expect(page.locator('.oops')).toHaveCount(1);
});

test('Settings hide the game, so it isn’t drawn under them, and it is there again at once', async ({ page }) => {
  test.setTimeout(180_000);
  await lobby(page);
  await page.evaluate(() => { const g = (window as any).__aural.gfx, was = g.render.bind(g); (window as any).drawn = 0; g.render = (o: unknown) => { (window as any).drawn++; was(o); }; });
  const drawn = () => page.evaluate(() => (window as any).drawn as number);
  await page.locator('.lb-gear, [aria-label="Settings"]').first().dispatchEvent('click'); await expect(page.locator('.settings')).toBeVisible();
  await page.waitForTimeout(1500); const a = await drawn(); await page.waitForTimeout(2000); expect(await drawn()).toBe(a);
  // who else's work is in it
  await page.locator('.st-rail button', { hasText: 'Interface' }).dispatchEvent('click');
  await page.locator('.st-row, .st-body > *', { hasText: 'Credits and licences' }).last().locator('button', { hasText: 'Show' }).dispatchEvent('click');
  const text = page.locator('.bench-modal textarea'); await expect(text).toHaveValue(/three[\s\S]*MIT[\s\S]*Chakra Petch[\s\S]*Open Font License/i, { timeout: 15_000 });
  await page.screenshot({ path: 'test-results/screens/credits.png' });
  await page.waitForFunction((n) => (window as any).drawn > n + 2, a, { timeout: 30_000 });
});
