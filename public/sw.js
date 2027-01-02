/**
 * The copy of the game this phone keeps (src/platform/update.ts fills it, this hands it out). It holds no list of its
 * own: the store says which version is complete, every file under the fingerprint of what is in it, and a page that opens
 * gets that version and no other. Written to change as seldom as possible; it works for every version of the game.
 */
const BASE = new URL('./', self.location).href, STORE = 'aural-files', CURRENT = BASE + 'aural-version';
/** path: [fingerprint, size] of each file of the saved version; null: none is complete yet */
let files = null;

async function saved() {
  try { const r = await (await caches.open(STORE)).match(CURRENT); return r ? (await r.json()).files : null; } catch { return null; }
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), path = url.pathname.slice(new URL(BASE).pathname.length);
  // (?h= is the update itself, which has to come from the server, like the word on which version is the newest)
  if (e.request.method !== 'GET' || !url.href.startsWith(BASE) || url.searchParams.has('h') || path === 'version.json' || path === 'sw.js') return;
  e.respondWith(answer(e.request, path));
});

async function answer(request, path) {
  const opening = request.mode === 'navigate';
  if (opening || !files) files = await saved();
  const has = (p) => !!files && Object.prototype.hasOwnProperty.call(files, p);
  const name = has(path || 'index.html') ? path || 'index.html' : opening && has('index.html') ? 'index.html' : '';
  if (name) { const r = await (await caches.open(STORE)).match(`${BASE}${name}?h=${files[name][0]}`); if (r) return r; }
  // Nothing saved yet, or not this file. What an earlier version left on the phone still helps: a name with its content's
  // own hash in it is the same file wherever it lies; anything else only when the network has no answer.
  const left = () => caches.match(BASE + (path || 'index.html'), { ignoreSearch: true });
  if (/^(?:assets|maps)\/.+-[\w-]{8}\.\w+$/.test(path)) return (await left()) || fetch(request);
  const net = fetch(request);
  try {
    const slow = opening ? new Promise((ok) => setTimeout(async () => { const r = await left(); if (r) ok(r); }, 4000)) : null;
    return await (slow ? Promise.race([net, slow]) : net);
  } catch (e) { const r = await left(); if (r) return r; throw e; }
}
