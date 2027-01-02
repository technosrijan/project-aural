import { createServer, type Server } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Page } from '@playwright/test';
import { versionOf } from '../../scripts/version';

export const DIST = 'dist', BASE = '/project-aural/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

export interface Site {
  url: string; stop(): Promise<void>;
  /** every path asked for, in order */
  asked: string[];
  /** the version it has: change it and the next one is out */
  dir: string;
  /** requests it cuts off halfway, never answers, or answers with something else */
  drop: RegExp | null; hang: RegExp | null; garble: RegExp | null;
  /** ms before each answer */
  slow: number;
}
/** A server of our own, so a test can really take it away: a browser's "offline" switch breaks saved copies too in WebKit. */
export async function serve(dir = DIST, port = 0): Promise<Site> {
  const s: Server = createServer((q, r) => {
    const url = new URL(q.url!, 'http://x'), p = decodeURIComponent(url.pathname);
    site.asked.push(p);
    if (site.drop?.test(p)) { r.destroy(); return; }
    if (site.hang?.test(p)) return;
    let body: Buffer;
    try { if (!p.startsWith(BASE) || p.includes('..')) throw 0; body = readFileSync(join(site.dir, p.slice(BASE.length) || 'index.html')); } catch { r.writeHead(404).end(); return; }
    if (site.garble?.test(p)) body = Buffer.concat([body, Buffer.from(' ')]);
    setTimeout(() => r.writeHead(200, { 'content-type': TYPES[extname(p) || '.html'] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body), site.slow);
  });
  await new Promise<void>((ok) => s.listen(port, 'localhost', ok));
  const site: Site = {
    url: `http://localhost:${(s.address() as { port: number }).port}${BASE}`, asked: [], dir, drop: null, hang: null, garble: null, slow: 0,
    stop: () => new Promise((ok) => { s.close(() => ok()); s.closeAllConnections(); }),
  };
  return site;
}

/** The next version after the one in `dist`: a later build in which the page, one picture and one new file differ. */
export function nextVersion(n = 1): { dir: string; at: number } {
  const dir = mkdtempSync(join(tmpdir(), 'aural-')); cpSync(DIST, dir, { recursive: true });
  const html = readFileSync(join(dir, 'index.html'), 'utf8'), at = Number(/__build=\{at:(\d+)\}/.exec(html)![1]) + n;
  writeFileSync(join(dir, 'index.html'), html.replace(/__build=\{at:\d+\}/, `__build={at:${at}}`));
  writeFileSync(join(dir, 'agents/face-0.webp'), Buffer.concat([readFileSync(join(dir, 'agents/face-0.webp')), Buffer.from([n])]));
  writeFileSync(join(dir, `assets/new-abcdefg${n}.js`), `export default ${n};\n`);
  writeFileSync(join(dir, 'version.json'), JSON.stringify(versionOf(dir, at, `next ${n}`)));
  return { dir, at };
}

/** the whole game is on the phone, and a page that opens gets that copy */
export const kept = (page: Page) => page.waitForFunction(() => !!navigator.serviceWorker.controller && (window as any).__update.state().saved, null, { timeout: 120_000 });
export const lobbyUp = (page: Page) => page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.texturesReady(), null, { timeout: 90000 });
