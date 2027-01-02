import { test, expect, type Page } from '@playwright/test';
import { kept, lobbyUp, nextVersion, serve, type Site } from './server';

// A player opens the game and there is a newer version, or there isn't, or nobody answers (src/platform/update.ts)
const at = (page: Page) => page.evaluate(() => (window as any).__build.at as number);
const title = (page: Page) => page.locator('#boot.up #up-title');
const shot = (page: Page, n: string) => page.screenshot({ path: `test-results/screens/update-${n}.png` });
const away = (page: Page) => page.evaluate(() => { // put aside for half a minute, and back
  const now = Date.now; Date.now = () => now() + 30_000; document.dispatchEvent(new Event('visibilitychange')); });

/** a phone that has this version, whole */
async function phone(page: Page, s: Site, size = { width: 852, height: 393 }): Promise<number> {
  await page.setViewportSize(size);
  await page.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  await page.routeWebSocket(/^wss:/, (ws) => ws.close());
  await page.goto(s.url);
  await lobbyUp(page); await kept(page);
  return at(page);
}
/** the lobby is there and nobody was asked anything */
const straightIn = async (page: Page) => { await lobbyUp(page); await expect(page.locator('#boot')).toHaveCount(0); };

test('update: opened with a newer version out, the game asks before anything can be played, and comes back as the new one', async ({ page }) => {
  test.setTimeout(400_000);
  const s = await serve(), was = await phone(page, s), next = nextVersion();
  s.dir = next.dir; s.asked.length = 0;
  await page.goto(`${s.url}?map=kora`);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await expect(page.locator('#up-say')).toContainText('less than 1 MB');
  await page.waitForTimeout(700); await shot(page, 'ask');
  // the game has loaded behind it, and still waits; a tap beside the button does nothing
  await page.waitForFunction(() => (window as any).__aural?.texturesReady?.() && (window as any).__boot.finished, null, { timeout: 90_000 });
  await page.waitForTimeout(2500);
  await page.touchscreen.tap(700, 120);
  await expect(title(page)).toHaveText('Update to play'); expect(await at(page)).toBe(was);
  await expect(page.locator('#up-skip')).toBeHidden();
  await page.locator('#up-go').tap();
  await page.waitForFunction((a) => (window as any).__build?.at === a, next.at, { timeout: 60_000 });
  await straightIn(page);
  expect(await page.evaluate(() => [location.search, (window as any).__aural.mapId, localStorage.getItem('aural.setup')])).toEqual(['?map=kora', 'kora', '1']);
  // only what changed came down
  expect([...new Set(s.asked)].filter((p) => !/(version\.json|sw\.js)$/.test(p)).sort()).toEqual(['agents/face-0.webp', 'assets/new-abcdefg1.js', 'index.html'].map((p) => `/project-aural/${p}`));
  // and the files only the version before had are gone, so the phone holds one game, not two
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('aural-files')).keys()).filter((r) => r.url.includes('index.html')).length)).toBe(1);
  // opened again: nothing to ask, and it starts with no internet
  await page.goto(s.url); await straightIn(page); expect(await at(page)).toBe(next.at);
  await s.stop();
  await page.goto(s.url); await straightIn(page); expect(await at(page)).toBe(next.at);
});

test('update: with nothing newer, no answer, or no internet, the game opens as ever', async ({ page }) => {
  test.setTimeout(400_000);
  const s = await serve(), was = await phone(page, s);
  const opened = async (name: string) => {
    await page.goto(s.url); await straightIn(page); expect(await at(page)).toBe(was);
    const ms = await page.evaluate(() => { const e = performance.getEntriesByType('resource').find((r) => /version\.json/.test(r.name)) as PerformanceResourceTiming | undefined, n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      return { asked: Math.round(e?.startTime ?? -1), answered: Math.round(e?.responseEnd ?? -1), page: Math.round(n.responseEnd), free: Math.round((window as any).__clearAt ?? -1) }; });
    console.log(`${name}: ${JSON.stringify(ms)}`); return ms;
  };
  await page.addInitScript(() => { const look = () => { if ((window as any).__update?.clear) (window as any).__clearAt = performance.now(); else setTimeout(look, 10); }; look(); });
  await opened('nothing newer');
  // going back to an older state of the code is a later build, so only a later one counts
  const old = nextVersion(-5); s.dir = old.dir; await opened('an older one on the server'); s.dir = 'dist';
  // the server takes the question and never answers (a train, a tunnel): a few seconds, no more
  s.hang = /version\.json/; const t = await opened('no answer'); expect(t.free).toBeGreaterThan(2500); expect(t.free).toBeLessThan(process.env.CI ? 15_000 : 6000); s.hang = null;
  s.garble = null; await s.stop(); await opened('no internet');
});

