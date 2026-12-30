import { test, expect, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { MAP_LIST } from '../../src/sim/mapList';

const DIST = 'dist', BASE = '/project-aural/';
const built = (dir = DIST): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? built(p) : [relative(DIST, p)]; });
const saved = (): Set<string> => new Set([...readFileSync(join(DIST, 'sw.js'), 'utf8').matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));

/** Files the game itself never asks for: iOS and the browser keep these on their own, or nobody but us reads them. */
const TEST_PAGE = /^(?:assets\/)?webgpu-?test\b/, NOT_NEEDED = [/^sw\.js$/, /^workbox-\w+\.js$/, /\.map$/, /^brand\/launch-/, /^fonts\/OFL/, /^guns\/bake\.json$/, TEST_PAGE];

test('the WebGPU test page says so where a browser has no WebGPU', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }));
  await page.goto('./webgpu-test.html');
  await expect(page.locator('li')).toHaveCount(6);
  await page.locator('#go').click();
  await expect(page.locator('h1')).toHaveText('No WebGPU in this browser');
});

test('so does the Hanabi one, and it never touches the game', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }));
  await page.goto('./webgpu-test-hanabi.html');
  await expect(page.locator('li')).toHaveCount(3);
  await page.locator('#go').click();
  await expect(page.locator('h1')).toHaveText('No WebGPU in this browser');
  // (the one thing there is what every test starts with)
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['aural.setup']);
});

test('offline: every file of the build is saved on the phone', () => {
  const have = saved(), files = built();
  // the WebGPU test is a page of its own, and none of it goes with the game
  expect(files.filter((f) => TEST_PAGE.test(f)).length).toBeGreaterThan(1); expect([...have].filter((f) => TEST_PAGE.test(f))).toEqual([]);
  expect(files.filter((f) => !have.has(f) && !NOT_NEEDED.some((n) => n.test(f)))).toEqual([]);
  for (const m of MAP_LIST) for (const what of [`^maps/${m.id}-.+\\.js$`, `^maps/${m.id}\\.webp$`, `^assets/light-${m.id}-`, `^assets/sky-${m.id}-`]) {
    expect([...have].filter((f) => new RegExp(what).test(f)), `${m.name}: ${what}`).toHaveLength(1);
  }
  const mb = [...have].reduce((n, f) => n + statSync(join(DIST, f)).size, 0) / 1e6;
  console.log(`saved for offline play: ${have.size} files, ${mb.toFixed(1)} MB`);
  expect(mb).toBeLessThan(40);
});

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
/** A server of our own, so the test can really take it away: a browser's "offline" switch breaks saved copies too in WebKit. */
async function serve(): Promise<{ url: string; stop(): Promise<void>; asked: string[]; drop: { it: RegExp | null } }> {
  const drop = { it: null as RegExp | null };
  const asked: string[] = [];
  const s: Server = createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url!, 'http://x').pathname);
    asked.push(p);
    if (drop.it?.test(p)) { r.destroy(); return; } // the connection goes, halfway through
    let body: Buffer;
    try { if (!p.startsWith(BASE) || p.includes('..')) throw 0; body = readFileSync(join(DIST, p.slice(BASE.length) || 'index.html')); } catch { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(p) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  });
  await new Promise<void>((ok) => s.listen(0, 'localhost', ok));
  return { url: `http://localhost:${(s.address() as { port: number }).port}${BASE}`, asked, drop, stop: () => new Promise((ok) => { s.close(() => ok()); s.closeAllConnections(); }) };
}
const lobbyUp = (page: Page) => page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.texturesReady(), null, { timeout: 90000 });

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
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 });
  await s.stop();
  const gone = s.asked.length;
  await expect(page.evaluate(() => fetch('nothing-here').then(() => 'answered', () => 'no network'))).resolves.toBe('no network');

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
    if (m.id === 'jantar' || m.id === 'piazza') await page.waitForFunction(() => { let on = 0; (window as any).__aural.gfx.scene.traverse((o: any) => { on ||= o.material?.uniforms?.uHiOn?.value ?? 0; }); return on === 1; }, null, { timeout: 200000 });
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
  s.drop.it = /maps\/piazza-.+\.js$/;
  await page.goto(s.url);
  await expect(page.locator('#boot-what')).toContainText('open it again', { timeout: 30000, ignoreCase: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/offline-lost.png' });
  await ctx.close(); await s.stop();
});

test('offline: a new version waits for the lobby, never the middle of a match', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  await page.goto('./?autostart=match&mode=tdm&size=3');
  await page.waitForFunction(() => (window as any).__aural?.match?.());
  test.skip(!(await page.evaluate(() => 'serviceWorker' in navigator)), 'no service workers in this browser build');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 });
  await page.evaluate(() => { (window as any).__same = true; navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); });
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => (window as any).__same && !!(window as any).__aural.match())).toBe(true);
  // the address starts a match each time: take that off, as from the home screen
  await page.evaluate(() => { history.replaceState(null, '', location.pathname); (window as any).__aural.menu(); });
  await page.waitForFunction(() => !(window as any).__same, null, { timeout: 15000 });
  await lobbyUp(page);
});
