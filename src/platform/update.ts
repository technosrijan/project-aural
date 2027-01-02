/**
 * The newest version first. vite.config.ts puts this file into the page itself, beside the loading screen, so that it runs
 * before the game's own code has arrived, and still does if that code is broken. It imports nothing for that reason.
 *
 * As the page opens it asks the server which version is the newest, while the game loads as always. If there is a newer one,
 * the loading screen asks the player to update, and only then does the game begin. No internet, or no answer within a few
 * seconds, and they play the version they have. An app that comes back from the background asks again, and shows what it
 * found as soon as nobody is in a match or a friend's room.
 *
 * A phone keeps the whole game (public/sw.js hands it out): each file is checked against its fingerprint as it comes, and a
 * version is used only once all of it is there. What didn't change since the last one isn't fetched again.
 */
export interface Version {
  /** when it was built (ms): the later one is the newer one */
  at: number;
  id: string;
  /** path: the start of its SHA-256, and about how many bytes travel for it */
  files: Record<string, [hash: string, bytes: number]>;
}
export interface Updater {
  /** resolves once the game may begin: no newer version, no answer, or the player went on without it */
  ready: Promise<void>;
  readonly clear: boolean;
  /** the loading screen is going: from now on a newer version waits for `free` */
  opened(): void;
  /** the lobby can be seen: time to save the game, if it isn't */
  loaded(): void;
  /** may the update come up now? (never under a match, or with friends) */
  free: () => boolean;
  /** how the page begins again */
  restart: () => void;
  /** asks the server again, when there is a reason to think of a newer version */
  look(): void;
  state(): { can: boolean; saved: boolean };
}

/** how long the start waits for an answer at most, counted from the first moment */
export const WAIT_MS = 3000;
/** after Update: how long until playing without it is offered, and how long a standstill may last */
export const SLOW_MS = 15_000, STILL_MS = 7000;
/** files at a time: while the player waits, and beside the game */
const FAST = 6, QUIET = 3, AGAIN_MS = 20_000;

export const sane = (v: unknown): v is Version => {
  const q = v as Version | null;
  return !!q && typeof q.at === 'number' && typeof q.files === 'object' && !!q.files && Array.isArray(q.files['index.html'])
    && Object.values(q.files).every((f) => Array.isArray(f) && /^[0-9a-f]{32}$/.test(f[0]) && f[1] >= 0);
};
export const sizeSaid = (bytes: number): string => (bytes < 1e6 ? 'less than 1 MB' : `about ${Math.round(bytes / 1e6)} MB`);

