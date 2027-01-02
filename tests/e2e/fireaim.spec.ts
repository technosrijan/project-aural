import { expect, test } from '@playwright/test';

// real touches on the real buttons, with the frames turned by hand so a slow machine sees what a phone does
// full magazines (src/arsenal/catalog.ts)
const TEMPEST = 28, LONGSHOT = 4, BULWARK = 6;

test('fire button aims: the setting, a rifle, a sniper, a shotgun, and the buttons as they were', async ({ page }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 10, null, { timeout: 60000 });
  await page.evaluate(() => {
    const a = (window as any).__aural, w = window as any;
    a.tuning.hud.fireLeft.visible = true; a.hud.layout(); a.setView(0, 0); a.sim.you.godMode = true; a.gfx.forceScale = 0.15;
    const at = (id: string) => { const r = document.querySelector(`.hud-${id}`)!.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
    const ids: Record<string, number> = { fire: 41, fireLeft: 42, ads: 43, reload: 44 };
    w.touch = (type: string, id: string) => document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(type, { ...at(id), pointerId: ids[id], pointerType: 'touch', bubbles: true, cancelable: true }));
    w.gun = (key: string, mag?: number) => {
      const p = a.sim.you, g = a.sim.defs.findIndex((d: any) => d.name === key);
      p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = p.w.reloadT = 0; if (mag !== undefined) p.w.mag[0] = mag;
      a.controls.ads = false; a.stepFrames(17);
    };
    w.is = () => { const p = a.sim.you; return { mag: p.w.mag[0], ads: a.controls.ads, reload: p.w.reloadT > 0 }; };
    w.play = (...does: (string | number)[]) => { for (const d of does) { if (typeof d === 'number') a.stepFrames(d); else { const [t, id] = d.split(' '); w.touch(t === '+' ? 'pointerdown' : 'pointerup', id); } } return w.is(); };
    a.stepFrames(1);
  });
  const gun = (key: string, mag?: number) => page.evaluate(([k, m]) => (window as any).gun(k, m), [key, mag] as const);
  const play = (...does: (string | number)[]) => page.evaluate((d) => (window as any).play(...d), does);
  const set = (aims: string, mode = 'tap', scopes = 'both') => page.evaluate(([a, m, s]) => { const t = (window as any).__aural.tuning; t.fire.aims = a; t.fire.scopes = s; t.input.adsMode = m; }, [aims, mode, scopes] as const);
  const picked = () => page.evaluate(() => { const f = (window as any).__aural.tuning.fire; return [f.aims, f.scopes]; });

  // as it comes: snipers scope in, and for every other gun fire is only fire
  expect(await picked()).toEqual(['off', 'both']);
  await gun('Tempest');
  expect(await play('+ fire', 2)).toMatchObject({ mag: TEMPEST - 1, ads: false });
  await play('- fire', 20);

  // a sniper as it comes, from either button: a quick tap scopes in and the shot goes once the scope has settled
  for (const b of ['fire', 'fireLeft']) {
    await gun('Longshot');
    expect(await play(`+ ${b}`, 2, `- ${b}`, 3)).toMatchObject({ mag: LONGSHOT, ads: true });
    expect(await page.evaluate(() => (window as any).__aural.sim.you.w.spread)).toBeGreaterThan(0.1);
    await play(6);
    expect(await page.evaluate(() => (window as any).__aural.sim.you.w.spread)).toBeLessThan(0.1);
    expect(await play(40)).toMatchObject({ mag: LONGSHOT - 1, ads: false });
  }
  // and it can be called off on its way
  await gun('Longshot');
  expect(await play('+ fire', 2, '- fire', 2, '+ ads', '- ads', 40)).toMatchObject({ mag: LONGSHOT, ads: false });

  // the settings are in Controls
  await page.evaluate(() => { const a = (window as any).__aural; a.controls.onAction('settings'); });
  await page.locator('.st-cat[data-cat=controls]').click();
  await page.locator('.settings .st-row[data-id=fire-aims]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/fire-aims-setting.png' });
  await page.locator('.settings .st-row[data-id=fire-aims] button', { hasText: 'Right' }).click();
  expect(await picked()).toEqual(['right', 'both']);
  // neither moves the other
  await page.locator('.settings .st-row[data-id=fire-scopes]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/fire-scopes-setting.png' });
  await page.locator('.settings .st-row[data-id=fire-scopes] button', { hasText: 'Off' }).click();
  expect(await picked()).toEqual(['right', 'off']);
  await page.locator('.settings .st-row[data-id=fire-aims] button', { hasText: 'Left' }).click();
  expect(await picked()).toEqual(['left', 'off']);
  await page.locator('.settings .st-row[data-id=fire-aims] button', { hasText: 'Right' }).click();
  await page.evaluate(() => { const a = (window as any).__aural; a.controls.onAction('settings'); a.stepFrames(2); });

  // rifles aim and snipers don't: the press fires a sniper from the hip, and a rifle still aims
  await gun('Longshot');
  expect(await play('+ fire', 2)).toMatchObject({ mag: LONGSHOT - 1, ads: false });
  await play('- fire', 5);
  // snipers on the left button only
  await set('off', 'tap', 'left'); await gun('Longshot');
  expect(await play('+ fireLeft', 20)).toMatchObject({ mag: LONGSHOT, ads: true });
  await play('+ reload', '- reload', '- fireLeft', 10); await gun('Longshot');
  expect(await play('+ fire', 2)).toMatchObject({ mag: LONGSHOT - 1, ads: false });
  await play('- fire', 5); await set('right', 'tap', 'off');

  // a rifle: the sights first, then the shots; let go, and they are on their way down in the very next frame
  await gun('Tempest');
  expect(await play('+ fire', 3)).toMatchObject({ mag: TEMPEST, ads: true });
  const spray = await play(30);
  expect(spray.mag).toBeLessThan(TEMPEST - 2); expect(spray.ads).toBe(true);
  expect((await play('- fire', 1)).ads).toBe(false);
  expect(await page.evaluate(() => { const a = (window as any).__aural; a.stepFrames(9); return a.vm.adsWeight; })).toBe(0);
  // quick taps from the hip: each gives its shot, however short, and leaves no sights up
  for (const n of [1, 3, 5]) {
    await gun('Tempest');
    expect(await play('+ fire', n, '- fire', 3)).toMatchObject({ mag: TEMPEST - 1, ads: false });
  }
  // tapped faster than the gun can fire: the second shot still comes, aimed
  await gun('Tempest');
  expect(await play('+ fire', 1, '- fire', 1, '+ fire', 1, '- fire', 12)).toMatchObject({ mag: TEMPEST - 2, ads: false });
  // the left one is still only a fire button, and with both down the gun never waits
  await gun('Tempest');
  expect(await play('+ fireLeft', 2)).toMatchObject({ mag: TEMPEST - 1, ads: false });
  expect((await play('+ fire', 3)).ads).toBe(true);
  expect((await play('- fireLeft', '- fire', 30)).ads).toBe(false);
  // whoever was aiming with the aim button still is, in every mode of it
  for (const mode of ['tap', 'hold', 'mixed']) {
    await set('right', mode); await gun('Tempest');
    // (down and up in one go: on a slow machine a tap over two calls is a long press)
    if (mode === 'hold') await play('+ ads'); else await play('+ ads', '- ads');
    expect(await play(20, '+ fire', 2)).toMatchObject({ mag: TEMPEST - 1, ads: true });
    expect((await play('- fire', 40)).ads).toBe(true);
    if (mode === 'hold') await play('- ads'); else await play('+ ads', '- ads');
    expect((await play(4)).ads).toBe(false);
  }
  await set('right');
  // running: the shot stops the run, which goes on by itself once the sights are down again
  const stick = (type: string, y: number) => page.evaluate(([t, y]) => document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(t as string, { clientX: 170, clientY: y as number, pointerId: 45, pointerType: 'touch', bubbles: true, cancelable: true })), [type, y] as const);
  const running = () => page.evaluate(() => (window as any).__aural.controls.sprint);
  await gun('Tempest');
  await stick('pointerdown', 280); await stick('pointermove', 200); await stick('pointermove', 90); await play(2);
  expect(await running()).toBe(true);
  expect((await play('+ fire', 12)).ads).toBe(true);
  expect(await running()).toBe(false);
  expect((await play('- fire', 40)).ads).toBe(false);
  expect(await running()).toBe(true);
  await stick('pointerup', 90); await play(2);
  // the last round: the sights drop for the reload, and come back with the finger still down
  await gun('Tempest', 2);
  expect(await play('+ fire', 40)).toMatchObject({ mag: 0, ads: false, reload: true });
  expect((await play(130)).ads).toBe(true);
  await play('- fire', 40);

  await set('off');
  // a sniper: hold to scope in, let go to shoot; the aim button calls it off, and so does a reload
  await gun('Longshot');
  expect(await play('+ fire', 40)).toMatchObject({ mag: LONGSHOT, ads: true });
  await page.evaluate(() => { const a = (window as any).__aural; a.gfx.forceScale = 0; a.stepFrames(2); });
  await page.screenshot({ path: 'test-results/screens/fire-aims-scope.png' });
  await page.evaluate(() => { (window as any).__aural.gfx.forceScale = 0.15; });
  expect(await play('- fire', 2)).toMatchObject({ mag: LONGSHOT - 1 });
  expect((await play(30)).ads).toBe(false);
  for (const off of ['ads', 'reload']) {
    await gun('Longshot', LONGSHOT - 1); // (a full gun has nothing to reload)
    await play('+ fire', 30, `+ ${off}`, `- ${off}`, 5);
    expect(await play('- fire', 30)).toMatchObject({ mag: LONGSHOT - 1, ads: false });
  }
  // a shotgun fires on the press, from the hip
  await gun('Bulwark');
  expect(await play('+ fire', 2)).toMatchObject({ mag: BULWARK - 1, ads: false });
  await play('- fire', 5);
  expect(errors).toEqual([]);
});
