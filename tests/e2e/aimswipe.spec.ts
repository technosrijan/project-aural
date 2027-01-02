import { expect, test } from '@playwright/test';

// 2 Jan: "There should be an option to be able to swipe on the scope button and also move the camera". A finger on the
// aim button, in each of its modes, with the frames turned by hand so a slow machine sees what a phone does.
test('aim button swipe: turns the view in every mode, a tap leaves it alone, and the setting turns it off', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 5, null, { timeout: 60000 });
  await page.evaluate(() => {
    const a = (window as any).__aural, w = window as any;
    a.tuning.aimAssist.enabled = false; a.sim.you.godMode = true; a.gfx.forceScale = 0.15; a.setView(0, 0); a.stepFrames(2);
    // a finger down on a button, moved by so many px over so many ms in six steps, and up again (or not)
    w.finger = (id: string, dx: number, dy: number, ms: number, lift = true, pointerId = 71) => {
      const r = document.querySelector(`.hud-${id}`)!.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, t0 = performance.now();
      const at = (type: string, k: number) => {
        const e = new PointerEvent(type, { clientX: x + dx * k, clientY: y + dy * k, pointerId, pointerType: 'touch', bubbles: true, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: t0 + ms * k });
        document.getElementById('input-layer')!.dispatchEvent(e);
      };
      const n0 = a.controls.lookCount, y0 = a.viewNow().yaw, p0 = a.viewNow().pitch;
      at('pointerdown', 0); a.stepFrames(1); const down = a.controls.ads;
      for (let i = 1; i <= 6; i++) { at('pointermove', i / 6); a.stepFrames(1); }
      if (lift) at('pointerup', 1);
      a.stepFrames(1);
      return { down, after: a.controls.ads, looks: a.controls.lookCount - n0, yaw: a.viewNow().yaw - y0, pitch: a.viewNow().pitch - p0 };
    };
    w.reset = (mode: string) => { a.controls.releaseAll(); a.controls.ads = false; a.tuning.input.adsMode = mode; a.setView(0, 0); a.stepFrames(3); };
  });
  const finger = (id: string, dx: number, dy: number, ms: number, lift = true) => page.evaluate((v) => (window as any).finger(...v), [id, dx, dy, ms, lift] as const);
  const reset = (mode: string) => page.evaluate((m) => (window as any).reset(m), mode);

  for (const [mode, stays] of [['tap', true], ['hold', false], ['mixed', false]] as const) {
    await reset(mode);
    const r = await finger('ads', -72, 30, 400);
    expect(r, mode).toMatchObject({ down: true, after: stays });
    expect(r.yaw, `${mode}: left`).toBeGreaterThan(0.05);
    expect(r.pitch, `${mode}: down`).toBeLessThan(-0.01);
    // a tap whose finger rolls a little leaves the crosshair where it was
    await reset(mode);
    const t = await finger('ads', 4, 3, 60);
    expect([t.yaw, t.pitch], `${mode}: a tap`).toEqual([0, 0]);
    expect(t).toMatchObject({ down: true, after: mode !== 'hold' });
  }
  // as far as the same swipe on the open screen, but for the first step that says it is a swipe
  await reset('hold');
  const far = (await finger('ads', -120, 0, 400)).yaw;
  const full = await page.evaluate(() => { const a = (window as any).__aural; return (120 / a.pxPerCm()) * a.tuning.look.sensitivity * a.tuning.look.adsMult * Math.PI / 180; });
  expect(far).toBeLessThan(full); expect(far).toBeGreaterThan(full * 0.8);

  // a sniper's shot held on the fire button: a tap on aim still calls it off, and the view stays put
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.you, w = window as any;
    w.reset('tap'); p.w.gun[0] = a.sim.defs.findIndex((d: any) => d.name === 'Longshot'); p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = p.w.reloadT = 0; a.stepFrames(3);
    const r = document.querySelector('.hud-fire')!.getBoundingClientRect();
    w.fire = (type: string) => document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(type, { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 72, pointerType: 'touch', bubbles: true, cancelable: true }));
    w.fire('pointerdown'); a.stepFrames(25);
  });
  const mag = await page.evaluate(() => { const a = (window as any).__aural; return a.controls.ads ? a.sim.you.w.mag[0] : -1; });
  expect(mag).toBeGreaterThan(0);
  // (a scope wanders by itself a little, so here the swipes are counted)
  expect(await finger('ads', 3, 2, 60)).toMatchObject({ down: false, after: false, looks: 0 });
  expect(await page.evaluate(() => { const a = (window as any).__aural; (window as any).fire('pointerup'); a.stepFrames(30); return a.sim.you.w.mag[0]; })).toBe(mag);

  // the setting, in Controls
  await page.evaluate(() => { const a = (window as any).__aural; (window as any).reset('hold'); a.stepFrames(0); a.controls.onAction('settings'); });
  await page.locator('.st-cat[data-cat=controls]').click();
  const row = page.locator('.settings .st-row[data-id=ads-drag]');
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/aim-swipe-setting.png' });
  await row.locator('button, input').first().click({ force: true });
  expect(await page.evaluate(() => (window as any).__aural.tuning.input.adsDrag)).toBe(false);
  await page.evaluate(() => { const a = (window as any).__aural; a.controls.onAction('settings'); a.stepFrames(3); });
  expect(await finger('ads', -72, 30, 400)).toMatchObject({ down: true, after: false, yaw: 0, pitch: 0 });
  expect(errors).toEqual([]);
});
