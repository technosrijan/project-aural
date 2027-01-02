// the old and the new game in Safari on a simulated iPhone, touched for real (the Mac's own mouse on the Simulator's window)
import { exec } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
const D = process.argv[2], say = (...a) => console.log('SIM', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => new Promise((r) => exec(c, { timeout: 90000 }, (e, o, x) => r(e ? 'ERR ' + (x || e.message).slice(0, 200) : o.trim())));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
// each page asks for its next order and sends back the answer
const IN = `<script>(()=>{localStorage.setItem('aural.setup','1');const me=new URLSearchParams(location.search).get('run')||'-';
addEventListener('pointerdown',e=>{window.__last=[Math.round(e.clientX),Math.round(e.clientY),(e.target.className&&e.target.className.baseVal!==undefined?'svg':e.target.className||e.target.id||e.target.tagName)+''];window.__downs=(window.__downs||0)+1;},{capture:true,passive:true});
addEventListener('pointerup',e=>{window.__act=navigator.userActivation?navigator.userActivation.isActive:'?';},{capture:true,passive:true});
const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(f)=>window.__slow?setTimeout(()=>f(performance.now()),400):raf(f);
const go=async()=>{for(;;){try{const r=await fetch('/order?run='+me,{cache:'no-store'});const o=await r.json();if(o.js){let v;try{v=await (0,eval)('(async()=>{'+o.js+'})()');}catch(e){v='ERR '+e.message;}await fetch('/answer?id='+o.id,{method:'POST',body:JSON.stringify(v===undefined?null:v)});}}catch(e){}await new Promise(r=>setTimeout(r,250));}};go();})();</script>`;
const PAGE = '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;touch-action:none}</style>';
const orders = new Map(), answers = new Map(); let n = 0;
for (const [port, dir] of [[4173, '/tmp/old'], [4174, '/tmp/new']]) createServer(async (q, a) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/order') { const o = orders.get(u.searchParams.get('run')); if (o) orders.delete(u.searchParams.get('run')); a.setHeader('content-type', 'application/json'); a.end(JSON.stringify(o ?? {})); return; }
  if (u.pathname === '/answer') { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { answers.get(u.searchParams.get('id'))?.(JSON.parse(b)); a.end(); }); return; }
  if (u.pathname === '/plain') { a.setHeader('content-type', 'text/html'); a.end(PAGE + IN); return; }
  let p = decodeURIComponent(u.pathname.replace('/project-aural/', '/')); if (p.endsWith('/')) p += 'index.html';
  if (/^\/sw\.js/.test(p)) { a.statusCode = 404; a.end(); return; } // (no saved copy: each page is the one on disk)
  try { let b = await readFile(dir + p); if (p.endsWith('index.html')) b = b.toString().replace('<head>', '<head>' + IN); a.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream'); a.end(b); } catch { a.statusCode = 404; a.end(); }
}).listen(port);
let run = '', runs = 0;
const js = (code, ms = 20000) => new Promise((r) => { const id = String(++n); const t = setTimeout(() => r('no answer'), ms); answers.set(id, (v) => { clearTimeout(t); r(v); }); orders.set(run, { id, js: code }); });
const open = async (port, path) => { run = 'r' + (++runs); const u = `http://localhost:${port}${path}${path.includes('?') ? '&' : '?'}run=${run}`; const o = await sh(`xcrun simctl openurl ${D} "${u}"`); if (o) say('open', o); };
const until = async (code, s) => { for (let i = 0; i < s; i++) { if (await js(`return !!(${code})`, 5000) === true) return true; await wait(1000); } say('gave up on', code); return false; };
let map = null; // page to window
const press = (x, y, ms, dx = 0) => sh(`/tmp/tap ${x} ${y} ${ms} ${dx}`);
const touch = async (cx, cy, ms = 60, dx = 0) => { const at = await press(map.ax + cx * map.k, map.ay + cy * map.k, ms, dx * map.k); await wait(1500); const l = await js('return [window.__last,window.__downs,window.__act]'); return `pressed ${Math.round(cx)},${Math.round(cy)}; page felt ${JSON.stringify(l)}`; };
const look = () => js("const a=window.__aural.audio,c=a.ctx;const t=c?c.currentTime:0;await new Promise(r=>setTimeout(r,1200));return (c?c.state:'none')+' clock moved '+(c?(c.currentTime-t).toFixed(1):0)+' '+JSON.stringify(a.report?a.report().log.slice(-5):'')");
const shot = (f) => sh(`xcrun simctl io ${D} screenshot /tmp/shots/${f}.png`);
// where the page is in the window
await open(4174, '/plain'); await until('1', 60); await wait(6000);
await press(100, 250, 60); await wait(1500); const a = (await js('return window.__last')) ; await press(200, 450, 60); await wait(1500); const b = await js('return window.__last'); say('felt', JSON.stringify([a, b])); await shot('plain');
const k = 200 / (b[1] - a[1]); map = { k, ax: 100 - a[0] * k, ay: 250 - a[1] * k }; say('map', JSON.stringify(map));
const HIDE = "const st=document.createElement('style');st.textContent='.rotate-overlay{display:none!important}';document.head.append(st)";
const MATCH = '/project-aural/?autostart=match&mode=tdm';
const match = async (port) => { await open(port, MATCH); const ok = await until('window.__aural&&window.__aural.sim.match&&window.__aural.stats.totalFrames>20', 120); await js('window.__slow=true;'+HIDE); await wait(4000); return ok; };
const fire = () => js("const r=document.querySelector('.hud-fire').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]");
for (const [v, port] of [['OLD', 4173], ['NEW', 4174]].filter((x) => x[0] === process.argv[3])) try {
  await match(port); say(v, '1 match began by itself, no touch:', await look()); await shot(v + '-match');
  let f = await fire();
  say(v, '  ', await touch(innerX(), 260, 200, 80)); say(v, '1 a swipe:', await look());
  say(v, '  ', await touch(f[0], f[1], 900)); say(v, '1 a long hold on fire:', await look());
  say(v, '  ', await touch(f[0], f[1], 60)); say(v, '1 a tap on fire:', await look());
  for (let i = 0; i < 4; i++) await touch(f[0], f[1], 60); say(v, '1 four more taps:', await look());
  // the sound running, then cut
  await js('window.__aural.audio.unlock()'); await touch(f[0], f[1], 60); say(v, '2 told to unlock, then a tap:', await look());
  await js('void window.__aural.audio.ctx.suspend()'); await wait(8000); say(v, '2 stopped from outside, 8 s, no touch:', await look());
  await touch(f[0], f[1], 60); say(v, '2 and a tap:', await look());
  await js('void window.__aural.audio.ctx.close()'); await wait(3000); await touch(f[0], f[1], 60); await wait(1500); say(v, '3 closed from outside, a tap:', await look());
  await touch(f[0], f[1], 60); say(v, '3 and another:', await look());
  await sh(`xcrun simctl launch ${D} com.apple.Preferences`); await wait(8000); await sh(`xcrun simctl launch ${D} com.apple.mobilesafari`); await wait(6000); say(v, '4 put away and back, no touch:', await look());
  await touch(f[0], f[1], 60); say(v, '4 and a tap:', await look()); await shot(v + '-end');
  await open(port, '/project-aural/?sig=local&join=ABCD&map=piazza'); await until("window.__aural&&document.querySelector('.fr')", 100); await js('window.__slow=true;'+HIDE); await wait(4000); say(v, '5 friend link, no touch:', await look()); await shot(v + '-room');
  say(v, '  ', await touch(innerX(), 30)); say(v, '5 a tap in the room:', await look());
} catch (e) { say('ERR', v, e.stack); }
function innerX() { return 190; }
process.exit(0);
