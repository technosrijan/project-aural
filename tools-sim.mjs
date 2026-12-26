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
await js("const st=document.createElement('style');st.textContent='.rotate-overlay{display:none!important}';document.head.append(st);window.__seen=[];for(const t of ['touchstart','touchend','pointerdown','click','input','change'])addEventListener(t,e=>window.__seen.push(t),true);window.__aural.hud.setEditing(true);window.__aural.stepFrames(1)");
await wait(1500); await shot('open');
const opt = (k) => js(`return window.__aural.tuning.hudOpts[arguments[0]]`, k);
const mid = (q, f = 0.5) => js("const e=document.querySelector(arguments[0]);e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.left+r.width*arguments[1],r.top+r.height/2]", q, f);
const seen = () => js('const s=window.__seen;window.__seen=[];return s.join(" ")');
const res = [];
const check = async (name, key, act) => { try { const was = await opt(key); await seen(); await act(); const is = await opt(key); const ok = JSON.stringify(was) !== JSON.stringify(is); res.push(ok); say(ok ? 'WORKS' : 'DEAD ', name, was, '->', is, '|', await seen()); } catch (e) { res.push(false); say('ERR', name, e.message); } };
// Safari's own idea of a tap on an element, to compare with
const press = async (q) => { await mid(q); const e = await call('POST', S + '/element', { using: 'css selector', value: q }); await call('POST', S + `/element/${Object.values(e)[0]}/click`, {}); await wait(1000); };
await check('Safari tap, box: rescope', 'rescope', () => press('.hud-card [data-k=rescope]'));
await check('Safari tap, button: crosshair', 'crosshairStyle', () => press('.hud-card [data-a=xh][data-v=circle]'));
await check('Safari tap, bar button (always worked): layout 2', 'activeLayout', () => press('.hud-editbar [data-a=slot][data-i="1"]'));
const jm = await opt('joystickMode');
await check('button: joystick', 'joystickMode', async () => { await touch(...await mid(`.hud-card [data-a=jmode][data-v=${jm === 'fixed' ? 'floating' : 'fixed'}]`)); });
await check('box: snap', 'snap', async () => { await touch(...await mid('.hud-card [data-k=snap]')); });
await check('button: crosshair', 'crosshairStyle', async () => { await touch(...await mid('.hud-card [data-a=xh][data-v=dot]')); });
for (const [k, p] of [['scale', 'scale'], ['gopacity', 'opacity'], ['xsize', 'crosshairSize'], ['xgap', 'crosshairGap'], ['xlen', 'crosshairLength'], ['xth', 'crosshairThickness']])
  await check(`slider: ${p}`, p, async () => {
    const [f, lo, hi] = await js("const e=document.querySelector(arguments[0]);return [(e.value-e.min)/(e.max-e.min),+e.min,+e.max]", `.hud-card input[data-k=${k}]`);
    const w = await js("return document.querySelector(arguments[0]).getBoundingClientRect().width", `.hud-card input[data-k=${k}]`);
    const [x, y] = await mid(`.hud-card input[data-k=${k}]`, 0); const at = (v) => x + 8 + (w - 16) * v;
    await touch(at(f), y, at(f > 0.5 ? 0.15 : 0.85), y);
  });
await shot('after');
try { await touch(...await mid('.hud-editbar [data-a=share]')); say('share open', await js("return document.querySelector('.hud-modal').classList.contains('on')"));
await touch(...await mid('.hud-modal [data-a=close]')); say('share closed by its button', await js("return !document.querySelector('.hud-modal').classList.contains('on')")); } catch (e) { say('ERR', e.message); }
say('RESULT', res.filter(Boolean).length, 'of', res.length);
try {
const top = () => js("return document.querySelector('.hud-card').scrollTop");
await js("document.querySelector('.hud-card').scrollTop=0"); const [hx, hy] = await mid('.hud-card .lbl2'); await js("document.querySelector('.hud-card').scrollTop=0");
const t0 = await top(); await touch(hx, 420, hx, 180); await wait(600); say((await top()) !== t0 ? 'WORKS' : 'DEAD ', 'scrolling the card', t0, '->', await top());
} catch (e) { say('ERR scroll', e.message); }
try { await call('DELETE', S); } catch {}
process.exit(0);
