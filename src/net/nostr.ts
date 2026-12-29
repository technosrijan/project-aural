import { schnorr } from '@noble/secp256k1';

/**
 * A tiny Nostr client used only to find other phones: each room is a topic, and
 * short-lived (ephemeral, kind 20000-29999) signed events carry the connection
 * offers between phones. Relays don't store these, and once two phones are linked
 * no game data goes through a relay.
 *
 * Several public relays are used at once; a message is published to all of them
 * and duplicates are dropped by event id, so one slow or dead relay doesn't matter.
 */

/** Public relays that pass ephemeral events: each of these was tried on 28 Dec 2026, a minute and a half of a host calling out. */
export const RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.nostr.net',
  'wss://relay.snort.social',
  'wss://nostr.mom',
  'wss://relay.nostrhub.fr',
  'wss://offchain.pub',
  'wss://nostr.bitcoiner.social',
];

const enc = new TextEncoder();

export function toHex(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}

export async function sha256(data: Uint8Array | string): Promise<Uint8Array> {
  const bytes = typeof data === 'string' ? enc.encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
}

/** A stable kind in the ephemeral range for a topic (FNV-1a), so relays can filter by it. */
export function topicKind(topic: string): number {
  let h = 2166136261;
  for (let i = 0; i < topic.length; i++) h = Math.imul(h ^ topic.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) + 20000;
}

export interface NostrEvent {
  id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string;
}

export interface Signer { secretKey: Uint8Array; pubkey: string }

export function makeSigner(): Signer {
  const { secretKey, publicKey } = schnorr.keygen();
  return { secretKey, pubkey: toHex(publicKey) };
}

/** NIP-01 event: id is sha256 of the serialised array, sig is BIP-340 Schnorr over the id. */
export async function makeEvent(signer: Signer, topic: string, content: string, now = Math.floor(Date.now() / 1000)): Promise<NostrEvent> {
  const kind = topicKind(topic);
  const tags = [['x', topic]];
  const idBytes = await sha256(JSON.stringify([0, signer.pubkey, now, kind, tags, content]));
  const sig = await schnorr.signAsync(idBytes, signer.secretKey);
  return { id: toHex(idBytes), pubkey: signer.pubkey, created_at: now, kind, tags, content, sig: toHex(sig) };
}

/**
 * How far this phone's clock is off, in seconds: relays throw away events that look a minute old, so on a phone with
 * a wrong clock nobody would ever hear it. Read off the date our own server stamps on its answers.
 */
let skew: Promise<number> | null = null;
export function clockSkew(): Promise<number> {
  return skew ??= (async () => {
    try {
      const t0 = Date.now(), r = await fetch(new URL('./?clock', location.href), { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(4000) }), t1 = Date.now();
      // (GitHub stamps the moment it answers, also on a copy it kept)
      const d = Date.parse(r.headers.get('date') ?? '');
      const s = (d + 500 - (t0 + t1) / 2) / 1000;
      return Number.isFinite(s) && Math.abs(s) > 5 && t1 - t0 < 4000 ? Math.round(s) : 0;
    } catch { return 0; }
  })();
}

type Listener = (content: string, ev: NostrEvent) => void;

interface RelaySock {
  url: string;
  ws: WebSocket | null;
  open: boolean;
  /** messages sent since it last said anything: a socket that outlived its network takes them and says nothing */
  unheard: number;
  /** when it last said anything, or was opened */
  heardAt: number;
  /** messages waiting for the socket to open */
  queue: string[];
  retryMs: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * One topic on many relays. `onMessage` gets the content of every event on the
 * topic not sent by us. `relaysUp` counts open relay sockets.
 */
export class NostrTopic {
  readonly signer = makeSigner();
  private socks: RelaySock[] = [];
  private seen = new Set<string>();
  private subId = Math.random().toString(36).slice(2, 12);
  private closed = false;
  onMessage: Listener = () => {};
  onRelays: (up: number) => void = () => {};

