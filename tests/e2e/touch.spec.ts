import { expect, test, type Page } from '@playwright/test';

/**
 * What a finger does, not what a mouse does. The game stops touches from scrolling and zooming the page
 * (platform/shell.ts); a control on a screen it forgot to leave alone still answers a mouse, and every test that
 * clicks, but is dead on a phone. So each screen is opened, and every control on it is asked whether a touch gets through.
 */
const dead = (page: Page, screen: string) => page.evaluate((q) => {
  const out: string[] = [], els = [...document.querySelectorAll<HTMLElement>(q)].flatMap((el) => [el, ...el.querySelectorAll<HTMLElement>('button, input, select, textarea, label')])
    .filter((e) => e.getClientRects().length);
  for (const el of els) for (const type of ['touchstart', 'touchmove']) {
    const e = new Event(type, { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    if (e.defaultPrevented) out.push(`${type} on ${el.tagName.toLowerCase()} ${el.className || el.dataset.a || el.dataset.k || el.textContent}`);
  }
  return { checked: els.length, out };
}, screen);
const alive = async (page: Page, screen: string, least: number) => {
  const d = await dead(page, screen);
  expect(d.out, screen).toEqual([]);
  expect(d.checked, `controls on ${screen}`).toBeGreaterThanOrEqual(least);
};

test('touch: customise, its sliders, buttons and boxes, and the share box answer a finger', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 5, null, { timeout: 60000 });
  // (the match behind it stands still: drawing it takes a slow test machine most of its time)
  await page.evaluate(() => { const a = (window as any).__aural; a.hud.setEditing(true); a.stepFrames(1); });
  const get = (path: string) => page.evaluate((p) => p.split('.').reduce((o: any, k: string) => o[k], (window as any).__aural.tuning), path);
  await alive(page, '.hud-editbar', 7);
  await alive(page, '.hud-card', 25);
  // all of it with a finger: the buttons, the boxes and the crosshair's sliders further down
  const tap = async (q: string) => { const l = page.locator(q).first(); await l.scrollIntoViewIfNeeded(); await l.tap(); };
  await tap('.hud-card [data-a=jmode][data-v=fixed]'); expect(await get('hudOpts.joystickMode')).toBe('fixed');
  await tap('.hud-card [data-a=jmode][data-v=floating]'); expect(await get('hudOpts.joystickMode')).toBe('floating');
  const snap = await get('hudOpts.snap');
  await tap('.hud-card [data-k=snap]'); expect(await get('hudOpts.snap')).toBe(!snap);
  await tap('.hud-card [data-a=xh][data-v=dot]'); expect(await get('hudOpts.crosshairStyle')).toBe('dot');
  await tap('.hud-card .swatches button:nth-child(3)');
  expect(await get('hudOpts.crosshairColor')).toBe(await page.locator('.hud-card .swatches button').nth(2).getAttribute('data-v'));
  for (const [k, p] of [['scale', 'scale'], ['gopacity', 'opacity'], ['xsize', 'crosshairSize'], ['xgap', 'crosshairGap'], ['xlen', 'crosshairLength'], ['xth', 'crosshairThickness']]) {
    const was = await get(`hudOpts.${p}`), l = page.locator(`.hud-card input[data-k=${k}]`);
    await l.scrollIntoViewIfNeeded();
    const b = (await l.boundingBox())!, [lo, hi] = [Number(await l.getAttribute('min')), Number(await l.getAttribute('max'))];
    await page.touchscreen.tap(b.x + b.width * ((was - lo) / (hi - lo) > 0.5 ? 0.2 : 0.8), b.y + b.height / 2);
    expect(await get(`hudOpts.${p}`), k).not.toBe(was);
  }
  // one control's own card, then the share box
  await page.evaluate(() => { const h = (window as any).__aural.hud; h.select('fire'); });
  await alive(page, '.hud-card', 8);
  const size = await get('hud.fire.x');
  await tap('.hud-card [data-a=nudge][data-dx="-1"]'); expect(await get('hud.fire.x')).toBeLessThan(size);
  await tap('.hud-editbar [data-a=share]');
  await expect(page.locator('.hud-modal.on')).toBeVisible();
  await alive(page, '.hud-modal', 5);
  await page.screenshot({ path: 'test-results/screens/touch-share.png' });
  await tap('.hud-modal [data-a=close]'); await expect(page.locator('.hud-modal.on')).toHaveCount(0);
  await tap('.hud-editbar [data-a=done]'); await expect(page.locator('.hud-card')).toBeHidden();
  // and over the match itself a touch is still the game's, not the page's
  expect((await dead(page, '#input-layer')).out.length).toBe(2);
});

test('touch: every other screen answers a finger too', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await alive(page, '.lobby', 10);
  for (const tab of ['agents', 'armory', 'career']) { await page.locator(`.lb-tabs [data-tab=${tab}]`).dispatchEvent('click'); await alive(page, '.lobby', 8); }
  await page.locator('.lb-tabs [data-tab=play]').dispatchEvent('click');
  await page.locator('.lb-change').dispatchEvent('click'); await alive(page, '.lb-sheet', 8);
  await page.locator('.lb-done').dispatchEvent('click');
  await page.locator('.lobby [data-a=settings]').first().dispatchEvent('click');
  await expect(page.locator('.settings')).toBeVisible();
  for (const c of await page.locator('.st-cat').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.cat!))) {
    await page.locator(`.st-cat[data-cat=${c}]`).dispatchEvent('click');
    await alive(page, '.settings', 5);
    const back = page.locator('.settings .st-row[data-id=restore] button');
    if (await back.count()) { await back.first().dispatchEvent('click'); await alive(page, '.sv', 3); await page.locator('.sv [data-a=close]').first().tap(); await expect(page.locator('.sv')).toHaveCount(0); }
  }
});