test('update: a download that breaks off, or brings the wrong file, never changes the game; play on and get it next time', async ({ page }) => {
  test.setTimeout(400_000);
  const s = await serve(), was = await phone(page, s), next = nextVersion(2);
  s.dir = next.dir; s.garble = /assets\/new-/;
  await page.goto(s.url);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await page.locator('#up-go').tap();
  await expect(title(page)).toHaveText('The update didn’t arrive', { timeout: 60_000 });
  await page.waitForTimeout(400); await shot(page, 'failed');
  s.garble = null; s.drop = /assets\/new-/;
  await page.locator('#up-go').tap();
  await expect(title(page)).toHaveText('Updating Aural');
  await page.waitForTimeout(300); await shot(page, 'getting');
  await expect(title(page)).toHaveText('The update didn’t arrive', { timeout: 60_000 });
  await page.locator('#up-skip').tap();
  await straightIn(page); expect(await at(page)).toBe(was);
  // (still the version they had, whole: the half that came is not used)
  await page.goto(`${s.url}?autostart=match&mode=tdm&size=3`);
  await page.waitForFunction(() => (window as any).__aural?.match?.()?.kind === 'tdm', null, { timeout: 90_000 }); expect(await at(page)).toBe(was);
  s.drop = null; s.asked.length = 0;
  await page.goto(s.url);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await page.locator('#up-go').tap();
  await page.waitForFunction((a) => (window as any).__build?.at === a, next.at, { timeout: 60_000 }); await straightIn(page);
  expect(s.asked.filter((p) => /face-0|index\.html/.test(p))).toEqual([]); // had come the first time
  await s.stop();
});

test('update: on a slow line the player can go on with what they have', async ({ page }) => {
  test.setTimeout(300_000);
  const s = await serve(), was = await phone(page, s, { width: 667, height: 375 }), next = nextVersion(3);
  s.dir = next.dir; s.hang = /assets\/new-/;
  await page.goto(s.url);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await page.waitForTimeout(600); await shot(page, 'ask-small');
  await page.locator('#up-go').tap();
  await expect(page.locator('#up-skip')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#up-say')).toContainText('slow'); await shot(page, 'slow-small');
  for (const q of ['#up-skip', '#up-say', '#up-title']) await expect(page.locator(q)).toBeInViewport({ ratio: 1 });
  await page.locator('#up-skip').tap();
  await straightIn(page); expect(await at(page)).toBe(was);
  await s.stop();
});

test('update: an app that comes back from the background asks in the lobby, and never under a match', async ({ page }) => {
  test.setTimeout(400_000);
  const s = await serve(), was = await phone(page, s), next = nextVersion(4);
  await page.goto(`${s.url}?autostart=match&mode=tdm&size=3`);
  await page.waitForFunction(() => (window as any).__aural?.match?.(), null, { timeout: 90_000 });
  s.dir = next.dir; s.asked.length = 0;
  await away(page);
  await expect.poll(() => s.asked.some((p) => /version\.json/.test(p)), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => !!(window as any).__aural.match() && !document.getElementById('boot'))).toBe(true);
  await page.evaluate(() => { history.replaceState(null, '', location.pathname); (window as any).__aural.menu(); });
  await expect(title(page)).toHaveText('Update to play', { timeout: 30_000 });
  await page.waitForTimeout(900); await shot(page, 'over-the-lobby'); expect(await at(page)).toBe(was);
  await page.locator('#up-go').tap();
  await page.waitForFunction((a) => (window as any).__build?.at === a, next.at, { timeout: 60_000 }); await straightIn(page);
  // and on a phone held upright: the game asks to be turned first, and played turned the question is turned with it
  const more = nextVersion(6); s.dir = more.dir;
  await page.setViewportSize({ width: 393, height: 852 });
  await page.evaluate(() => localStorage.setItem('aural.setup', '1')); await page.goto(s.url);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await page.locator('.ro-anyway').tap();
  await page.waitForTimeout(900); await shot(page, 'turned');
  for (const q of ['#up-go', '#up-say', '#boot h1']) await expect(page.locator(q)).toBeInViewport({ ratio: 1 });
  await page.locator('#up-go').tap();
  await page.waitForFunction((a) => (window as any).__build?.at === a, more.at, { timeout: 60_000 }); await straightIn(page);
  await s.stop();
});

test('update: a friend’s invite waits for it and still leads to the room', async ({ page }) => {
  test.setTimeout(300_000);
  const s = await serve(); await phone(page, s); const next = nextVersion(7);
  s.dir = next.dir;
  await page.goto(`${s.url}?map=piazza&join=ABCD`);
  await expect(title(page)).toHaveText('Update to play', { timeout: 60_000 });
  await page.waitForFunction(() => (window as any).__boot.finished, null, { timeout: 90_000 });
  await expect(page.locator('.fr-way')).toHaveCount(0);
  await page.locator('#up-go').tap();
  await page.waitForFunction((a) => (window as any).__build?.at === a, next.at, { timeout: 60_000 });
  await expect(page.locator('.fr')).toContainText('ABCD', { timeout: 90_000 });
  await s.stop();
});
