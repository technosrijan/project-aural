import { test } from '@playwright/test';
test('old board: the scoreboard as it was', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  await page.goto('./?autostart=match&mode=tdm&size=4&map=hanabi');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 60000 });
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim, p = sim.you, s = sim.player;
    p.godMode = true; s.pos.set(-3.5, 0.1, 38); s.prevPos.copy(s.pos); a.setView(0, 0.03);
    sim.actors.forEach((b: any, i: number) => { if (b !== p) { b.brain = null; b.godMode = true; } b.kills += [14, 9, 11, 6, 12, 8, 9, 5][i % 8]; b.deaths += [7, 9, 10, 11, 8, 12, 9, 10][i % 8]; });
    sim.match.score[0] = 39; sim.match.score[1] = 35;
  });
  await page.waitForTimeout(700);
  await page.locator('.m-bar').dispatchEvent('pointerdown');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/old-board.png' });
});
