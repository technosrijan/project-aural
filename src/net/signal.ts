import { NostrTopic, sha256, toHex } from './nostr';

/**
 * Signalling: the few messages two phones swap to set up a direct link (offers,
 * answers, network candidates). Each room code is its own channel. Messages are
 * encrypted with a key made from the room code, so a relay only sees noise.
 */

export interface SignalMsg {
  /** type: 'host' announce, 'hello', 'offer', 'answer', 'ice', 'bye' */
  t: string;
  /** sender id */
  f: string;
  /** receiver id; absent = everyone in the room */
  to?: string;
  d?: unknown;
}

export interface Signal {
  readonly id: string;
  send(m: Omit<SignalMsg, 'f'>): void;
  onMessage: (m: SignalMsg) => void;
  /** relays (or local channels) open; 0 means we can't reach anyone yet */
  readonly up: number;
  onUp: (n: number) => void;
  /** a phone has gone quiet, so this one's network may have changed: open again whatever has gone quiet here too */
  wake(): void;
  close(): void;
}

/** Room codes: four letters, no look-alikes (no I, L, O). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';

export function makeCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(4));
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[r[i] % CODE_ALPHABET.length];
  return s;
}

export function cleanCode(s: string): string {
  let out = '';
  for (const c of s.toUpperCase()) if (CODE_ALPHABET.includes(c)) out += c;
  return out.slice(0, 4);
}

export function makeId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(6)));
}

function b64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

export class RoomCrypto {
  private constructor(private key: CryptoKey) {}
  static async make(code: string): Promise<RoomCrypto> {
    const raw = await sha256('aural-room-key-v1:' + code);
    const key = await crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return new RoomCrypto(key);
  }
  async seal(text: string): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(text)));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async open(s: string): Promise<string | null> {
    try {
      const b = unb64(s);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, this.key, b.slice(12) as BufferSource);
      return new TextDecoder().decode(pt);
    } catch { return null; }
  }
}

function parse(text: string | null, selfId: string): SignalMsg | null {
  if (!text) return null;
  try {
    const m = JSON.parse(text) as SignalMsg;
    if (!m || typeof m.t !== 'string' || typeof m.f !== 'string' || m.f === selfId) return null;
    if (m.to && m.to !== selfId) return null;
    return m;
  } catch { return null; }
}

/** Over the internet, through several public Nostr relays. */
export class NostrSignal implements Signal {
  readonly id = makeId();
  onMessage: (m: SignalMsg) => void = () => {};
  onUp: (n: number) => void = () => {};
  private constructor(private topic: NostrTopic, private box: RoomCrypto) {
    topic.onRelays = (n) => this.onUp(n);
    topic.onMessage = (content) => {
      void box.open(content).then((t) => { const m = parse(t, this.id); if (m) this.onMessage(m); });
    };
  }
  static async open(code: string, relays?: string[]): Promise<NostrSignal> {
    const topic = toHex(await sha256('aural-room-v1:' + code));
    return new NostrSignal(new NostrTopic(topic, relays), await RoomCrypto.make(code));
  }
  get up(): number { return this.topic.relaysUp; }
  send(m: Omit<SignalMsg, 'f'>): void {
    const text = JSON.stringify({ ...m, f: this.id });
    void this.box.seal(text).then((c) => this.topic.publish(c));
  }
  wake(): void { this.topic.wake(); }
  close(): void { this.topic.close(); }
}

/** Same device only (tabs of one browser): for tests and development. Pick it with ?sig=local. */
export class LocalSignal implements Signal {
  readonly id = makeId();
  readonly up = 1;
  onMessage: (m: SignalMsg) => void = () => {};
  onUp: (n: number) => void = () => {};
  private ch: BroadcastChannel;
  constructor(code: string) {
    this.ch = new BroadcastChannel('aural-sig-' + code);
    this.ch.onmessage = (e) => { const m = parse(String(e.data), this.id); if (m) this.onMessage(m); };
    setTimeout(() => this.onUp(1), 0);
  }
  send(m: Omit<SignalMsg, 'f'>): void { this.ch.postMessage(JSON.stringify({ ...m, f: this.id })); }
  wake(): void {}
  close(): void { this.ch.close(); }
}

// read once at load: pages tidy their address later
const SIG_LOCAL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sig') === 'local';

export async function openSignal(code: string): Promise<Signal> {
  if (SIG_LOCAL) return new LocalSignal(code);
  return NostrSignal.open(code);
}
