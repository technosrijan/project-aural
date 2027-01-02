// node lab/lab.mjs sim <udid> | webkit | chromium: an old phone gets the new version, then the next one, then no internet
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join } from 'node:path';
const [mode, udid] = process.argv.slice(2), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const t0 = Date.now(), say = (...a) => console.log('LAB', ((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let dir = 'old', down = false, tap = false, st = {}, last = '', bytes = 0, files = 0;
createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  if (p === '/__r') { let b = ''; q.on('data', (c) => { b += c; }).on('end', () => { st = JSON.parse(b); const { up, ...k } = st, s = JSON.stringify(k); if (s !== last) { last = s; say('page', s, `${up} ms`); } r.end(tap ? 'tap' : ''); }); return; }
  if (p === '/__setup') { r.writeHead(200, { 'content-type': 'text/html' }).end("<script>localStorage.setItem('aural.setup','1');localStorage.setItem('aural.playTurned','1')</script>ready"); return; }
  if (down) { r.destroy(); return; }
  try { const n = p.replace('/project-aural/', '') || 'index.html', b = readFileSync(join(`dist-${dir}`, n)); bytes += b.length; files++; r.writeHead(200, { 'content-type': T[extname(n)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(b); } catch { r.writeHead(404).end(); }
}).listen(4180);
const U = 'http://localhost:4180/project-aural/'; mkdirSync('/tmp/shots', { recursive: true });
let page, ctx, browser;
if (mode !== 'sim') { const pw = await import('@playwright/test'); browser = await pw[mode].launch(); ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, hasTouch: true }); page = await ctx.newPage(); }
const sim = (...a) => execFileSync('xcrun', ['simctl', ...a], { stdio: 'pipe' });
let gone = ''; // (the page before: what it still says doesn't count)
const go = async (u) => { gone = st.id ?? gone; st = {}; if (mode === 'sim') { try { sim('terminate', udid, 'com.apple.mobilesafari'); } catch {} await wait(2500); for (let i = 0; i < 5; i++) try { sim('openurl', udid, u); break; } catch { say('openurl again'); await wait(5000); } } else await page.goto(u, { waitUntil: 'commit' }); };
const pic = async (n) => { try { if (mode === 'sim') sim('io', udid, 'screenshot', `/tmp/shots/${n}.png`); else await page.screenshot({ path: `/tmp/shots/${mode}-${n}.png` }); } catch (e) { say('pic', e.message); } };
let bad = 0;
const until = async (what, f, ms = 90_000) => { const a = Date.now(); while (Date.now() - a < ms) { if (st.id !== gone && f(st)) { say('OK  ', what, `(${((Date.now() - a) / 1000).toFixed(1)} s)`); return true; } await wait(200); } bad++; say('FAIL', what, JSON.stringify(st)); await pic(`fail-${bad}`); return false; };
await go('http://localhost:4180/__setup'); await wait(4000);
await go(U); await until('the old version is up and saved', (s) => s.tag === 'old' && s.ctl && !s.boot, 150_000);
await go(U); await until('the old version opens again', (s) => s.tag === 'old' && !s.boot);
say('--- the new version is out'); dir = 'new'; bytes = files = 0;
await go(U); await until('the old page gave way to the new one', (s) => s.tag === 'new', 120_000); say(`${files} files, ${(bytes / 1e6).toFixed(1)} MB so far`);
await until('the new version is in the lobby, asking nothing', (s) => s.tag === 'new' && !s.boot && !s.q); await until('and saved', (s) => s.saved, 150_000); say(`${files} files, ${(bytes / 1e6).toFixed(1)} MB in all`); await wait(3000); await pic('1-new');
down = true; await go(U); await until('the new version opens with no internet', (s) => s.tag === 'new' && !s.boot && !s.q); down = false;
await go(U); await until('opened again: no question', (s) => s.tag === 'new' && !s.boot && !s.q);
say('--- and the next one'); dir = 'next'; bytes = files = 0;
await go(U); await until('it asks', (s) => s.tag === 'new' && s.q === 'Update to play'); await wait(4000); await pic('2-asks'); if (st.tag !== 'new' || !st.q) { bad++; say('FAIL it did not wait'); }
tap = true; await until('the next version came', (s) => s.tag === 'next'); tap = false; await until('and is in the lobby, asking nothing', (s) => s.tag === 'next' && !s.boot && !s.q); say(`${files} files, ${(bytes / 1e6).toFixed(1)} MB`); await pic('3-next');
down = true; await go(U); await until('the next version opens with no internet', (s) => s.tag === 'next' && !s.boot && !s.q); down = false;
if (mode !== 'sim') {
  say('--- an old phone in the middle of a match when the new one comes'); dir = 'old'; await ctx.close(); ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, hasTouch: true }); page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await go('http://localhost:4180/__setup'); await wait(1500); await go(U); await until('old, saved', (s) => s.tag === 'old' && s.ctl && !s.boot, 150_000);
  await go(U + '?autostart=match&mode=tdm&size=3'); await wait(3000); dir = 'new'; await until('the new worker is there', () => true); await until('the match is on', (s) => s.tag === 'old' && s.match); const id = st.id; await wait(20_000);
  say(st.id === id && st.tag === 'old' ? 'OK   the match goes on, no new start' : 'FAIL it started again', JSON.stringify(st)); await pic('4-match'); say('errors', JSON.stringify(errors));
}
say(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(0);
