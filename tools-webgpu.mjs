import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODE = process.argv[2].replace(/\d/, ''), B = 'http://localhost:4444', say = (...a) => console.log('PAINT', MODE, ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let js, run, open, picture, end = async () => {}, size = async () => {};
if (MODE === 'chrome') {
  const { chromium } = await import('@playwright/test');
  const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] }), pg = await br.newPage({ viewport: { width: 1200, height: 700 } });
  pg.setDefaultTimeout(280000); pg.on('console', (m) => { if (m.type() !== 'log') say('CON', m.text().slice(0, 700)); }); pg.on('pageerror', (e) => say('PAGE', e.message));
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
  // is it the machine that goes down to 30 a second after a while? A page with nothing on it, and then the game with nothing of the check
  const COUNT = (n) => `window.__c=[];let n=0,t0=performance.now();const f=(t)=>{n++;if(t-t0>=5000){window.__c.push(Math.round(n*1000/(t-t0)));n=0;t0=t;}if(window.__c.length<${n})requestAnimationFrame(f);};requestAnimationFrame(f);`;
  if (process.argv[2] === 'safari1') { await go('credits-none.html'); await js(COUNT(24)); await until('return window.__c.length>=24', 200000); say('blank page fps per 5 s', await js("return window.__c.join(' ')")); }
  await go('?map=hanabi'); if (MODE !== 'chrome') await size(852, 393); await js(COUNT(20)); await until('return window.__c.length>=20', 200000); say('lobby fps per 5 s', await js("return window.__c.join(' ')"));
  await go('?map=hanabi&bench=ask&part=1'); await until("return !!(window.__aural&&window.__aural.ask)", 330000); say('byRound', await js("return window.__aural.ask.results.map(r=>r.id+': '+r.byRound).join(' | ')"));
  say('same', JSON.stringify(await run(`const a=window.__aural,g=a.gfx,gl=g.renderer.getContext();const px=(m)=>{g.render(g.lastOverlay);let s;if(m){s=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();gl.getSyncParameter(s,gl.SYNC_STATUS);}gl.bindFramebuffer(gl.FRAMEBUFFER,null);const p=new Uint8Array(g.width*g.height*4);gl.readPixels(0,0,g.width,g.height,gl.RGBA,gl.UNSIGNED_BYTE,p);if(s)gl.deleteSync(s);return p;};const out=[];for(let k=0;k<6;k++){const x=px(0),y=px(0),z=px(1);let n=0,m=0;for(let i=0;i<x.length;i++){if(x[i]!==y[i])n++;if(x[i]!==z[i])m++;}out.push(n+'/'+m);}return {plainAgain_withMarker:out.join(' ')}`)));
} catch (e) { say('ERR', e.message); }
try { await end(); } catch {}
process.exit(0);
