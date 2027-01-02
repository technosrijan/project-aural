import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { MAP_LIST } from '../../src/sim/mapList';
import { DIST, kept, lobbyUp, serve } from './server';

const built = (dir = DIST): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? built(p) : [relative(DIST, p)]; });
const saved = (): Set<string> => new Set(Object.keys(JSON.parse(readFileSync(join(DIST, 'version.json'), 'utf8')).files));

/** Files the game itself never asks for: iOS and the browser keep these on their own, or nobody but us reads them. */
const NOT_NEEDED = [/^sw\.js$/, /^version\.json$/, /\.map$/, /^brand\/launch-/, /^fonts\/OFL/];

test('offline: every file of the build is saved on the phone', () => {
  const have = saved(), files = built();
  expect(files.filter((f) => !have.has(f) && !NOT_NEEDED.some((n) => n.test(f)))).toEqual([]);
  for (const m of MAP_LIST) for (const what of [`^maps/${m.id}-.+\\.js$`, `^maps/${m.id}\\.webp$`, `^assets/light-${m.id}-`, `^assets/sky-${m.id}-`]) {
    expect([...have].filter((f) => new RegExp(what).test(f)), `${m.name}: ${what}`).toHaveLength(1);
  }
  const mb = [...have].reduce((n, f) => n + statSync(join(DIST, f)).size, 0) / 1e6;
  console.log(`saved for offline play: ${have.size} files, ${mb.toFixed(1)} MB`);
  expect(mb).toBeLessThan(40);
});

test('offline: opened once with internet, then every map starts a match against bots without it', async ({ page }) => {
  test.setTimeout(1_100_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  const s = await serve();
  const wrong: string[] = [];
  await page.routeWebSocket(/^wss:/, (ws) => ws.close()); // the servers friends meet through are the real ones: gone too
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (/^(sky|agents|light|world textures|sharp textures|sun shadow|own|offline)/.test(m.text())) wrong.push(m.text()); });
  await page.goto(s.url);
  test.skip(!(await page.evaluate(() => 'serviceWorker' in navigator)), 'no service workers in this browser build');
  await lobbyUp(page);
  // the saving starts once the lobby can be seen
  await kept(page);
  await s.stop();
  const gone = s.asked.length;
  await expect(page.evaluate(() => fetch('nothing-here').then(() => 'answered', () => 'no network'))).resolves.toBe('no network');
  wrong.length = 0; // (that one was meant to fail)

  // from the home screen, as he starts it, on the map that was open; then another map from the lobby
  await page.goto(s.url);
  await lobbyUp(page);
  await page.screenshot({ path: 'test-results/screens/offline-lobby.png' });
  await page.evaluate(() => (window as any).__was = true);
  await page.locator('.lb-change').click();
  await page.locator('.map-chip[data-map=taj]').click();
  await page.waitForFunction(() => !(window as any).__was && (window as any).__aural?.mapId === 'taj', null, { timeout: 60000 });
  await lobbyUp(page);

  for (const m of MAP_LIST) {
    await page.goto(`${s.url}?map=${m.id}&autostart=match&mode=tdm&size=3`);
    await page.waitForFunction((id) => { const a = (window as any).__aural; return a?.mapId === id && a.texturesReady() && a.lightOk() && a.bots().agents && a.match()?.kind === 'tdm'; }, m.id, { timeout: 90000 });
    const t0 = await page.evaluate(() => (window as any).__aural.sim.tick);
    await page.waitForFunction((t) => (window as any).__aural.sim.tick > t + 30, t0, { timeout: 60000 });
    // the sharp wall pictures too, which come a moment later (minutes on a test machine, so on two maps: one has its own)
    if (m.id === 'jantar' || m.id === 'piazza') await page.waitForFunction(() => { let on = 0; (window as any).__aural.gfx.scene.traverse((o: any) => { on ||= [o.material].flat()[0]?.uniforms?.uHiOn?.value ?? 0; }); return on === 1; }, null, { timeout: 200000 });
    if (m.id === 'jantar' || m.id === 'piazza') await page.screenshot({ path: `test-results/screens/offline-${m.id}.png` });
  }
  // a gun nobody has held yet, and the friends screen, which has to say what is missing and let you out again
  expect(await page.evaluate(async () => { const g = (window as any).__aural.guns; for (let i = 0; i < 15; i++) await g.load(i); return !!g.get(14); })).toBe(true);
  await page.goto(s.url);
  await lobbyUp(page);
  await page.evaluate(() => (window as any).__aural.menu());
  await page.locator('.ss-act[data-a=settings]').click();
  await page.locator('.settings .st-cat', { hasText: 'Performance' }).click();
  await expect(page.locator('.st-row[data-id=offline]')).toContainText('Ready');
  await page.locator('.st-row[data-id=offline]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/offline-settings.png' });
  await page.goto(s.url);
  await lobbyUp(page);
  await page.locator('[data-a=friends], .lb-friends').first().click();
  await page.locator('.fr [data-a=host]').click();
  await expect(page.locator('.fr-status')).toContainText('needs internet');
  await page.screenshot({ path: 'test-results/screens/offline-friends.png' });
  await page.locator('.fr [data-a=leave]').click();
  // the phone itself knows it is offline (flight mode): no room is opened, and the screen says why
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  await page.locator('.fr [data-a=host]').click();
  await expect(page.locator('.fr-status')).toContainText('No internet');
  await expect(page.locator('.fr-status')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/screens/offline-friends-none.png' });
  await page.locator('.fr [data-a=menu]').click();
  await expect(page.locator('.start-screen')).toBeVisible();
  expect(s.asked.length).toBe(gone);
  // (going to another page cuts off its late pictures; WebKit words that as an access control error)
  const cut = wrong.some((w) => /access control checks/.test(w));
  expect(wrong.filter((w) => !/access control checks/.test(w) && !(cut && /^sharp textures/.test(w)))).toEqual([]);
});

test('offline: a first visit that loses the connection says so', async ({ browser }) => {
  const s = await serve(), ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 852, height: 393 } }), page = await ctx.newPage();
  s.drop = /maps\/piazza-.+\.js$/;
  await page.goto(s.url);
  await expect(page.locator('#boot-what')).toContainText('open it again', { timeout: 30000, ignoreCase: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/offline-lost.png' });
  await ctx.close(); await s.stop();
});
