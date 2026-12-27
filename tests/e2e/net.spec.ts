import { expect, test, type Page } from '@playwright/test';

// Two pages of one browser find each other on the connection test page and link.
// ?sig=local swaps the internet lookup for a same-browser channel, so this checks
// the WebRTC link itself without depending on public relays.

async function hostAndJoin(host: Page, guest: Page, sig: string): Promise<string> {
  await host.goto(`./net-test.html${sig}`);
  await host.getByRole('button', { name: 'Host a test' }).click();
  const code = (await host.locator('.code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  await guest.goto(`./net-test.html${sig}${sig ? '&' : '?'}join=${code}`);
  return code;
}

test('connection test: two pages link and measure ping (local signalling)', async ({ browser }) => {
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  host.on('console', (m) => console.log('host>', m.text()));
  await hostAndJoin(host, guest, '?sig=local');
  try {
    await expect(guest.locator('.state').first()).toHaveText(/Connected/, { timeout: 30000 });
  } finally {
    console.log('HOST LOG\n' + await host.locator('#log').innerText().catch(() => '?'));
    console.log('GUEST LOG\n' + await guest.locator('#log').innerText().catch(() => '?'));
  }
  await expect(host.locator('.state').first()).toHaveText(/Connected/, { timeout: 30000 });
  await expect(guest.locator('.ping .big').first()).toContainText('ms', { timeout: 15000 });
  console.log('NET local:', await guest.locator('#links').innerText());
  await ctx.close();
});

// Same, through the real public lookup servers. Needs internet; CI runs it as a
// health check of the relays (it can fail when they're slow without breaking the build).
test('connection test: link through public relays', async ({ browser }) => {
  test.skip(!process.env.NET_RELAYS, 'set NET_RELAYS=1 to test through the public relays');
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  await hostAndJoin(host, guest, '');
  await expect(guest.locator('.state').first()).toHaveText(/Connected/, { timeout: 45000 });
  console.log('NET relays:', await guest.locator('#sig').innerText(), '|', await guest.locator('#links').innerText());
  await ctx.close();
});

// The whole thing: one page hosts a Team Deathmatch from Play with friends, the other
// joins by code, and both play it: the guest sees the host where the host is.
test('play with friends: host a match, a second phone joins and plays it', async ({ browser }) => {
  test.setTimeout(480_000);
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  for (const [p, n] of [[host, 'host'], [guest, 'guest']] as const) p.on('pageerror', (e) => console.log(`PAGEERROR ${n}:`, e.stack || e.message));
  await host.goto('./?sig=local');
  await host.locator('.ss-act[data-a="friends"]').click();
  // no match buttons, radar or crosshair behind this screen, the room or the lobby; all of them once the match is on
  const hud = (p: typeof host) => p.evaluate(() => ['#hud', '.radar', '#crosshair'].map((q) => getComputedStyle(document.querySelector(q)!).visibility).join());
  const HIDDEN = 'hidden,hidden,hidden', SHOWN = 'visible,visible,visible';
  await expect.poll(() => hud(host)).toBe(HIDDEN);
  await host.screenshot({ path: 'test-results/screens/friends-first.png' });
  await host.locator('.fr button[data-a="host"]').click();
  const code = (await host.locator('.fr-code').textContent({ timeout: 20000 }))!.trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  await host.locator('.fr button[data-a="mode"][data-v="tdm"]').click();
  await guest.goto(`./?sig=local&join=${code}`);
  // the guest shows up in the host's lobby
  // (loading the game takes CI's software GPU up to a minute or more; linking gets its own minute after that)
  const t0 = Date.now();
  await guest.locator('.fr').waitFor({ timeout: 100_000 });
  const t1 = Date.now();
  const says = () => guest.locator('.fr').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 300));
  try {
    await expect(host.locator('.fr-p', { hasNotText: 'host' }).filter({ hasText: /Player/ }).first()).toBeVisible({ timeout: 60000 });
  } catch (e) { console.log('GUEST SAYS', await says()); throw e; } finally { console.log(`MP guest loaded in ${t1 - t0} ms, linked in ${Date.now() - t1} ms`); }
  expect([await hud(host), await hud(guest)]).toEqual([HIDDEN, HIDDEN]);
  await host.screenshot({ path: 'test-results/screens/lobby-host.png' });
  await guest.screenshot({ path: 'test-results/screens/lobby-guest.png' });
  // the room stays open behind the lobby, with the friend on the stage beside you and in the count in the corner
  await host.locator('.fr button[data-a="menu"]').click();
  await expect(host.locator('.lb-party')).toContainText('2 here, all on your team', { timeout: 20000 });
  const plates = (p: typeof host) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lb-plate')].filter((e) => e.style.opacity !== '0' && e.textContent).length);
  await host.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 60000 });
  await expect.poll(() => plates(host), { timeout: 30000 }).toBe(2);
  await host.waitForTimeout(1500);
  await host.screenshot({ path: 'test-results/screens/lobby-together.png' });
  // the guest waits in the lobby too, picks another agent, and the host sees it
  await guest.locator('.fr button[data-a="menu"]').click();
  await expect(guest.locator('.lobby .play')).toBeDisabled();
  await guest.locator('.lb-tabs [data-tab=agents]').click();
  await guest.locator('.lb-agent[data-agent="6"]').click();
  await guest.locator('.lb-agent-pick').click();
  await guest.locator('.lb-tabs [data-tab=play]').click();
  await expect(host.locator('.lb-plate').nth(1)).toContainText('Shutter', { timeout: 20000 });
  expect([await hud(host), await hud(guest)]).toEqual([HIDDEN, HIDDEN]);
  await host.locator('.lobby .play').click();
  await expect(guest.locator('.lobby')).toHaveCount(0, { timeout: 60000 });
  await guest.waitForFunction(() => (window as any).__aural?.sim?.net === 'client' && (window as any).__aural.sim.actors.length >= 2, null, { timeout: 60000 });
  await expect.poll(() => hud(host), { timeout: 30000 }).toBe(SHOWN);
  await expect.poll(() => hud(guest), { timeout: 30000 }).toBe(SHOWN);
  // let a few seconds of match go by on both
  await guest.waitForTimeout(8000);
  const h = await host.evaluate(() => { const s = (window as any).__aural.sim; return { n: s.actors.length, pos: s.actors[0].s.pos.toArray(), remote: s.actors.filter((a: any) => a.remote).length, tick: s.tick }; });
  const g = await guest.evaluate(() => { const s = (window as any).__aural.sim; const host = s.actors.find((a: any) => a.name !== 'You' && a.remote && a.index !== 0); return { n: s.actors.length, hostPos: host ? host.s.pos.toArray() : null, alive: s.actors[0].alive, tick: s.tick }; });
  console.log('MP host', JSON.stringify(h), 'guest', JSON.stringify(g));
  await guest.screenshot({ path: 'test-results/screens/match-guest.png' });
  expect(h.remote).toBe(1);
  expect(g.n).toBe(h.n);
  expect(g.alive).toBe(true);
  expect(g.hostPos).not.toBeNull();
  const d = Math.hypot(g.hostPos![0] - h.pos[0], g.hostPos![2] - h.pos[2]);
  expect(d).toBeLessThan(2.5);
  // the host can't end it for everyone by accident: Back to lobby asks first, and the answer hears a finger
  await host.evaluate(() => (window as any).__aural.matchHud.onMenu());
  await host.locator('.fr button[data-a="menu"]').click();
  await expect(host.locator('.fr-ask')).toContainText('End the match for everyone?');
  expect(await host.evaluate(() => [...document.querySelectorAll('.fr-ask button')].map((b) => { const e = new Event('touchstart', { bubbles: true, cancelable: true }); b.dispatchEvent(e); return e.defaultPrevented; }))).toEqual([false, false]);
  await host.screenshot({ path: 'test-results/screens/end-for-everyone.png' });
  await host.locator('.fr-ask [data-q=no]').click();
  await expect.poll(() => hud(host)).toBe(SHOWN);
  // the friend closes the app and opens it again: back in the same match, in the same place, and once in the room
  const deaths = await host.evaluate(() => { const a = (window as any).__aural.sim.actors[1]; a.deaths += 5; return a.deaths; });
  await guest.close();
  const again = await ctx.newPage();
  await again.goto(`./?sig=local&join=${code}`);
  await again.waitForFunction((n) => { const s = (window as any).__aural?.sim; return s?.net === 'client' && s.actors[0].deaths >= n; }, deaths, { timeout: 150_000 });
  await expect.poll(() => host.evaluate(() => (window as any).__aural.sim.actors.filter((a: any) => a.remote).length), { timeout: 30000 }).toBe(1);
  await host.evaluate(() => (window as any).__aural.matchHud.onMenu());
  await expect.poll(() => host.evaluate(() => document.querySelectorAll('.fr .fr-p:not(.bot)').length), { timeout: 15000 }).toBe(2);
  await again.screenshot({ path: 'test-results/screens/back-in-the-match.png' });
  await ctx.close();
});
