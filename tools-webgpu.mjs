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
globalThis.LONG=true;
try {
  await globalThis.__pg.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  const cdp = await globalThis.__pg.context().newCDPSession(globalThis.__pg);
  const sizes = async (what, secs) => {
    const f0 = await js('return window.__aural.stats.totalFrames'); await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await wait(secs * 1000); const { profile } = await cdp.send('HeapProfiler.stopSampling'); const n = (await js('return window.__aural.stats.totalFrames')) - f0, by = {}; let all = 0;
    const walk = (x) => { if (x.selfSize) { const c = x.callFrame, k = `${c.functionName || '-'}@${c.url}@${c.lineNumber}@${c.columnNumber}`; by[k] = (by[k] || 0) + x.selfSize; all += x.selfSize; } (x.children || []).forEach(walk); }; walk(profile.head);
    say(what, 'bytes a frame', Math.round(all / n), 'frames', n);
    for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 14)) { const [f, u, l, c] = k.split('@'); let t = ''; if (u.startsWith('http')) { const x = (globalThis.__src ??= {})[u] ??= await (await fetch(u)).text(); t = x.split('\n')[+l].slice(+c, +c + 110); } say('  ', what, Math.round(v / n), f, t); }
  };
  for (const g of [1, 0]) { await go(`?map=hanabi&webgpu=${g}&bench=auto&seconds=60`); await until(g ? 'return !!(window.__aural&&window.__aural.gpuState().on)' : 'return !!(window.__aural&&window.__aural.stats.totalFrames>300)', 60000); await wait(12000); await sizes(g ? 'webgpu' : 'webgl', 15); }
  if (globalThis.LONG) {
    const late = async (w) => say('late after', w, await js("const g=window.__aural.gfx.gpu;return g?JSON.stringify([g.late,g.lateOnes]):'webgl: '+window.__aural.gpuState().why"));
    await go('?map=hanabi&webgpu=1'); await until('return !!(window.__aural&&window.__aural.gpuState().on)', 60000); await wait(3000); await late('lobby');
    for (const t of ['armory', 'agents', 'career', 'play']) { await js(`document.querySelector('.lb-tabs [data-tab=${t}]').click()`); await wait(1500); } await late('tabs');
    for (let a = 0; a < 8; a++) { await js(`window.__aural.lobbyTops(${a},${a});window.__aural.stepFrames(0)`).catch((e) => say(e.message)); await wait(900); } await late('eight agents');
    await js('window.__aural.lobbyParty([2,4,6])'); await wait(2500); await late('party'); await js('window.__aural.lobbyParty([])');
    for (const kind of ['tdm', 'strike']) {
      await go(`?map=hanabi&webgpu=1`); await until('return !!(window.__aural&&window.__aural.gpuState().on)', 60000); await wait(1500);
      await js(`const A=window.__aural;A.tuning.match.kind='${kind}';A.tuning.match.mode='${kind}';A.startMatch()`); await wait(4000); await late(kind + ' start, kind ' + await js('return window.__aural.match()?.kind'));
      say('guns', JSON.stringify(await js("const w=window.__aural.sim.you.w;return Object.keys(w).slice(0,40)")));
      for (let k = 0; k < 15; k++) { await js(`const y=window.__aural.sim.you;(y.w.give?.(${k})??y.w.set?.(${k}));y.w.id=${k}`).catch((e) => say(e.message)); await wait(700); } await late('guns');
      await js("window.__aural.controls.adsHeld=true;window.__aural.controls.ads=true"); await wait(1200); await late('aim'); await js("window.__aural.controls.ads=false;window.__aural.controls.adsHeld=false");
      await js("const A=window.__aural,s=A.sim,y=s.you.s.pos,f=[-Math.sin(A.viewNow().yaw),-Math.cos(A.viewNow().yaw)];s.smokes.cast(0,s.tick,y.x,y.y+1.5,y.z,y.x+f[0]*4,y.y,y.z+f[1]*4)"); await wait(2500); await late('smoke');
      await js("window.__aural.sim.you.hp=1"); await wait(25000); await late('a while, deaths ' + await js('return window.__aural.combat().deaths'));
      await js("window.__aural.menu()"); await wait(3000); await late('back in the lobby');
    }
  }
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
