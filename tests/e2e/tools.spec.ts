import { expect, test } from '@playwright/test';

// what belongs to testing the game stays out of a player's sight, and whoever knows the way finds it
test('hidden tools: a player sees none of them, seven taps on the version bring them, and they go away again', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { (window as any).copied = t; } } }); });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10, null, { timeout: 90_000 });
  const a = (f: string) => page.evaluate((c) => new Function('a', `return ${c}`)((window as any).__aural), f);
  const open = () => page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  // in the fight: no button for the overlay, no key for it, and a phone that had the overlay on doesn't show it
  await expect(page.locator('.hud-debug')).toBeHidden(); await expect(page.locator('.hud-settings')).toBeVisible();
  await a("a.controls.onAction('debug')"); await expect(page.locator('#debug')).toBeHidden();
  await a('a.hud.setEditing(true)'); await expect(page.locator('.hud-debug')).toBeHidden(); await a('a.hud.setEditing(false)');
  await open();
  const st = page.locator('.settings'), seen: string[] = [];
  const cats = await st.locator('.st-cat').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.cat!));
  expect(cats).toEqual(['gameplay', 'controls', 'graphics', 'audio', 'interface', 'help', 'save']);
  for (const adv of ['adv', 'std']) for (const c of cats) { await st.locator(`.st-mode [data-m=${adv}]`).dispatchEvent('click'); await st.locator(`.st-cat[data-cat=${c}]`).dispatchEvent('click'); seen.push((await st.textContent())!); }
  expect(seen.join(' ')).not.toMatch(/benchmark|overlay|performance|webgl|webgpu|draw calls|glitch|figures|test tools/i);
  // one plain way to say that something is wrong: everything in it, nothing raw on the screen
  await st.locator('.st-cat[data-cat=help]').click();
  await page.screenshot({ path: 'test-results/screens/help.png' });
  await st.locator('.st-row[data-id=report] .st-btn').click();
  await expect(page.locator('.report')).toBeVisible(); await expect(page.locator('.report textarea')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/help-report.png' });
  await page.locator('.report [data-a=copy]').click(); await expect(page.locator('.report [data-a=copy]')).toHaveText('Copied');
  const r = JSON.parse(await page.evaluate(() => (window as any).copied)); expect(r.problem.log.length).toBeGreaterThan(0); expect(r).toHaveProperty('play'); expect(r.connection).toBe(null);
  await page.locator('.report [data-a=close]').click();
  // the way in: slow taps don't count, seven quick ones do
  await open();
  const v = st.locator('.st-row[data-id=version] .st-c');
  const taps = (n: number) => v.evaluate((e, k) => { for (let i = 0; i < k; i++) (e as HTMLElement).click(); }, n);
  await taps(6); await page.waitForTimeout(900); await taps(6); await expect(st.locator('.st-cat')).toHaveCount(7);
  await page.waitForTimeout(900); await taps(7);
  await expect(st.locator('.st-cat.on')).toHaveText('Test tools');
  for (const id of ['minute', 'connection', 'glitch', 'overlay', 'bench', 'lab', 'system']) await expect(st.locator(`.st-row[data-id=${id}]`)).toHaveCount(1);
  await page.screenshot({ path: 'test-results/screens/help-tools.png' });
  await st.locator('.st-row[data-id=overlay] .st-switch').click(); await st.locator('.st-close').click();
  await expect(page.locator('#debug')).toBeVisible(); await expect(page.locator('.hud-debug')).toBeVisible();
  // still there the next time, and gone when they are put away, with what they had on
  await page.waitForTimeout(500); await page.reload(); await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10, null, { timeout: 90_000 });
  await expect(page.locator('#debug')).toBeVisible();
  await open(); await st.locator('.st-cat[data-cat=tools]').click(); await st.locator('.st-row[data-id=tools-off] .st-btn').click();
  await expect(st.locator('.st-cat')).toHaveCount(7); await expect(st.locator('.st-cat.on')).toHaveText('Help');
  await st.locator('.st-close').click(); await expect(page.locator('#debug')).toBeHidden(); await expect(page.locator('.hud-debug')).toBeHidden();
});