  constructor(readonly topic: string, relays: string[] = RELAYS) {
    for (const url of relays) {
      const s: RelaySock = { url, ws: null, open: false, unheard: 0, heardAt: Date.now(), queue: [], retryMs: 1500, timer: null };
      this.socks.push(s);
      this.connect(s);
    }
    void clockSkew().then((s) => { this.skew = s; });
    if (typeof addEventListener === 'function') { addEventListener('online', this.afresh); document.addEventListener('visibilitychange', this.shown); }
  }

  private skew = 0;
  private hiddenAt = 0;
  /** another network, or back from the background: the sockets we had may be dead without knowing it */
  private afresh = (): void => { for (const s of this.socks) { s.retryMs = 1500; this.again(s); } };
  private shown = (): void => {
    if (document.hidden) this.hiddenAt = Date.now();
    else if (this.hiddenAt && Date.now() - this.hiddenAt > 5000) this.afresh();
  };
  /** while a room is up its host calls every two seconds, so a socket silent for longer than this has likely lost its network */
  wake(): void { for (const s of this.socks) if (Date.now() - s.heardAt > 5000) this.again(s); }
  private again(s: RelaySock): void {
    const old = s.ws;
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    if (old) { old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(); } catch { /* gone */ } }
    s.ws = null; s.open = false; s.unheard = 0; s.heardAt = Date.now();
    this.connect(s);
    this.onRelays(this.relaysUp);
  }

  get relaysUp(): number { let n = 0; for (const s of this.socks) if (s.open) n++; return n; }

  private connect(s: RelaySock): void {
    if (this.closed) return;
    let ws: WebSocket;
    try { ws = new WebSocket(s.url); } catch { this.retry(s); return; }
    s.ws = ws;
    ws.onopen = () => {
      s.open = true; s.retryMs = 1500; s.unheard = 0; s.heardAt = Date.now();
      // new ones only (nothing is stored, so nothing is asked for from before). Not "since a minute ago": a phone
      // whose clock is ahead would never hear one whose clock is right
      ws.send(JSON.stringify(['REQ', this.subId, { kinds: [topicKind(this.topic)], '#x': [this.topic], limit: 0 }]));
      for (const m of s.queue) ws.send(m);
      s.queue.length = 0;
      this.onRelays(this.relaysUp);
    };
    ws.onmessage = (e) => {
      s.unheard = 0; s.heardAt = Date.now();
      let msg: unknown;
      try { msg = JSON.parse(String(e.data)); } catch { return; }
      if (!Array.isArray(msg) || msg[0] !== 'EVENT') return;
      const ev = msg[2] as NostrEvent;
      if (!ev || typeof ev.id !== 'string' || ev.pubkey === this.signer.pubkey) return;
      if (this.seen.has(ev.id)) return;
      this.seen.add(ev.id);
      if (this.seen.size > 2000) this.seen.clear();
      this.onMessage(ev.content, ev);
    };
    ws.onclose = () => {
      const was = s.open;
      s.open = false; s.ws = null;
      if (was) this.onRelays(this.relaysUp);
      this.retry(s);
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  private retry(s: RelaySock): void {
    if (this.closed || s.timer) return;
    s.timer = setTimeout(() => { s.timer = null; this.connect(s); }, s.retryMs);
    s.retryMs = Math.min(s.retryMs * 2, 30000);
  }

  async publish(content: string): Promise<void> {
    if (this.closed) return;
    const ev = await makeEvent(this.signer, this.topic, content, Math.floor(Date.now() / 1000) + this.skew);
    this.seen.add(ev.id);
    const msg = JSON.stringify(['EVENT', ev]);
    for (const s of this.socks) {
      // (it answers every event, if only to say no)
      if (s.open && ++s.unheard > 8) { s.queue.push(msg); this.again(s); }
      else if (s.open && s.ws) s.ws.send(msg);
      else if (s.queue.length < 20) s.queue.push(msg);
    }
  }

  close(): void {
    this.closed = true;
    if (typeof removeEventListener === 'function') { removeEventListener('online', this.afresh); document.removeEventListener('visibilitychange', this.shown); }
    for (const s of this.socks) {
      if (s.timer) clearTimeout(s.timer);
      if (s.ws) { try { if (s.open) s.ws.send(JSON.stringify(['CLOSE', this.subId])); s.ws.close(); } catch { /* gone */ } }
    }
    this.socks.length = 0;
  }
}
