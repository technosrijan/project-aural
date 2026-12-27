// real touches in Safari on a simulated iPhone, through Safari's own WebDriver
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const B = 'http://localhost:4444', say = (...a) => console.log('SIM', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' }); await wait(2500);
const call = async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(p === '/session' ? 100000 : 45000) }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
let s;
for (let i = 0; i < 7 && !s; i++) try { s = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': process.argv[2] } } }); } catch (e) { say('session', e.message); await wait(8000); }
if (!s) process.exit(1);
say('on', JSON.stringify(s.capabilities).slice(0, 400));
const S = `/session/${s.sessionId}`, js = (script, ...args) => call('POST', S + '/execute/sync', { script, args });
const until = async (script, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(script)) return true; } catch (e) { say('js', e.message); } await wait(1000); } say('gave up on', script); return false; };
mkdirSync('/tmp/shots', { recursive: true });
const shot = async (n) => { try { writeFileSync(`/tmp/shots/${n}.png`, Buffer.from(await call('GET', S + '/screenshot'), 'base64')); } catch (e) { say('shot', e.message); } };
const touch = async (x0, y0, x1 = x0, y1 = y0) => {
  const a = [{ type: 'pointerMove', duration: 0, x: Math.round(x0), y: Math.round(y0), origin: 'viewport' }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 90 }];
  if (x1 !== x0 || y1 !== y0) for (let i = 1; i <= 6; i++) a.push({ type: 'pointerMove', duration: 60, x: Math.round(x0 + (x1 - x0) * i / 6), y: Math.round(y0 + (y1 - y0) * i / 6), origin: 'viewport' });
  a.push({ type: 'pointerUp', button: 0 }, { type: 'pause', duration: 250 });
  await call('POST', S + '/actions', { actions: [{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: a }] }); await call('DELETE', S + '/actions').catch(() => {}); await wait(1000);
};
await call('POST', S + '/url', { url: 'http://localhost:4173/project-aural/' });
await js("localStorage.setItem('aural.setup','1')");
await call('POST', S + '/url', { url: 'http://localhost:4173/project-aural/?autostart' });
await until('return !!(window.__aural && window.__aural.stats && window.__aural.stats.totalFrames > 3)', 90000);
await js("const st=document.createElement('style');st.textContent='.rotate-overlay{display:none!important}';document.head.append(st);const a=window.__aural;a.tuning.input.peekMode=a.tuning.input.adsMode='mixed';a.tuning.hud.leanL.visible=a.tuning.hud.leanR.visible=true;a.hud.layout();window.__t=[0,0];addEventListener('pointerdown',e=>{window.__t[0]=e.timeStamp},true);addEventListener('pointerup',e=>{window.__t[1]=e.timeStamp},true);a.stepFrames(1)");
await wait(1000); await shot('match');
const hold = async (x, y, ms) => { await call('POST', S + '/actions', { actions: [{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: ms }, { type: 'pointerUp', button: 0 }, { type: 'pause', duration: 250 }] }] }); await call('DELETE', S + '/actions').catch(() => {}); await wait(700); };
for (const id of ['leanL', 'ads']) for (const ms of [40, 100, 160, 200, 240, 300, 60, 120, 180, 220, 260]) {
  try {
    await js("const a=window.__aural;a.controls.ads=false;a.controls.leanL=false;a.controls.releaseAll();window.__t=[0,0]");
    const [x, y] = await js("const r=document.querySelector(arguments[0]).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]", `.hud-${id}`);
    await hold(x, y, ms);
    const [t, on, lim] = await js("const a=window.__aural;return [window.__t[1]-window.__t[0], a.controls[arguments[0]], a.tuning.input.mixedMs||260]", id);
    say(id, `asked ${ms}, finger down ${Math.round(t)} ms:`, on ? 'stays on (tap)' : 'let go (hold)', on === (t <= lim) ? 'RIGHT' : 'WRONG');
  } catch (e) { say('ERR', id, ms, e.message); }
}
try { await call('DELETE', S); } catch {}
process.exit(0);
