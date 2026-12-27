// Safari on a simulated iPhone: open the game once, take the server away, open it again
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
const B = 'http://localhost:4444', say = (...a) => console.log('SIM', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
let asked = 0;
const srv = createServer((q, r) => { asked++; const p = new URL(q.url, 'http://x').pathname.replace('/project-aural/', ''); try { const b = readFileSync(join('dist', p || 'index.html')); r.writeHead(200, { 'content-type': T[extname(p) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(b); } catch { r.writeHead(404).end(); } }).listen(4180);
const U = 'http://localhost:4180/project-aural/';
spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' }); await wait(2500);
const call = async (m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(p === '/session' ? 100000 : 45000) }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
let s;
for (let i = 0; i < 7 && !s; i++) try { s = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': process.argv[2] } } }); } catch (e) { say('session', e.message); await wait(8000); }
if (!s) process.exit(1);
say('on', JSON.stringify(s.capabilities).slice(0, 300));
const S = `/session/${s.sessionId}`, js = (script, ...args) => call('POST', S + '/execute/sync', { script, args });
const until = async (script, ms) => { const t = Date.now(); let last = ''; while (Date.now() - t < ms) { try { if (await js(script)) return Math.round((Date.now() - t) / 100) / 10; } catch (e) { if (e.message !== last) say('js', last = e.message); } await wait(700); } return -1; };
mkdirSync('/tmp/shots', { recursive: true });
const shot = async (n) => { try { writeFileSync(`/tmp/shots/${n}.png`, Buffer.from(await call('GET', S + '/screenshot'), 'base64')); } catch (e) { say('shot', e.message); } };
const where = async () => { try { return await js("return location.search+' born '+Math.round((Date.now()-performance.timeOrigin)/1000)+' s ago, '+document.readyState+', map '+(window.__aural&&window.__aural.mapId)+', bar '+(document.getElementById('boot-pct')||{}).textContent+', sw '+!!navigator.serviceWorker.controller"); } catch (e) { return e.message; } };
const go = async (u) => { try { await call('POST', S + '/url', { url: u }); } catch (e) { say('go', e.message.slice(0, 160)); } };
const UP = "const a=window.__aural;return !!(a&&a.bootDone&&a.bootDone()&&a.texturesReady())";
const pct = async () => { try { return await js("const e=document.getElementById('boot-pct');return e?e.textContent+' '+document.getElementById('boot-what').textContent:(window.__aural?'game up':'no loading screen: '+document.title)"); } catch (e) { return e.message; } };
await go(U); await js("localStorage.setItem('aural.setup','1');localStorage.setItem('aural.playTurned','1')"); await go(U);
say('online: lobby after', await until(UP, 120000), 's');
say('service workers', await js("return 'serviceWorker' in navigator"), '; saved after', await until("return !!navigator.serviceWorker.controller&&(!window.__reg||1)", 120000), 's');
await wait(6000);
say('saved files', await js("return !!navigator.serviceWorker.controller"), 'requests', asked);
srv.close(); srv.closeAllConnections(); await wait(500); const at = asked;
await go(U + '?again=1');
say('NO NETWORK: lobby after', await until(UP, 40000), 's |', await pct(), '|', await where()); await shot('offline-lobby');
if (process.env.OLD) { // the saved list itself
  say('map scripts saved', await js("return performance.getEntriesByType('resource').filter(e=>/maps\\//.test(e.name)).map(e=>e.name.split('/').pop()+' '+Math.round(e.duration)+'ms').join(', ')")); }
for (const m of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
  await go(`${U}?map=${m}&autostart=match&mode=tdm&size=3`);
  const t = await until(`const a=window.__aural;return !!(a&&a.mapId==='${m}'&&a.texturesReady()&&a.lightOk()&&a.bots().agents&&a.match()&&a.match().kind==='tdm'&&a.sim.tick>60)`, process.env.OLD ? 12000 : 60000);
  say(t >= 0 ? 'PLAYS' : 'DEAD ', m, t, 's |', await pct(), '|', await where()); if (m === 'jantar' || t < 0) await shot('offline-' + m);
}
say('requests after the network went', asked - at);
try { await call('DELETE', S); } catch {}
process.exit(0);