const STORE = 'aural-files', TRIED = 'aural:updated';
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export function start(mine: { at: number }, boot: HTMLElement | null, held: boolean): Updater {
  const base = new URL('./', location.href.split(/[?#]/)[0]).href, CURRENT = base + 'aural-version';
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  let can = !!sw && 'caches' in window && !!crypto.subtle;
  const key = (path: string, hash: string) => `${new URL(path, base).href}?h=${hash}`;
  const $ = (id: string) => boot!.querySelector<HTMLElement>('#up-' + id)!;

  // ---- what the phone holds
  /** (one that is there already does as well: with no internet it can't be asked for again) */
  const register = async () => { try { await sw!.register(base + 'sw.js', { scope: base }); } catch (e) { if (!sw!.controller) throw e; } };
  async function current(): Promise<Version | null> {
    try { const r = await (await caches.open(STORE)).match(CURRENT), v = r ? await r.json() : null; return sane(v) ? v : null; } catch { return null; }
  }
  /** which files of it are still missing here */
  async function missing(v: Version): Promise<string[]> {
    const have = new Set((await (await caches.open(STORE)).keys()).map((r) => r.url));
    return Object.keys(v.files).filter((p) => !have.has(key(p, v.files[p][0])));
  }
  async function hashOf(b: ArrayBuffer): Promise<string> {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b), 0, 16)].map((n) => n.toString(16).padStart(2, '0')).join('');
  }
  /** One file from the server, whole and of this version, or not at all. (Its caches can hold an older one for a few minutes.) */
  async function get(path: string, hash: string, justLoaded: boolean, stop: AbortSignal): Promise<Response> {
    const own = key(path, hash), ways: [string, RequestCache][] = [justLoaded ? [new URL(path, base).href, 'default'] : [own, 'no-store'], [own, 'reload'], [`${own}-${Date.now()}`, 'reload']];
    let why: unknown;
    for (let i = 0; i < ways.length; i++) {
      if (i) await sleep(400 * 3 ** (i - 1));
      if (stop.aborted) throw new Error('stopped');
      const c = new AbortController(), end = () => c.abort(), t = setTimeout(end, 30_000);
      stop.addEventListener('abort', end);
      try {
        const r = await fetch(ways[i][0], { cache: ways[i][1], signal: c.signal }), body = r.ok ? await r.arrayBuffer() : null;
        if (!body) why = new Error(`${path}: ${r.status}`);
        else if (await hashOf(body) !== hash) why = new Error(`${path}: another version`);
        else return new Response(body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } });
      } catch (e) { why = e; } finally { clearTimeout(t); stop.removeEventListener('abort', end); }
    }
    throw why;
  }
  /** Brings in what is missing of a version, and makes it the one this phone opens once all of it is there. */
  async function bring(v: Version, justLoaded: boolean, stop: AbortSignal, on: (done: number, all: number) => void): Promise<void> {
    const store = await caches.open(STORE), need = await missing(v), all = need.reduce((n, p) => n + v.files[p][1], 0);
    // versions before this way of keeping the game left theirs under other names; much of it is the same still
    const before = new Map<string, [Cache, Request]>();
    if (need.length) for (const n of await caches.keys()) if (/^workbox-precache/.test(n)) { const c = await caches.open(n); for (const r of await c.keys()) before.set(r.url.split('?')[0], [c, r]); }
    const old = async (path: string, hash: string): Promise<Response | null> => {
      const at = before.get(new URL(path, base).href), r = at && await at[0].match(at[1]); if (!r) return null;
      const body = await r.arrayBuffer();
      return await hashOf(body) === hash ? new Response(body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } }) : null;
    };
    let done = 0, next = 0; on(0, all);
    const line = async () => {
      while (next < need.length) {
        const p = need[next++], [hash, bytes] = v.files[p];
        await store.put(key(p, hash), (await old(p, hash).catch(() => null)) ?? await get(p, hash, justLoaded, stop));
        if (stop.aborted) throw new Error('stopped');
        on(done += bytes, all);
      }
    };
    await Promise.all(Array.from({ length: justLoaded ? QUIET : FAST }, line));
    await store.put(CURRENT, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } }));
  }
  /** This page runs the saved version, so nobody needs the one before it any more. (Half of a newer one is worth keeping.) */
  async function tidy(v: Version): Promise<void> {
    if (seen && seen.at > v.at) return;
    const store = await caches.open(STORE), keep = new Set([CURRENT, ...Object.keys(v.files).map((p) => key(p, v.files[p][0]))]);
    for (const r of await store.keys()) if (!keep.has(r.url)) await store.delete(r);
    for (const n of await caches.keys()) if (/^workbox-/.test(n)) await caches.delete(n);
  }
  let saved = false, saving = false;
  async function save(): Promise<void> {
    if (!can || saving) return;
    saving = true;
    try {
      await register();
      // asks the phone not to clear the copy when it runs low on space: only as an installed app, where nobody is asked
      if (matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) void navigator.storage?.persist?.().catch(() => false);
      for (let i = 0; i < 4 && !asking; i++) {
        if (i) await sleep(60_000);
        const has = await current(), v = has && has.at >= mine.at ? has : seen?.at === mine.at ? seen : await newest(10_000);
        if (!v || v.at < mine.at || (v !== has && v.at !== mine.at)) continue; // (a newer one comes with the update, not by stealth)
        try { await bring(v, true, new AbortController().signal, () => {}); saved = true; if (v.at === mine.at) await tidy(v); return; } catch (e) { console.warn('saving the game', e); }
      }
    } catch (e) { console.warn('offline copy', e); } finally { saving = false; }
  }

  // ---- is there a newer one?
  let seen: Version | null = null, pending: Version | null = null, asking = false, looking = false, lookedAt = 0, off = false, poll = 0;
  async function newest(limit: number): Promise<Version | null> {
    if (navigator.onLine === false) return null;
    const c = new AbortController(), t = setTimeout(() => c.abort(), limit);
    try { const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store', signal: c.signal }), v = r.ok ? await r.json() : null; return sane(v) ? v : null; } catch { return null; } finally { clearTimeout(t); }
  }
  /** (a page that has just updated and still isn't the newer one isn't sent round in circles) */
  const tried = () => { try { return Number(sessionStorage.getItem(TRIED)) || 0; } catch { return 0; } };
  async function look(tries = 1): Promise<void> {
    if (looking || asking) return;
    looking = true; lookedAt = Date.now();
    let v: Version | null = null;
    for (let i = 0; i < tries && !v; i++) { if (i) await sleep(2500); v = await newest(12_000); }
    looking = false;
    if (!v) { off = true; return; }
    off = false; seen = v;
    if (v.at <= mine.at || v.at === tried()) return;
    pending = v;
    if (!clear && !open) void ask(); else if (!poll) poll = window.setInterval(() => { if (!pending || asking) { clearInterval(poll); poll = 0; } else if (isFree()) void ask(); }, 250);
  }

  // ---- the question, on the loading screen
  let clear = false, open = false, letGo = () => {};
  const ready = new Promise<void>((ok) => { letGo = () => { clear = true; ok(); }; });
  let retry = () => {};
  async function ask(): Promise<void> {
    let v = pending!; pending = null;
    if (!boot) { letGo(); return; }
    asking = true;
    let wanted = false, got = false, failed = false, full = false, stop = new AbortController(), wantedAt = 0, movedAt = 0, share = 0, bytes = -1;
    const need = can ? await missing(v).catch(() => { can = false; return null; }) : null; // (a private window can refuse to keep anything)
    if (need) bytes = need.reduce((n, p) => n + v.files[p][1], 0);
    const draw = () => {
      const slow = wanted && !got && !failed && (Date.now() - wantedAt > SLOW_MS || Date.now() - movedAt > STILL_MS), bad = wanted && failed;
      boot.classList.toggle('getting', wanted && !failed);
      $('title').textContent = bad ? 'The update didn’t arrive' : wanted ? 'Updating Aural' : 'Update to play';
      $('say').textContent = bad && full ? 'This phone has no room left for it. Free up some space and try again, or play the version you have.'
        : bad ? 'Check your internet and try again, or play the version you have.'
        : slow ? 'Your internet is slow right now. You can play the version you have and update next time.'
        : wanted ? 'Aural starts again by itself.'
        : `A newer version of Aural is out.${bytes > 0 ? ` It’s ${sizeSaid(bytes)}, and your` : ' Your'} progress stays as it is.`;
      $('go').textContent = bad ? 'Try again' : 'Update';
      $('go').hidden = wanted && !bad; $('skip').hidden = !(bad || slow);
      $('pct').textContent = `${got ? 100 : Math.min(99, Math.round(share * 100))}%`; $('fill').style.transform = `scaleX(${Math.max(0.03, share)})`;
      $('what').textContent = got ? 'Starting' : 'Downloading';
    };
    const clock = window.setInterval(draw, 500);
    const begin = async () => {
      failed = false; stop = new AbortController(); movedAt = Date.now();
      const on = (done: number, all: number) => { share = all ? done / all : 1; movedAt = Date.now(); draw(); };
      try {
        if (can) {
          const there = register(); there.catch(() => {});
          try { await bring(v, false, stop.signal, on); } catch (e) {
            // (yet another version went out meanwhile, and took this one's files with it)
            const n = stop.signal.aborted ? null : await newest(8000); if (!n || n.at <= v.at) throw e;
            v = n; await bring(v, false, stop.signal, on);
          }
          await there;
        }
        got = true; if (wanted) void go();
      } catch (e) { if (!stop.signal.aborted) { console.warn('update', e); failed = true; full = (e as Error)?.name === 'QuotaExceededError'; } }
      draw();
    };
    const go = async () => {
      try { sessionStorage.setItem(TRIED, String(v.at)); } catch { /* private mode */ }
      // (the worker that hands the new version out has to be there; without one the browser's own copy of the page is renewed)
      await Promise.race([can ? sw!.ready : fetch(base, { cache: 'reload' }).catch(() => null), sleep(5000)]);
      clearInterval(clock);
      try { me.restart(); } catch { location.reload(); } // (the game isn't all there yet, or never will be)
    };
    const leave = () => {
      stop.abort(); clearInterval(clock); asking = false; retry = () => {};
      $('go').onclick = $('skip').onclick = null;
      if (!clear) { boot.classList.remove('up', 'getting'); letGo(); return; }
      if (!saved) void save();
      boot.classList.add('out'); setTimeout(() => { if (!asking) { boot.remove(); boot.classList.remove('up', 'getting'); } }, 500);
    };
    $('go').onclick = () => { wanted = true; wantedAt = movedAt = Date.now(); if (got) void go(); else if (failed) void begin(); draw(); };
    $('skip').onclick = leave;
    // (the phone was put aside halfway and the download broke off)
    retry = () => { if (failed) { wantedAt = Date.now(); void begin(); } };
    if (!boot.isConnected) { boot.classList.remove('out'); document.body.appendChild(boot); }
    boot.classList.add('up'); draw();
    void begin();
  }

  /** (asked from a clock: the game may still be putting itself together) */
  const isFree = () => { try { return !!boot && !boot.isConnected && me.free(); } catch { return false; } };
  const me: Updater = {
    ready, get clear() { return clear; },
    opened: () => { open = true; },
    loaded: () => { void save(); },
    free: () => false, restart: () => location.reload(),
    look: () => { void look(); },
    state: () => ({ can, saved }),
  };
  const back = () => { if (asking) retry(); else if (Date.now() - lookedAt > AGAIN_MS || off) void look(2); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
  addEventListener('online', back);
  if (can) {
    void current().then((v) => { saved = !!v; });
    if (sw!.controller) void register().catch(() => {});
  }
  if (held) letGo();
  // (a busy moment of the game can hold up the answer and the clock alike: the answer goes first)
  void look().then(() => { if (!asking) letGo(); });
  setTimeout(() => setTimeout(() => { if (!asking) letGo(); }, 200), WAIT_MS);
  return me;
}

const w = typeof window === 'undefined' ? null : window as unknown as { __build?: { at: number }; __boot?: { el: HTMLElement }; __update?: Updater };
if (w?.__build) w.__update = start(w.__build, w.__boot?.el ?? null, /[?&](autostart|bench)/.test(location.search));
