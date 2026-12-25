import { expect, test, type Page } from '@playwright/test';

// the lobby's glass, at an iPhone 15's own size (pictures for review)
const errors: string[] = [];
async function open(page: Page, map: string): Promise<(name: string) => Promise<void>> {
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
  await page.goto(`./?map=${map}`);
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 90000 });
  await page.waitForFunction(() => { let on = false; (window as any).__aural.gfx.scene.traverse((o: any) => { if (o.name === 'world' && o.material.uniforms?.uHiOn?.value) on = true; }); return on; }, null, { timeout: 120000 });
  return async (name) => {
    const n = await page.evaluate(() => (window as any).__aural.menuFrames());
    await page.waitForFunction((k) => (window as any).__aural.menuFrames() > k, n + 12, { timeout: 90000 });
    await page.screenshot({ path: `test-results/screens/glass-${map}-${name}.png` });
  };
}
const squad = (page: Page, on: boolean) => page.evaluate((on) => (window as any).__aural.lobbyParty(on ? [1, 6, 0, 7] : [], on ? ['Riju', 'Arnab the Great', 'Sohini', 'Dev'] : []), on);
/** everything on the Play tab: inside the screen, and nothing on top of anything else */
const apart = (page: Page) => page.evaluate(() => {
  const all = ['.lb-brand', '.lb-tabs', '.lb-me', '.lb-icons', '.lb-ds', '.lb-cap', '.lb-together', '.lb-change', '.lobby .play', '.lb-plate'].flatMap((q) => [...document.querySelectorAll<HTMLElement>(q)]
    .filter((e) => getComputedStyle(e).opacity !== '0' && e.offsetWidth).map((e) => ({ q: q === '.lb-plate' ? e.textContent! : q, r: e.getBoundingClientRect() }))), bad: string[] = [];
  all.forEach((a, i) => {
    if (a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight) bad.push(`${a.q} off the screen`);
    for (const b of all.slice(i + 1)) if (!(b.q === '.lb-cap' && a.r.bottom <= b.r.bottom + 4 && a.r.left >= b.r.left - 1 && a.r.right <= b.r.right + 1) && a.r.left < b.r.right - 0.5 && b.r.left < a.r.right - 0.5 && a.r.top < b.r.bottom - 0.5 && b.r.top < a.r.bottom - 0.5) bad.push(`${a.q} on ${b.q}`);
  });
  return bad;
});

test('glass lobby up close, the strip opened, a full room and the other tabs', async ({ page }) => {
  test.setTimeout(700_000);
  const shot = await open(page, 'jantar');
  await shot('alone');
  expect(await apart(page)).toEqual([]);
  // slim, but 44 points to a thumb: what a tap finds that far up and down the middle of each button
  const taps = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lb-tabs button, .lb-icons .ss-act, .lb-ds')].map((b) => {
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2; let y0 = 99, y1 = -1;
    for (let y = 0; y < 120; y++) if (b.contains(document.elementFromPoint(x, y + 0.5))) { y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    return { b: b.dataset.tab ?? b.dataset.a, tall: y1 - y0, wide: Math.round(r.width) };
  }));
  for (const t of taps) { expect(t.tall, JSON.stringify(t)).toBeGreaterThanOrEqual(44); expect(t.wide, JSON.stringify(t)).toBeGreaterThanOrEqual(44); }
  const top = await page.evaluate(() => { const c = [...document.querySelectorAll('.lb-cap')].map((e) => e.getBoundingClientRect()); return { down: c[0].bottom / innerHeight, area: c.reduce((n, r) => n + r.width * r.height, 0) / innerWidth / innerHeight, gap: c[1].left - c[0].right }; });
  console.log('top', JSON.stringify(top), JSON.stringify(taps));
  expect(top.down).toBeLessThan(0.11);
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

test('glass lobby top leaves every agent and every gun clear', async ({ page }) => {
  test.setTimeout(900_000);
  await open(page, 'kora');
  const worst: string[] = [];
  for (const h of [393, 340]) {
    await page.setViewportSize({ width: 852, height: h });
    await page.evaluate(() => { (window as any).__aural.gfx.forceScale = 0.15; (window as any).__aural.stepFrames(3); });
    const got = await page.evaluate(() => {
      const a = (window as any).__aural, bar = document.querySelector('.lb-cap')!.getBoundingClientRect().bottom, out: { agent: number; gun: string; head: number; tip: number }[] = [];
      for (let g = 0; g < a.sim.defs.length; g++) for (let i = 0; i < 8; i++) out.push({ agent: i, gun: a.sim.defs[g].name, ...a.lobbyTops(i, g) });
      return { bar, out };
    });
    const by = got.out.filter((o) => o.tip >= 0).sort((x, y) => x.tip - y.tip);
    console.log(h, 'bar', got.bar, 'head', Math.min(...got.out.map((o) => o.head)), JSON.stringify(by.slice(0, 24).map((o) => [o.agent, o.gun, o.tip])));
    for (const o of got.out) if (o.head < got.bar || (o.tip >= 0 && o.tip < got.bar)) worst.push(`${h}: agent ${o.agent} ${o.gun} head ${o.head} tip ${o.tip}`);
  }
  expect(worst).toEqual([]);
});

test('glass lobby on every map', async ({ page }) => {
  test.setTimeout(1500_000);
  for (const map of ['piazza', 'cayo', 'relay', 'hanabi', 'bazaar', 'kora', 'taj']) {
    const shot = await open(page, map);
    await shot('alone');
    if (map !== 'relay' && map !== 'cayo') continue;
    await squad(page, true); await shot('squad');
    expect(await apart(page)).toEqual([]);
  }
  expect(errors).toEqual([]);
});
