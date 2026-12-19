import { Chan, PeerLink, type RouteInfo } from './peer';
import { PingStats } from './pingStats';
import { Room } from './room';
import { cleanCode, makeCode } from './signal';

/**
 * Connection test: two or more phones join one code, and the page shows whether
 * they linked, how (straight over Wi-Fi, through the router, or relayed), and
 * the ping, measured with packets the size of the game's world updates.
 */

const css = `
:root { color-scheme: dark; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; min-height: 100vh; background: #0b0e14; color: #eef2f7; font: 15px/1.4 -apple-system, system-ui, sans-serif;
  padding: calc(env(safe-area-inset-top) + 14px) calc(env(safe-area-inset-right) + 16px) calc(env(safe-area-inset-bottom) + 20px) calc(env(safe-area-inset-left) + 16px); }
h1 { font-size: 20px; letter-spacing: 0.12em; text-transform: uppercase; margin: 0 0 4px; }
p.sub { color: #8f9bad; margin: 0 0 14px; font-size: 13px; }
.row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin: 10px 0; }
button { font: 600 15px/1 -apple-system, system-ui, sans-serif; padding: 13px 18px; border-radius: 10px; border: 1px solid #2a3444; background: #18202d; color: #eef2f7; }
button.main { background: #ffc94a; color: #1a1305; border-color: #ffc94a; }
button:active { transform: scale(0.97); }
input { font: 700 22px/1 ui-monospace, Menlo, monospace; letter-spacing: 0.3em; width: 7.5em; padding: 10px 12px; text-transform: uppercase;
  border-radius: 10px; border: 1px solid #2a3444; background: #0f141d; color: #fff; }
.code { font: 700 46px/1 ui-monospace, Menlo, monospace; letter-spacing: 0.25em; color: #ffc94a; margin: 6px 0; }
.card { background: #121925; border: 1px solid #222c3b; border-radius: 12px; padding: 12px 14px; margin: 10px 0; }
.card b { font-weight: 650; }
.big { font-size: 22px; font-weight: 700; }
.ok { color: #3fe0c8; } .warn { color: #ffc94a; } .bad { color: #ff4d5a; } .mute { color: #8f9bad; font-size: 13px; }
pre { white-space: pre-wrap; font: 11px/1.35 ui-monospace, Menlo, monospace; color: #9fb0c4; max-height: 30vh; overflow: auto; margin: 0; }
`;

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const app = document.createElement('div');
document.body.appendChild(app);
const q = new URLSearchParams(location.search);

let room: Room | null = null;
const log: string[] = [];
const t0 = performance.now();
let bgCount = 0;
const events: string[] = [];

function note(s: string): void {
  const line = `${((performance.now() - t0) / 1000).toFixed(1).padStart(6)}s  ${s}`;
  log.push(line);
  if (log.length > 200) log.shift();
  const el = document.getElementById('log');
  if (el) el.textContent = log.join('\n');
}

interface LinkView { link: PeerLink; name: string; stats: PingStats; route: RouteInfo | null; connectMs: number; recv: number; el: HTMLDivElement }
const views = new Map<string, LinkView>();

function home(): void {
  app.innerHTML = `
    <h1>Aural · connection test</h1>
    <p class="sub">Checks that phones can link up for a match together. One phone hosts, the others join with its code.</p>
    <div class="row"><button class="main" id="host">Host a test</button></div>
    <div class="row"><input id="code" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button id="join">Join</button></div>
    <p class="mute">Works over the same Wi-Fi, or anywhere with internet. The phones need internet for a few seconds to find each other.</p>`;
  const input = document.getElementById('code') as HTMLInputElement;
  input.addEventListener('input', () => { input.value = cleanCode(input.value); });
  document.getElementById('host')!.onclick = () => void start('host', makeCode());
  document.getElementById('join')!.onclick = () => { const c = cleanCode(input.value); if (c.length === 4) void start('guest', c); else input.focus(); };
  const pre = q.get('join');
  if (pre && cleanCode(pre).length === 4) void start('guest', cleanCode(pre));
}

async function start(role: 'host' | 'guest', code: string): Promise<void> {
  const name = role === 'host' ? 'Host' : 'Phone ' + Math.floor(Math.random() * 90 + 10);
  app.innerHTML = `
    <h1>Aural · connection test</h1>
    ${role === 'host'
      ? `<p class="sub">On each other phone, open this page and join with</p><div class="code">${code}</div>`
      : `<p class="sub">Joining <b>${code}</b></p>`}
    <div class="card"><div id="sig" class="mute">Finding each other…</div></div>
    <div id="links"></div>
    <div class="row"><button id="copy">Copy results</button><button id="leave">Leave</button></div>
    <div class="card"><pre id="log"></pre></div>`;
  document.getElementById('leave')!.onclick = () => { room?.close(); room = null; views.clear(); const u = new URL(location.href); u.searchParams.delete('join'); history.replaceState(null, '', u.toString()); home(); };
  document.getElementById('copy')!.onclick = () => void copyResults(role, code);
  note(`${role} ${code} · ${navigator.userAgent}`);
  note(`standalone: ${(navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches}`);
  if (role === 'guest') { const u = new URL(location.href); u.searchParams.set('join', code); history.replaceState(null, '', u.toString()); }
  room = await Room.open(code, role, name);
  const sigEl = document.getElementById('sig')!;
  const showSig = (n: number) => {
    sigEl.innerHTML = n > 0
      ? `<span class="ok">Online</span> <span class="mute">· ${n} lookup server${n === 1 ? '' : 's'} reached</span>${role === 'host' ? ' · waiting for phones' : ' · looking for the host'}`
      : `<span class="warn">Reaching lookup servers…</span> <span class="mute">(needs internet)</span>`;
  };
  showSig(room.sig.up);
  room.onSignalUp = (n) => { showSig(n); note(`lookup servers up: ${n}`); };
  room.onVersionMismatch = (v) => note(`host runs a different version (${v}); update both phones`);
  room.onLink = (l, peerName) => {
    const connectMs = performance.now() - (role === 'guest' ? t0 : l.startedAt);
    note(`linked with ${peerName} in ${(l.openedAt - l.startedAt).toFixed(0)} ms`);
    addView(l, peerName, connectMs);
  };
  room.onLinkClosed = (id, why) => {
    note(`link to ${views.get(id)?.name ?? id} closed: ${why}`);
    const v = views.get(id);
    if (v) { v.el.querySelector('.state')!.innerHTML = `<span class="bad">Disconnected</span> <span class="mute">(${why})</span>`; views.delete(id); }
  };
  room.onData = (from, chan, data) => onData(from, chan, data);
}

