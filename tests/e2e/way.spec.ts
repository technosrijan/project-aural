import { chromium, expect, test, type Page } from '@playwright/test';

// The way into a friend's room, on both phones, when it doesn't work and when it does. ?sig=local swaps the
// internet lookup for a same-browser channel; "blocked" is a phone whose network lets no direct link through.

/** this page's links may only go through a relay, and there is none: what two strict mobile networks amount to */
const block = (p: Page) => p.addInitScript(() => {
  const Real = RTCPeerConnection;
  (window as any).__strict = true;
  (window as any).RTCPeerConnection = class extends Real {
    constructor(c: RTCConfiguration) { super((window as any).__strict ? { ...c, iceTransportPolicy: 'relay' } : c); }
  };
});
const touchable = (p: Page, q: string) => p.evaluate((s) => [...document.querySelectorAll(s)].map((b) => { const e = new Event('touchstart', { bubbles: true, cancelable: true }); b.dispatchEvent(e); return !e.defaultPrevented; }), q);
const shot = (p: Page, name: string) => p.screenshot({ path: `test-results/screens/way-${name}.png` });

test('joining says the truth: a blocked link on both phones, a wrong code, and in once it works', async ({ browser }) => {
  test.setTimeout(480_000);
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  await block(guest);
  await host.goto('./?sig=local');
  await host.locator('.ss-act[data-a="friends"]').click();
  await host.locator('.fr button[data-a="host"]').click();
  const code = (await host.locator('.fr-code').textContent({ timeout: 20000 }))!.trim();
  await guest.goto(`./?sig=local&join=${code}`);
  const way = guest.locator('.fr-way');
  await expect(way).toHaveAttribute('data-step', /searching|linking/, { timeout: 100_000 });
  await expect(way).toHaveAttribute('data-step', 'linking', { timeout: 30_000 });
  await expect(host.locator('.fr-door')).toContainText('is connecting', { timeout: 20_000 });
  await shot(guest, 'connecting');
  // no way through: both phones say so, and what to do; neither says that anyone is in
  await expect(way).toHaveAttribute('data-step', 'blocked', { timeout: 60_000 });
  await expect(way).toContainText('same Wi-Fi');
  await expect(host.locator('.fr-door.bad')).toContainText("can't connect", { timeout: 30_000 });
  await expect(host.locator('.fr-p:not(.bot)')).toHaveCount(1);
  expect(await guest.locator('body').innerText()).not.toMatch(/you are in/i);
  expect((await touchable(guest, '.fr-way button')).concat(await touchable(host, '.fr-door button'))).toEqual([true, true, true]);
  await shot(guest, 'blocked-guest'); await shot(host, 'blocked-host');
  await guest.locator('.fr button[data-a="menu"]').click();
  await expect(guest.locator('.lb-party')).toContainText('Not connected');
  await expect(guest.locator('.lobby .play')).toContainText('Not connected yet');
  await shot(guest, 'blocked-lobby');
  await guest.locator('.lb-party button').click();
  // another network: it gets in by itself, and only now does either phone show the other
  await guest.evaluate(() => { (window as any).__strict = false; });
  await expect(guest.locator('.fr-p:not(.bot)')).toHaveCount(2, { timeout: 90_000 });
  await expect(host.locator('.fr-p:not(.bot)')).toHaveCount(2);
  await expect(host.locator('.fr-door')).toHaveCount(0);
  await shot(guest, 'in');
  await guest.close();
  // a code nobody has
  const lost = await ctx.newPage();
  await lost.goto('./?sig=local&join=ZZZZ');
  await expect(lost.locator('.fr-way')).toHaveAttribute('data-step', 'nobody', { timeout: 120_000 });
  await expect(lost.locator('.fr-way')).toContainText('Nobody answers in room ZZZZ');
  await shot(lost, 'wrong-code');
  await lost.locator('.fr-way button[data-a="code"]').click();
  await expect(lost.locator('.fr input.code')).toBeVisible();
  await ctx.close();
});

// Through a real relay on the test machine (coturn): RELAY_TEST=<its address>. In Chrome, as its WebRTC is the one iPhones
// and Androids run too; the test machine's Safari has another.
test('relay: a phone that no direct link reaches plays a match through the relay', async ({ baseURL }) => {
  test.skip(!process.env.RELAY_TEST, 'needs a TURN server (user aural, password aural): RELAY_TEST=<address:port>');
  test.setTimeout(480_000);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ baseURL, viewport: { width: 852, height: 393 }, storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'aural.setup', value: '1' }] }] } });
  const host = await ctx.newPage(), guest = await ctx.newPage();
  await block(guest);
  await ctx.route('https://relay.example/ice', (r) => r.fulfill({ json: [{ urls: `stun:${process.env.RELAY_TEST}` }, { urls: `turn:${process.env.RELAY_TEST}?transport=udp`, username: 'aural', credential: 'aural' }], headers: { 'access-control-allow-origin': '*' } }));
  await guest.addInitScript(() => { (window as any).__relay = 'https://relay.example/ice'; });
  await host.goto('./?sig=local');
  await host.locator('.ss-act[data-a="friends"]').click();
  await host.locator('.fr button[data-a="host"]').click();
  const code = (await host.locator('.fr-code').textContent({ timeout: 20000 }))!.trim();
  await host.locator('.fr button[data-a="mode"][data-v="tdm"]').click();
  await host.locator('.fr button[data-a="size"][data-v="5"]').click();
  await guest.goto(`./?sig=local&join=${code}`);
  await expect(guest.locator('.fr-p:not(.bot)')).toHaveCount(2, { timeout: 150_000 });
  await host.locator('.fr button[data-a="start"]').click();
  await guest.waitForFunction(() => (window as any).__aural?.sim?.net === 'client', null, { timeout: 60_000 });
  const tick = () => guest.evaluate(() => (window as any).__aural.sim.tick);
  await guest.bringToFront();
  const a = await tick();
  await guest.waitForTimeout(60_000);
  console.log('RELAY guest ticks in a minute:', await tick() - a);
  expect(await tick()).toBeGreaterThan(a);
  await shot(guest, 'relayed');
  await browser.close();
});
