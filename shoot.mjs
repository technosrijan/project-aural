import { webkit } from 'playwright'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import http from 'node:http';
mkdirSync('out', { recursive: true });
const T = { html: 'text/html', css: 'text/css', js: 'text/javascript', jpg: 'image/jpeg', woff2: 'font/woff2' };
http.createServer((q, r) => { const f = 'mock' + new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'); try { r.setHeader('content-type', T[f.split('.').pop()] ?? ''); r.end(readFileSync(f)); } catch { r.statusCode = 404; r.end(); } }).listen(8123);
const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 });
p.on('pageerror', (e) => writeFileSync('out/error.txt', String(e)));
for (const look of ['a', 'b']) for (const page of ['sens', 'xh', 'gfx', 'match']) { await p.goto(`http://localhost:8123/?look=${look}&page=${page}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); await p.screenshot({ path: `out/${look}-${page}.png` }); }
await b.close(); process.exit(0);
