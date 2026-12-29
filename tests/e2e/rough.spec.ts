import { chromium, expect, test } from '@playwright/test';
import { rough } from './rough';

// Two phones whose link runs over a rough mobile network: through a real relay on the test machine (coturn, see
// way.spec.ts) with rough.ts in front of it. On the connection test page, which links and recovers the way a match does.
const via = process.env.RELAY_TEST;
test('rough network: silences of a second to seven, and a new address, never cost the link', async ({ baseURL }) => {
  test.skip(!via, 'needs a TURN server (user aural, password aural): RELAY_TEST=<address:port>');
  test.setTimeout(240_000);
  const [host, port] = via!.split(':');
  const net = await rough({ host, port: +port }, { delay: 45, jitter: 10, loss: 0.01, burst: 2 });
  const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const ctx = await browser.newContext({ baseURL });
  const a = await ctx.newPage(), b = await ctx.newPage();
  for (const p of [a, b]) await p.addInitScript(() => {
    const make = RTCPeerConnection.prototype.createDataChannel, w = window as any;
    w.__at = [];
    RTCPeerConnection.prototype.createDataChannel = function (...x: any) { const c = make.apply(this, x); if (x[0] === 'u') c.addEventListener('message', () => w.__at.push(performance.now())); return c; } as any;
  });
  await b.addInitScript(() => { const R = RTCPeerConnection; (window as any).RTCPeerConnection = class extends R { constructor(c: RTCConfiguration) { super({ ...c, iceTransportPolicy: 'relay' }); } }; (window as any).__relay = 'https://relay.example/ice'; });
  await ctx.route('https://relay.example/ice', (r) => r.fulfill({ json: [{ urls: `turn:${host}:${net.port}?transport=udp`, username: 'aural', credential: 'aural' }], headers: { 'access-control-allow-origin': '*' } }));
  await a.goto('./net-test.html?sig=local');
  await a.getByRole('button', { name: 'Host a test' }).click();
  const code = (await a.locator('.code').textContent())!.trim();
  await b.goto(`./net-test.html?sig=local&join=${code}`);
  await expect(b.locator('.state').first()).toHaveText(/Connected/, { timeout: 45_000 });
  await b.waitForTimeout(4000);
  const longest = async (what: () => void | Promise<void>, wait: number) => {
    const t = await b.evaluate(() => performance.now());
    await what();
    await b.waitForTimeout(wait);
    return b.evaluate((t0) => { const l = ((window as any).__at as number[]).filter((x) => x >= t0 - 200).concat(performance.now()); let m = 0; for (let i = 1; i < l.length; i++) m = Math.max(m, l[i] - l[i - 1]); return Math.round(m); }, t);
  };
  const out: Record<string, number> = {};
  for (const s of [1000, 3000, 5000, 7000]) out[`silent ${s}`] = await longest(() => net.silent(s), s + 9000);
  out['new address'] = await longest(() => net.move(), 16000);
  const log = await b.locator('#log').innerText();
  const links = log.split('linked with').length - 1;
  console.log(`ROUGH longest silences ${JSON.stringify(out)}, links made ${links}\n${log}`);
  await browser.close(); net.close();
  if (process.env.ROUGH_ONLY_LOOK) return;
  expect(links).toBe(1);
  expect(out['silent 1000']).toBeLessThan(2600);
  expect(out['silent 3000']).toBeLessThan(5000);
  expect(out['silent 7000']).toBeLessThan(11000);
  expect(out['new address']).toBeLessThan(7000);
});
