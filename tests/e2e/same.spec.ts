import { expect, test } from '@playwright/test';

// everyone plays with the same guns and movement: no page changes them, and numbers a phone still holds are never used
test('same for all: gun and movement numbers saved on the phone are ignored and cleared, the player\'s own settings stay', async ({ page }) => {
  test.setTimeout(240_000);
  const own = { look: { sensitivity: 33 }, fire: { leftDrag: true }, game: { godMode: true } };
  await page.addInitScript((o) => {
    if (sessionStorage.getItem('planted')) return;
    sessionStorage.setItem('planted', '1'); localStorage.setItem('aural:tools', '1'); // with the test tools out, too
    localStorage.setItem('aural.tuning.v2', JSON.stringify({ rev: 8, hudOpts: {}, ...o, weapons: { rifle: { rpm: 1200, damage: 150, mag: 60 }, viewKick: 0.4 }, movement: { runSpeed: 9, jumpSpeed: 10 }, fire: { ...o.fire, sprintToFireMs: 0 } }));
  }, own);
  const look = () => page.evaluate(() => { const a = (window as any).__aural, g = a.sim.gunDef(0), t = a.tuning; return { gun: [g.rpm, g.damage, g.mag], run: a.sim.move.runSpeed, jump: a.sim.move.jumpSpeed, wait: t.fire.sprintToFireMs, mine: [t.look.sensitivity, t.fire.leftDrag, t.weapons.viewKick, t.game.godMode] }; });
  await page.goto('./?autostart'); await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10, null, { timeout: 90_000 });
  const is = await look();
  expect(is).toMatchObject({ run: 6, jump: 6.3, wait: 120, mine: [33, true, 0.4, true] });
  expect(is.gun[0]).toBeLessThan(1000); expect(is.gun[1]).toBeLessThan(100); expect(is.gun[2]).toBeLessThan(40);
  await page.waitForTimeout(700);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('aural.tuning.v2')!));
  expect(kept.weapons).toEqual({ viewKick: 0.4 }); expect(kept.movement).toBeUndefined(); expect(kept.fire).toMatchObject({ leftDrag: true }); expect(kept.fire.sprintToFireMs).toBeUndefined();
  await page.reload(); await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10, null, { timeout: 90_000 });
  expect(await look()).toEqual(is);
  // no page for them in Settings, Advanced included
  await page.evaluate(() => { (window as any).__aural.tuning.prefs.advanced = true; (window as any).__aural.controls.onAction('settings'); });
  const st = page.locator('.settings'); await expect(st).toBeVisible(); await expect(st.locator('.st-cat')).toHaveCount(8);
  for (const c of await st.locator('.st-cat').all()) { await c.dispatchEvent('click'); await expect(st.locator('.st-body')).not.toContainText(/fire rate|body damage|sprint speed|gravity|export or import/i); }
  await page.screenshot({ path: 'test-results/screens/settings-no-developer.png' });
});
