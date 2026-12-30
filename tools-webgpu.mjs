import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] }), pg = await br.newPage({ deviceScaleFactor: 1, viewport: { width: 852, height: 393 } });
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
const T0 = Date.now(); setTimeout(() => { say('out of time'); process.exit(0); }, 12 * 60000);
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
const go = (u) => open('http://localhost:4173/project-aural/' + u);
mkdirSync('/tmp/shots', { recursive: true });
const save = (n, d) => writeFileSync(`/tmp/shots/${MODE}-${n}`, Buffer.from(d.split(',')[1], 'base64'));
try {
  await go('webgpu-test-hanabi.html?lab'); await until('return !!window.__ready', 150000); say('trouble', await js('return String(window.__trouble||"none")'));
  say('gfx', JSON.stringify(await js('const e=window.__lab;return e&&{w:e.gfx.width,h:e.gfx.height,draws:e.gpu&&e.gpu.draws,tri:e.gpu&&e.gpu.triangles,gd:e.gfx.drawCalls,gt:e.gfx.triangles,missed:e.gpu&&[...e.gpu.missed],t:e.gpu&&e.gpu.trouble,units:e.gpu&&e.gpu.units.size}')));
  for (const t of [1, 9, 17, 25, 40]) {
    say('at', t, JSON.stringify(await run(`const e=window.__lab,r=await e.both(${t}),d=e.apart(r.a,r.b);const pic=(p)=>{const c=document.createElement('canvas');c.width=r.w;c.height=r.h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p),r.w,r.h),0,0);return c.toDataURL('image/jpeg',0.92)};const x=new Uint8Array(r.a.length);for(let i=0;i<x.length;i+=4){for(let k=0;k<3;k++)x[i+k]=Math.min(255,Math.abs(r.a[i+k]-r.b[i+k])*6);x[i+3]=255;}window.__p=[pic(r.a),pic(r.b),pic(x)];d.trouble=e.gpu.trouble;return d`)));
    for (const [k, n] of [[0, 'gl'], [1, 'gpu'], [2, 'diff']]) save(`t${t}-${n}.jpg`, await js(`return window.__p[${k}]`));
  }
  say('ms a picture', JSON.stringify(await run(`const e=window.__lab,g=e.gfx.renderer,G=g.getContext(),px=new Uint8Array(4),out=[];for(const t of [1,9,17]){e.pose(t,t*1000);const f=async(w)=>{const wait=async()=>{if(w==='gl'){g.setRenderTarget(null);G.readPixels(0,0,1,1,G.RGBA,G.UNSIGNED_BYTE,px)}else await e.gpu.done()};for(let i=0;i<20;i++)e.draw(w);await wait();const a=performance.now();let c=0;for(let i=0;i<100;i++){const b=performance.now();e.draw(w);c+=performance.now()-b}await wait();return[+((performance.now()-a)/100).toFixed(2),+(c/100).toFixed(2)]};out.push([t,await f('gl'),await f('gpu'),await f('gl'),await f('gpu')])}return out`)));
  // the whole run, as on the phone, but shorter
  await go('webgpu-test-hanabi.html?part=2.5'); await wait(1500); save('home.png', 'x,' + await picture()); await js("document.getElementById('go').click()"); await until('return !!window.__trial', 260000); say('RUN', JSON.stringify(await js('return window.__trial'))); await wait(500); save('result.png', 'x,' + await picture());
  await js("document.getElementById('look')&&document.getElementById('look').click()"); await wait(1500); await js("document.querySelectorAll('.bar button')[1].click()"); await wait(1000); save('look.png', 'x,' + await picture());
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
