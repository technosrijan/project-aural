import { expect, test, type Page } from '@playwright/test';

// the lobby's two looks on trial (?look=), at an iPhone 15's own size (pictures for review)
const errors: string[] = [];
async function open(page: Page, look: string, map: string): Promise<(name: string) => Promise<void>> {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => {
    (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: -90 }); Object.defineProperty(navigator, 'standalone', { value: true });
    if (sessionStorage.getItem('put')) return; sessionStorage.setItem('put', '1');
    const d = new Date(), day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    const put: Record<string, string> = {
      'aural.setup': '1', 'aural.name': 'Sriracha', 'aural.lobbyGun': 'verdict', 'aural.menu': JSON.stringify({ kind: 'tdm', size: 5 }),
      'aural.profile': JSON.stringify({ agent: 4, xp: 6705, seenXp: 6705, matches: 12, wins: 7, kills: 90, deaths: 60, heads: 22, best: 14, daily: { day, list: [
        { id: 'rounds', text: 'Win 5 rounds in Strike, Retake or Duel', goal: 5, prog: 0, xp: 450, done: false }, { id: 'play', text: 'Finish 3 matches', goal: 3, prog: 1, xp: 500, done: false },
        { id: 'retake', text: 'Play a match of Retake', goal: 1, prog: 0, xp: 350, done: false }] } }),
    };
    for (const k in put) localStorage.setItem(k, put[k]);
  });
  await page.goto(`./?map=${map}&look=${look}`);
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 90000 });
  await page.waitForFunction(() => { let on = false; (window as any).__aural.gfx.scene.traverse((o: any) => { if (o.name === 'world' && o.material.uniforms?.uHiOn?.value) on = true; }); return on; }, null, { timeout: 120000 });
  return async (name) => {
    const n = await page.evaluate(() => (window as any).__aural.menuFrames());
    await page.waitForFunction((k) => (window as any).__aural.menuFrames() > k, n + 12, { timeout: 90000 });
    await page.screenshot({ path: `test-results/screens/look-${look}-${map}-${name}.png` });
  };
}
const squad = (page: Page, on: boolean) => page.evaluate((on) => (window as any).__aural.lobbyParty(on ? [1, 6, 0, 7] : [], on ? ['Riju', 'Arnab the Great', 'Sohini', 'Dev'] : []), on);
/** everything on the Play tab: inside the screen, and nothing on top of anything else */
const apart = (page: Page) => page.evaluate(() => {
  const all = ['.lb-brand', '.lb-tabs', '.lb-me', '.lb-icons', '.lb-ds', '.lb-together', '.lb-change', '.lobby .play', '.lb-plate'].flatMap((q) => [...document.querySelectorAll<HTMLElement>(q)]
    .filter((e) => getComputedStyle(e).opacity !== '0' && e.offsetWidth).map((e) => ({ q: q === '.lb-plate' ? e.textContent! : q, r: e.getBoundingClientRect() }))), bad: string[] = [];
  all.forEach((a, i) => {
    if (a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight) bad.push(`${a.q} off the screen`);
    for (const b of all.slice(i + 1)) if (a.r.left < b.r.right - 0.5 && b.r.left < a.r.right - 0.5 && a.r.top < b.r.bottom - 0.5 && b.r.top < a.r.bottom - 0.5) bad.push(`${a.q} on ${b.q}`);
  });
  return bad;
});

for (const look of ['glass', 'cards']) {
  test(`looks up close: ${look}, the strip opened, a full room and the other tabs`, async ({ page }) => {
    test.setTimeout(900_000);
    const shot = await open(page, look, 'jantar');
    await shot('alone');
    expect(await apart(page)).toEqual([]);
    await page.locator('.lb-ds').click();
    await expect(page.locator('.lb-daily-drop')).toBeVisible();
    await expect(page.locator('.lb-ch')).toHaveCount(3);
    await shot('daily');
    await page.mouse.click(430, 200);
    await expect(page.locator('.lb-daily-drop')).toBeHidden();
    await squad(page, true);
    await shot('squad');
    expect(await apart(page)).toEqual([]);
    await squad(page, false);
    for (const tab of ['agents', 'armory', 'career']) { await page.locator(`.lb-tabs [data-tab=${tab}]`).click(); await shot(tab); }
    expect(errors).toEqual([]);
  });
  test(`looks on every map: ${look}`, async ({ page }) => {
    test.setTimeout(1500_000);
    for (const map of ['piazza', 'cayo', 'relay', 'hanabi', 'bazaar', 'kora', 'taj']) {
      const shot = await open(page, look, map);
      await shot('alone');
      if (map !== 'relay' && map !== 'cayo') continue;
      await squad(page, true); await shot('squad');
      expect(await apart(page)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