function addView(link: PeerLink, name: string, connectMs: number): void {
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `<div><b>${name}</b> · <span class="state ok">Connected</span></div><div class="route big">…</div><div class="routeD mute"></div><div class="ping"></div>`;
  document.getElementById('links')!.appendChild(el);
  views.set(link.remoteId, { link, name, stats: new PingStats(), route: null, connectMs, recv: 0, el });
}

const PING = 1, ECHO = 2;
const pingBuf = new ArrayBuffer(8);
const pingView = new DataView(pingBuf);
// echoes are the size of a full world update (10 players), so the numbers match play
const echoBuf = new ArrayBuffer(420);
const echoView = new DataView(echoBuf);

function onData(from: string, chan: Chan, data: ArrayBuffer | string): void {
  if (chan !== Chan.U || typeof data === 'string') return;
  const v = new DataView(data);
  const type = v.getUint8(0), seq = v.getUint32(4);
  const lv = views.get(from);
  if (!lv) return;
  lv.recv++;
  if (type === PING) {
    echoView.setUint8(0, ECHO); echoView.setUint32(4, seq);
    lv.link.send(Chan.U, echoBuf);
  } else if (type === ECHO) {
    lv.stats.echo(seq, performance.now());
  }
}

// 30 pings a second each way, like the game's world updates
setInterval(() => {
  const now = performance.now();
  for (const lv of views.values()) {
    pingView.setUint8(0, PING); pingView.setUint32(4, lv.stats.sendNow(now));
    lv.link.send(Chan.U, pingBuf);
  }
}, 1000 / 30);

const ROUTE_TEXT: Record<RouteInfo['kind'], [string, string]> = {
  lan: ['Direct over your Wi-Fi', 'ok'],
  nat: ['Direct, through your router', 'ok'],
  relay: ['Relayed through a server', 'warn'],
  unknown: ['Connected (route unknown)', 'warn'],
};

setInterval(async () => {
  const now = performance.now();
  for (const lv of views.values()) {
    lv.route = await lv.link.route();
    const [txt, cls] = ROUTE_TEXT[lv.route.kind];
    lv.el.querySelector('.route')!.innerHTML = `<span class="${cls}">${txt}</span>`;
    lv.el.querySelector('.routeD')!.textContent = `you ${lv.route.local || '?'} → them ${lv.route.remote || '?'} ${lv.route.protocol} · linked in ${(lv.link.openedAt - lv.link.startedAt).toFixed(0)} ms`;
    const s = lv.stats.summary(now);
    const verdict = s.n < 10 ? ['Measuring…', 'mute']
      : s.p95 <= 40 && s.lossPct < 2 ? ['Great for a match', 'ok']
        : s.p95 <= 90 && s.lossPct < 6 ? ['Playable', 'warn'] : ['Too slow for a good match', 'bad'];
    lv.el.querySelector('.ping')!.innerHTML = s.n
      ? `<div class="big">${s.p50.toFixed(0)} ms <span class="mute">ping</span> · <span class="${verdict[1]}">${verdict[0]}</span></div>
         <div class="mute">last 10 s: slowest 5% ${s.p95.toFixed(0)} ms · worst ${s.max.toFixed(0)} ms · jitter ${s.jitter.toFixed(1)} ms · lost ${s.lossPct.toFixed(1)}% · ${s.spikes} spikes over 50 ms</div>`
      : `<div class="mute">Measuring…</div>`;
  }
}, 1000);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { bgCount++; events.push(`hidden at ${((performance.now() - t0) / 1000).toFixed(1)}s`); note('app went to the background'); }
  else { events.push(`back at ${((performance.now() - t0) / 1000).toFixed(1)}s`); note(`back · links open: ${[...views.values()].filter((v) => v.link.state === 'open').length}`); }
});

async function copyResults(role: string, code: string): Promise<void> {
  const now = performance.now();
  const out = {
    test: 'aural-net-1', role, code, at: new Date().toISOString(), ua: navigator.userAgent,
    standalone: (navigator as any).standalone === true, lookupServers: room?.sig.up ?? 0, backgrounded: bgCount, events,
    links: [...views.values()].map((v) => ({ name: v.name, route: v.route, linkMs: Math.round(v.link.openedAt - v.link.startedAt), ping: v.stats.summary(now) })),
    log: log.slice(-40),
  };
  const text = JSON.stringify(out, null, 1);
  try { await navigator.clipboard.writeText(text); note('results copied'); } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); note('results copied');
  }
}

PeerLink.onLog = (s) => note(s);
note(`WebRTC: ${typeof RTCPeerConnection === 'function' ? 'yes' : 'NO'}`);
home();
