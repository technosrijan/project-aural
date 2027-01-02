import { expect, test } from '@playwright/test';

// 27 Dec: "For peek, and scope i think sometimes the mixed setting feels a tad bit slow". A short peek, meant as a hold,
// was taken for a tap and stayed on. Here fingers stay down for exactly so long, whatever the machine's own speed.
test('mixed: a tap toggles, anything longer lets go when the finger does, for peek, aim and crouch', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 852, height: 393 });
  // settings saved before the hold time was one of them
  await page.addInitScript(() => { if (!localStorage.getItem('aural.tuning.v2')) localStorage.setItem('aural.tuning.v2', JSON.stringify({ rev: 99, hudOpts: {}, input: { adsMode: 'mixed', crouchMode: 'mixed', peekMode: 'mixed' } })); });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 5, null, { timeout: 60000 });
  expect(await page.evaluate(() => (window as any).__aural.tuning.input)).toEqual({ adsMode: 'mixed', crouchMode: 'mixed', peekMode: 'mixed', mixedMs: 180, adsDrag: true });
  const press = (id: string, ms: number) => page.evaluate(([id, ms]) => {
    const a = (window as any).__aural, r = document.querySelector(`.hud-${id}`)!.getBoundingClientRect(), t0 = performance.now();
    const at = (type: string, t: number) => {
      const e = new PointerEvent(type, { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 61, pointerType: 'touch', bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: t });
      document.getElementById('input-layer')!.dispatchEvent(e);
    };
    const on = () => (id === 'ads' ? a.controls.ads : a.controls[id]);
    at('pointerdown', t0);
    const down = on();
    at('pointerup', t0 + (ms as number));
    return [down, on()];
  }, [id, ms] as const);
  for (const id of ['leanL', 'leanR', 'ads', 'crouch']) {
    for (const ms of [40, 90, 150]) {
      expect(await press(id, ms), `${id}: a ${ms} ms tap turns it on`).toEqual([true, true]);
      expect(await press(id, ms), `${id}: and the next one off, at the press`).toEqual([false, false]);
    }
    for (const ms of [200, 250, 900]) expect(await press(id, ms), `${id}: ${ms} ms is a hold`).toEqual([true, false]);
  }
  // left on by a tap, a peek the other way takes over, and ends with the finger
  await press('leanL', 60);
  expect(await press('leanR', 220)).toEqual([true, false]);
  expect(await page.evaluate(() => (window as any).__aural.controls.leanL)).toBe(false);

  // its slider, in Controls under Advanced
  await page.evaluate(() => { const a = (window as any).__aural; a.tuning.prefs.advanced = true; a.controls.onAction('settings'); });
  await page.locator('.st-cat[data-cat=controls]').click();
  const row = page.locator('.settings .st-row[data-id=mixed-ms]');
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText('0.18 s');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/mixed-hold.png' });
  await row.locator('input[type=range]').evaluate((e: HTMLInputElement) => { e.value = '300'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(row).toContainText('0.30 s');
  await page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  expect(await press('leanL', 250)).toEqual([true, true]);
  expect(await press('leanL', 60)).toEqual([false, false]);
  expect(await press('leanL', 320)).toEqual([true, false]);
});
