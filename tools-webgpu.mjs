import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] }), pg = await br.newPage({ deviceScaleFactor: 2, viewport: { width: 852, height: 393 } });
  globalThis.__pg = pg; pg.setDefaultTimeout(280000); pg.on('console', (m) => { if (m.type() !== 'log') say('CON', m.text().slice(0, 700)); }); pg.on('pageerror', (e) => say('PAGE', e.message));
  const cap = (p, ms, w) => Promise.race([p, wait(ms).then(() => { throw new Error('no answer to ' + w.slice(0, 80)); })]);
  js = (script) => cap(pg.evaluate(`(()=>{${script}})()`), 40000, script); run = (body) => cap(pg.evaluate(`(async()=>{${body}})()`), 100000, body).catch((e) => 'ERR ' + e.message); open = (u) => pg.goto(u); picture = async () => (await cap(pg.screenshot(), 30000, 'picture')).toString('base64'); end = () => br.close();
} else {
  spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' }); for (let i = 0; i < 60; i++) { try { await fetch(B + '/status'); break; } catch { await wait(2000); } }
  const call = async (m, p, b, ms = 60000) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(ms) }); const j = await r.json(); if (j.value?.error) throw new Error(JSON.stringify(j.value).slice(0, 900)); return j.value; };
  let s; for (let i = 0; i < 6 && !s; i++) try { s = await call('POST', '/session', { capabilities: { alwaysMatch: MODE === 'sim' ? { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': process.argv[3] } : { browserName: 'Safari' } } }, 110000); } catch (e) { say('session', e.message); await wait(5000); }
  const S = `/session/${s.sessionId}`; say('on', s.capabilities.browserVersion, s.capabilities['safari:platformVersion']);
  await call('POST', S + '/timeouts', { script: 280000, pageLoad: 100000 });
  js = (script) => call('POST', S + '/execute/sync', { script, args: [] });
  run = (body) => call('POST', S + '/execute/async', { script: `const done=arguments[arguments.length-1];(async()=>{${body}})().then((v)=>done(v),(e)=>done('ERR '+(e&&e.stack||e)))`, args: [] }, 290000);
  open = (u) => call('POST', S + '/url', { url: u }, 110000); size = async (w, h) => { for (let i = 0, W2 = w, H2 = h + 60; i < 3; i++) { await call('POST', S + '/window/rect', { width: W2, height: H2, x: 0, y: 40 }).catch((e) => say(e.message)); await wait(500); const [a, b] = await js('return [innerWidth,innerHeight]'); say('window', a, b); W2 += w - a; H2 += h - b; } }; picture = () => call('GET', S + '/screenshot'); end = () => call('DELETE', S);
}
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 20 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  const pg = globalThis.__pg, bcdp = await pg.context().browser().newBrowserCDPSession(); const cdp = await pg.context().newCDPSession(pg);
  await pg.addInitScript(() => {
    localStorage.setItem('aural.setup', '1'); const c = window.__c = { gl: {}, gpu: {}, bytes: 0, raf: 0, timers: 0 };
    const wrap = (P, to) => { if (P) for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (!d || typeof d.value !== 'function' || k === 'constructor') continue; const f = d.value; P[k] = function (...a) { if (window.__on) { to[k] = (to[k] || 0) + 1; if (k === 'writeBuffer') c.bytes += a[4] ?? a[2].byteLength; if (k === 'writeTexture') c.bytes += a[1].byteLength; } return f.apply(this, a); }; } };
    if (new URLSearchParams(location.search).has('count')) { wrap(WebGL2RenderingContext.prototype, c.gl); for (const n of ['GPUQueue', 'GPURenderPassEncoder', 'GPUCommandEncoder', 'GPUDevice', 'GPUTexture', 'GPUCanvasContext']) wrap(window[n]?.prototype, c.gpu); }
  });
  const cpu = async () => { const p = (await bcdp.send('SystemInfo.getProcessInfo')).processInfo, o = {}; for (const x of p) o[x.type] = (o[x.type] || 0) + x.cpuTime; return o; };
  const start = async (g, extra = '') => { await go(`?map=hanabi&webgpu=${g}&bench=auto&seconds=100${extra}`); await until(g ? 'return !!(window.__aural&&window.__aural.gpuState().on)' : 'return !!(window.__aural&&window.__aural.stats.totalFrames>300)', 60000); await wait(9000); };
  for (const g of [1, 0]) { await start(g, '&count=1'); const f0 = await js('window.__on=true;return window.__aural.stats.totalFrames'); await wait(10000); const r = await js('window.__on=false;return {f:window.__aural.stats.totalFrames,c:window.__c}'), n = r.f - f0, per = (o) => Object.entries(o).map(([k, v]) => [k, +(v / n).toFixed(1)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 16).map((x) => x.join(' ')).join(', '); say(g ? 'webgpu' : 'webgl', 'a frame: KB', (r.c.bytes / n / 1024).toFixed(1), '| gpu:', per(r.c.gpu), '| gl:', per(r.c.gl)); }
  for (const g of [1, 0, 0, 1, 1, 0]) {
    await start(g); await cdp.send('Performance.enable'); const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const a = await cpu(), ma = await m(), f0 = await js('return window.__aural.stats.totalFrames'), t = Date.now(); await wait(25000); const b = await cpu(), mb = await m(), n = (await js('return window.__aural.stats.totalFrames')) - f0;
    say(g ? 'webgpu' : 'webgl ', 'frames', n, 'in', ((Date.now() - t) / 1000).toFixed(1), 's; cpu ms a frame', JSON.stringify(Object.fromEntries(Object.keys(b).map((k) => [k, +(1000 * (b[k] - (a[k] || 0)) / n).toFixed(2)]).filter((x) => x[1] > 0.02))), 'script', (1000 * (mb.ScriptDuration - ma.ScriptDuration) / n).toFixed(2), 'layout', (1000 * (mb.LayoutDuration + mb.RecalcStyleDuration - ma.LayoutDuration - ma.RecalcStyleDuration) / n).toFixed(2), 'task', (1000 * (mb.TaskDuration - ma.TaskDuration) / n).toFixed(2));
  }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
