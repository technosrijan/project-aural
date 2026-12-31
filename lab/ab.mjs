import { chromium } from '@playwright/test';
const say = (...a) => console.log('PAINT', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] });
const NET = process.env.NET === '1';
async function go(port, map, slow) {
  const cx = await br.newContext({ deviceScaleFactor: 3, viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const pg = await cx.newPage(); pg.setDefaultTimeout(120000); const B = `http://localhost:${port}/project-aural/`;
  await pg.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  const c = await cx.newCDPSession(pg); await c.send('Network.enable'); await c.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (slow && NET) await c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 25e6 / 8, uploadThroughput: 5e6 / 8 });
  if (slow) await c.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  const t = Date.now(); await pg.goto(B + '?map=' + map); await pg.waitForFunction(() => window.__aural?.bootDone?.(), null, { timeout: 90000 }); const ms = Date.now() - t;
  const got = await pg.evaluate(() => { const l = performance.getEntriesByType('resource'), end = (re) => Math.round(Math.max(0, ...l.filter((e) => re.test(e.name)).map((e) => e.responseEnd))); return { agents: end(/agents\//), light: end(/light-/), guns: end(/guns\//), paint: end(/albedo/) }; });
  await cx.close(); return { ms, ...got };
}
const mid = (a) => { a = [...a].sort((p, q) => p - q); return a[a.length >> 1]; };
for (const map of ['taj', 'hanabi']) {
  const r = { 4173: [], 4174: [] }; await go(4173, map, false); await go(4174, map, false);
  for (let k = 0; k < 7; k++) for (const p of k % 2 ? [4173, 4174] : [4174, 4173]) r[p].push(await go(p, map, true));
  for (const p of [4174, 4173]) say(p === 4174 ? 'BEFORE' : 'AFTER ', map, NET ? 'mobile data' : 'no wait', JSON.stringify(Object.fromEntries(Object.keys(r[p][0]).map((k) => [k, mid(r[p].map((v) => v[k]))]))), r[p].map((v) => v.ms).join(' '));
}
await br.close(); process.exit(0);
