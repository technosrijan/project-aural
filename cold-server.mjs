import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
let n = 0; process.on('SIGUSR2', () => writeFileSync('/tmp/asked', String(n)));
createServer((q, r) => { n++; const p = new URL(q.url, 'http://x').pathname.replace('/project-aural/', '');
  if (p === '__setup') { r.writeHead(200, { 'content-type': 'text/html' }).end("<script>localStorage.setItem('aural.setup','1');localStorage.setItem('aural.playTurned','1');location.replace('./')</script>"); return; }
  try { const b = readFileSync(join('dist', p || 'index.html')); r.writeHead(200, { 'content-type': T[extname(p) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(b); } catch { r.writeHead(404).end(); } }).listen(4180);
