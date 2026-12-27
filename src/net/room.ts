import { Chan, PeerLink } from './peer';
import { Msg } from './protocol';
import { openSignal, type Signal, type SignalMsg } from './signal';

/**
 * A room: one host phone and the phones that join it by code. The host announces
 * itself on the room's signalling channel; a joining phone sees that and opens a
 * direct link to the host (a star: guests only ever talk to the host).
 */

export const NET_VERSION = 3;
/** a guest whose link has been silent this long, while the host still calls out, makes a new one */
const DEAD_MS = 4000;
const HERE = new Uint8Array([Msg.Here, 0, 0, 0, 0, 0, 0, 0]).buffer;

export class Room {
  readonly links = new Map<string, PeerLink>();
  readonly names = new Map<string, string>();
  /** guests only: the host's signalling id once seen */
  hostId = '';
  closed = false;
  onLink: (l: PeerLink, name: string) => void = () => {};
  onLinkClosed: (id: string, why: string) => void = () => {};
  onData: (from: string, chan: Chan, data: ArrayBuffer | string) => void = () => {};
  onSignalUp: (n: number) => void = () => {};
  /** a host on another version of the game answered */
  onVersionMismatch: (theirs: number) => void = () => {};
  /** every beacon, after it (host): time to look who is back and who isn't */
  onBeat: () => void = () => {};
  private timer: ReturnType<typeof setInterval> | null = null;
  private beatAt = performance.now();
  /** guest: calls from the host in a row that found the link silent */
  private silent = 0;

  private constructor(readonly sig: Signal, readonly code: string, readonly role: 'host' | 'guest', readonly name: string) {
    sig.onMessage = (m) => this.onSignal(m);
    sig.onUp = (n) => this.onSignalUp(n);
    // host: say we're here every 2 s (cheap; relays drop old ephemeral events). guest: ask until linked
    this.timer = setInterval(() => this.beacon(), role === 'host' ? 2000 : 1500);
    this.beacon();
  }

  static async open(code: string, role: 'host' | 'guest', name: string): Promise<Room> {
    return new Room(await openSignal(code), code, role, name);
  }

  get id(): string { return this.sig.id; }

  /** this phone itself was away (the app in the background): silence until now says nothing about the links */
  private asleep(): boolean {
    const now = performance.now(), slept = now - this.beatAt > 4000;
    if (slept) for (const l of this.links.values()) l.heardAt = now;
    this.beatAt = now;
    return slept;
  }

  private beacon(): void {
    if (this.closed) return;
    this.asleep();
    this.broadcast(Chan.U, HERE);
    if (this.role === 'host') this.sig.send({ t: 'host', d: { v: NET_VERSION, n: this.name } });
    else if (!this.hostLink()) this.sig.send({ t: 'hello', d: { v: NET_VERSION, n: this.name } });
    this.onBeat();
  }

  hostLink(): PeerLink | null { return this.hostId ? this.links.get(this.hostId) ?? null : null; }

  private onSignal(m: SignalMsg): void {
    if (this.closed) return;
    const d = (m.d ?? {}) as { v?: number; n?: string; x?: { n?: string } };
    if (this.role === 'host') {
      if (m.t === 'hello') {
        if (d.v !== NET_VERSION) { this.sig.send({ t: 'host', to: m.f, d: { v: NET_VERSION, n: this.name } }); return; }
        this.sig.send({ t: 'host', to: m.f, d: { v: NET_VERSION, n: this.name } });
      } else if (m.t === 'offer') {
        let l = this.links.get(m.f);
        const sdp = String((m.d as { sdp?: { sdp?: string } } | undefined)?.sdp?.sdp ?? '');
        if (l && l.offerSdp === sdp) return; // had this one (duplicate offer through another relay)
        // a new offer from a phone we think we're linked to: its old link died, and it knew before we did
        if (l) l.close('replaced');
        this.names.set(m.f, String(d.x?.n ?? 'Player').slice(0, 16));
        l = this.makeLink(m.f, false);
        l.offerSdp = sdp;
        void l.handle(m);
      } else if (m.t === 'ice') {
        void this.links.get(m.f)?.handle(m);
      }
    } else {
      if (m.t === 'host') {
        if (d.v !== NET_VERSION) { this.onVersionMismatch(Number(d.v) || 0); return; }
        const cur = this.hostLink();
        if (cur?.state === 'connecting' || cur?.heard(DEAD_MS) || (cur && this.asleep())) { this.silent = 0; return; }
        // (twice in a row: after a pause the host's call can get here just ahead of its first packet)
        if (cur && ++this.silent < 2) return;
        this.silent = 0;
        // the host is there and the link is silent (this phone changed networks, say): start over with a new one
        cur?.close('no answer');
        this.hostId = m.f;
        this.names.set(m.f, String(d.n ?? 'Host').slice(0, 16));
        this.makeLink(m.f, true);
      } else if (m.t === 'answer' || m.t === 'ice') {
        if (m.f === this.hostId) void this.links.get(m.f)?.handle(m);
      }
    }
  }

  private makeLink(id: string, initiator: boolean): PeerLink {
    const l = new PeerLink(this.sig, id, initiator, undefined, 20000, initiator ? { n: this.name } : undefined);
    this.links.set(id, l);
    l.onOpen = () => this.onLink(l, this.names.get(id) ?? 'Player');
    l.onData = (chan, data) => this.onData(id, chan, data);
    l.onClose = (why) => {
      if (this.links.get(id) === l) this.links.delete(id);
      this.onLinkClosed(id, why);
      // guest: look for the host again (it announces every 2 s)
      if (this.role === 'guest' && id === this.hostId) this.hostId = '';
    };
    return l;
  }

  send(to: string, chan: Chan, data: ArrayBuffer | ArrayBufferView | string): boolean {
    const l = this.links.get(to);
    return l ? l.send(chan, data) : false;
  }

  broadcast(chan: Chan, data: ArrayBuffer | ArrayBufferView | string): void {
    for (const l of this.links.values()) l.send(chan, data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const l of this.links.values()) l.close('left');
    this.links.clear();
    this.sig.close();
  }
}
