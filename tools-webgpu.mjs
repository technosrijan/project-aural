import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu','--disable-features=WebRtcHideLocalIpsWithMdns'] }), pg = await br.newPage({ deviceScaleFactor: 2, viewport: { width: 852, height: 393 } });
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
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 21 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  const VERS = (globalThis.VERS = process.env.VERS.split(' ')), port = (v) => 4173 + VERS.indexOf(v), at = (v, u) => open(`http://localhost:${port(v)}/project-aural/${u}`), chrome = MODE === 'chrome';
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const LOG = "window.__raf=[];(function f(t){window.__raf.push(performance.now());requestAnimationFrame(f)})(0);window.__ev=[];";
  if (chrome) await globalThis.__pg.addInitScript(() => {
    localStorage.setItem('aural.setup', '1'); window.__raf = []; window.__ev = {}; const go = () => { window.__raf.push(performance.now()); requestAnimationFrame(go); }; requestAnimationFrame(go);
    window.__lt = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch {}
    const t = setInterval(() => { const e = window.__ev, n = performance.now(), b = document.getElementById('boot'); if (!e.out && ((b && b.classList.contains('out')) || (!b && window.__aural))) e.out = n; if (!e.gpu && window.__aural?.gfx?.gpu) e.gpu = n; if (e.gpu && e.out) clearInterval(t); }, 15);
    if (new URLSearchParams(location.search).has('count')) { const c = window.__c = {}, P = WebGL2RenderingContext.prototype; for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (!d || typeof d.value !== 'function' || k === 'constructor') continue; const f = d.value; P[k] = function (...a) { if (window.__on) c[k] = (c[k] || 0) + 1; return f.apply(this, a); }; } }
  });
  if (chrome) { const cdp = await globalThis.__pg.context().newCDPSession(globalThis.__pg); globalThis.slow = (r) => cdp.send('Emulation.setCPUThrottlingRate', { rate: r }); }
  if (chrome && process.env.WHAT.includes('cold')) for (const v of VERS) for (const n of ['cold', 'again', 'again']) { await at(v, '?map=hanabi&webgpu=1'); await until('return !!window.__ev.out', 90000); const first = await js('return Math.round(window.__ev.out)'); await until('return !!window.__ev.gpu', 60000); await wait(5000); say(n, v, 'lobby shown', first, 'WebGPU on', await js('return Math.round(window.__ev.gpu||0)'), JSON.stringify(await js("return (window.__aural.log?.()||[]).filter(l=>/WebGPU|ready/.test(l)).slice(0,5)"))); }
  // the start: what the lobby's first seconds are like
  if (chrome && process.env.WHAT.includes('start')) for (const rate of [1, 3]) for (let round = 0; round < (rate === 1 ? 3 : 2); round++) for (const v of VERS) for (const g of (process.env.WAYS || '0 1').split(' ')) {
    await at(v, `?map=hanabi${g === 'x' ? '' : `&webgpu=${g}`}`).catch((e) => say(e.message)); if (round === 0 && rate === 1) { await wait(12000); continue; } // (the first visit only fills the caches)
    await slow(rate); await at(v, `?map=hanabi${g === 'x' ? '' : `&webgpu=${g}`}`); await until('return !!window.__ev.out', 60000); await wait(rate === 1 ? 12000 : 20000);
    const r = await js("const e=window.__ev,r=window.__raf,o=e.out,d=r.map((t,i)=>[t,i?t-r[i-1]:0]).filter(x=>x[0]>o+50&&x[0]<o+12000);return {bootOut:Math.round(o),gpuOn:e.gpu?Math.round(e.gpu):0,frames:d.length,over25:d.filter(x=>x[1]>25).length,over50:d.filter(x=>x[1]>50).length,worst:Math.round(Math.max(...d.map(x=>x[1]))),lostMs:Math.round(d.reduce((a,x)=>a+Math.max(0,x[1]-17.5),0)),big:d.filter(x=>x[1]>60).slice(0,8).map(x=>Math.round(x[0]-o)+':'+Math.round(x[1])).join(' '),log:(window.__aural.log?.()||[]).filter(l=>/WebGPU|sharp|ready/.test(l)).slice(0,6)}");
    say('start', v, 'webgpu', g, 'slowed', rate, JSON.stringify(r)); await slow(1);
  }
  // a WebGL match, the same run for all
  if (chrome && process.env.WHAT.includes('calls')) for (const v of VERS) { await at(v, '?map=hanabi&webgpu=0&bench=auto&seconds=60&count=1'); await until('return !!(window.__aural&&window.__aural.stats.totalFrames>300)', 60000); await wait(5000); const r = await js('window.__on=true;return window.__aural.stats.totalFrames'); await wait(12000); const s = await js('window.__on=false;return [window.__aural.stats.totalFrames,window.__c]'), n = s[0] - r; say('calls', v, n, 'frames;', Object.entries(s[1]).map(([k, x]) => [k, +(x / n).toFixed(1)]).filter((x) => x[1] > 0.2).sort((a, b) => b[1] - a[1]).map((x) => x.join(' ')).join(', ')); }
  if (process.env.WHAT.includes('match')) for (let round = 0; round < 4; round++) for (const v of round & 1 ? [...VERS].reverse() : VERS) {
    await at(v, '?map=hanabi&webgpu=0&bench=auto&seconds=60'); await until('return !!(window.__aural&&window.__aural.stats.totalFrames>200)', 60000); if (!chrome) await js(LOG); await wait(3000); await js('window.__raf.length=0;window.__t0=window.__aural.stats.totalFrames'); await wait(18000);
    const r = await js("const r=window.__raf.slice(),d=r.map((t,i)=>i?t-r[i-1]:16.7).sort((a,b)=>a-b),A=window.__aural,s=A.stats;return {n:r.length,drawn:s.totalFrames-window.__t0,p50:+d[d.length>>1].toFixed(1),p95:+d[Math.floor(d.length*.95)].toFixed(1),p99:+d[Math.floor(d.length*.99)].toFixed(1),over25:d.filter(x=>x>25).length}");
    const ms = await js("const A=window.__aural,g=A.gfx,o=g.lastOverlay,t=[];for(let i=0;i<3;i++)t.push(+g.timePicture(30).toFixed(2));const a=performance.now();for(let i=0;i<60;i++)g.render(o);return [t,+((performance.now()-a)/60).toFixed(3)]"); say('match', v, JSON.stringify(r), 'ms a picture', JSON.stringify(ms));
  }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
