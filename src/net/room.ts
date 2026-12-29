import { Chan, PeerLink } from './peer';
import { Msg } from './protocol';
import { hasRelay, iceServers, readyRelay } from './relay';
import { openSignal, type Signal, type SignalMsg } from './signal';

/**
 * A room: one host phone and the phones that join it by code. The host announces
 * itself on the room's signalling channel; a joining phone sees that and opens a
 * direct link to the host (a star: guests only ever talk to the host).
 */

export const NET_VERSION = 6;
/** how long a guest listens for the host before saying that nobody answers to this code, and either phone for the lookup servers */
const NOBODY_MS = 12000, NO_SERVERS_MS = 10000;
/** someone at the door is forgotten when nothing more comes from them */
const DOOR_MS = 25000;

/**
 * Where a guest stands on the way in. servers: reaching the lookup servers; noservers: can't; searching: calling
 * the host; nobody: no host answers to this code; linking: found, making the link; noanswer: the host called out but
 * never answered us; blocked: both phones heard each other and no direct way opened between them; version: the
 * host has another version; linked.
 */
export type JoinStep = 'servers' | 'noservers' | 'searching' | 'nobody' | 'linking' | 'noanswer' | 'blocked' | 'version' | 'linked';
/** host: someone who has the code and isn't linked yet */
export interface AtDoor { id: string; name: string; state: 'linking' | 'blocked' | 'version'; tries: number; at: number }
/** both phones say something this often; silent for QUIET_MS, a guest looks for another way to the host on the same link */
const PULSE_MS = 700, QUIET_MS = 1800;
/** still silent after this long, while the host calls out: the guest starts over with a new link. The host drops a link after GONE_MS */
const DEAD_MS = 10000, GONE_MS = 20000;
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
  private readonly openedAt = performance.now();
  private hostAt = 0;
  private otherVersion = false;
  /** tries to link that failed since the last time one worked, and how the last one did */
  private fails = 0;
  private failed: 'noanswer' | 'blocked' = 'blocked';
  private door = new Map<string, AtDoor>();
  /** host: the newest try heard of from each phone (they count up) */
  private tries = new Map<string, number>();
  private lastTry = 0;
  /** what the last few tries came to, for the report */
  private past: object[] = [];
  /** every beacon, after it (host): time to look who is back and who isn't */
  onBeat: () => void = () => {};
  private timer: ReturnType<typeof setInterval> | null = null;
  private beatAt = performance.now();
  private pulser: ReturnType<typeof setInterval> | null = null;
  private pulseAt = performance.now();
  /** what happened to a link, for the connection report */
  onNews: (id: string, what: 'asked' | 'answered' | 'linked' | 'closed') => void = () => {};
  /** guest: calls from the host in a row that found the link silent */
  private silent = 0;

  private constructor(readonly sig: Signal, readonly code: string, readonly role: 'host' | 'guest', readonly name: string) {
    sig.onMessage = (m) => this.onSignal(m);
    sig.onUp = (n) => this.onSignalUp(n);
    // host: say we're here every 2 s (cheap; relays drop old ephemeral events). guest: ask until linked
    this.timer = setInterval(() => this.beacon(), role === 'host' ? 2000 : 1500);
    this.pulser = setInterval(() => this.pulse(), PULSE_MS);
    this.beacon();
  }

  static async open(code: string, role: 'host' | 'guest', name: string): Promise<Room> {
    const [sig] = await Promise.all([openSignal(code), readyRelay()]);
    return new Room(sig, code, role, name);
  }

  get id(): string { return this.sig.id; }

  /** this phone itself was away (the app in the background): silence until now says nothing about the links */
  private asleep(): boolean {
    const now = performance.now(), slept = now - this.beatAt > 4000;
    if (slept) for (const l of this.links.values()) l.heardAt = now;
    this.beatAt = now;
    return slept;
  }

  /** Says "still here", and does something about a link that has gone quiet. */
  private pulse(): void {
    if (this.closed) return;
    this.asleep();
    this.broadcast(Chan.U, HERE);
    // (this phone itself stood still for a moment: what came meanwhile is only being read now)
    const now = performance.now(), late = now - this.pulseAt > PULSE_MS * 2;
    this.pulseAt = now;
    if (late) return;
    for (const l of [...this.links.values()]) {
      if (l.state !== 'open' || l.heard(QUIET_MS)) continue;
      this.sig.wake();
      if (this.role === 'guest') void l.recover();
      else if (!l.heard(GONE_MS)) l.close('gone');
    }
  }

  private beacon(): void {
    if (this.closed) return;
    if (this.role === 'host') this.sig.send({ t: 'host', d: { v: NET_VERSION, n: this.name } });
    else if (!this.hostLink()) this.sig.send({ t: 'hello', d: { v: NET_VERSION, n: this.name, k: this.fails } });
    void readyRelay();
    this.onBeat();
  }

  /** guest: how far the way in has got */
  get step(): JoinStep {
    const l = this.hostLink(), now = performance.now(), waited = now - this.openedAt;
    if (l?.state === 'open') return 'linked';
    if (this.otherVersion) return 'version';
    if (!this.sig.up) return waited > NO_SERVERS_MS ? 'noservers' : 'servers';
    if (this.fails) return this.failed;
    if (l) return 'linking';
    if (this.hostAt && now - this.hostAt < NOBODY_MS) return 'linking';
    return waited > NOBODY_MS ? 'nobody' : 'searching';
  }

  /** host: who is trying to come in and hasn't managed yet */
  get atDoor(): AtDoor[] {
    const now = performance.now();
    for (const [id, d] of this.door) if (now - d.at > DOOR_MS) this.door.delete(id);
    return [...this.door.values()];
  }

  /** (they say how many tries failed: they know first, and call again before our side of the link gives up) */
  private knock(id: string, name: unknown, state: AtDoor['state'], failed = 0): void {
    if (this.links.get(id)?.state === 'open') return;
    const was = this.door.get(id), tries = Math.max(was?.tries ?? 0, Number(failed) || 0);
    this.door.set(id, { id, name: String(name ?? was?.name ?? 'Player').slice(0, 16), state: state === 'linking' && tries ? 'blocked' : state, tries, at: performance.now() });
  }

  /** For a link that won't come up: how far it got, on which kinds of address. No addresses, names or code. */
  report(): object {
    const links = [...this.links.values()].map(told);
    return { link: 1, net: NET_VERSION, role: this.role, step: this.role === 'guest' ? this.step : undefined, servers: this.sig.up, relay: hasRelay(), seconds: Math.round((performance.now() - this.openedAt) / 1000),
      hostHeard: this.role === 'guest' ? this.hostAt > 0 : undefined, failed: this.fails, links, past: this.past, atDoor: this.role === 'host' ? this.atDoor.map((d) => ({ state: d.state, tries: d.tries })) : undefined };
  }

  hostLink(): PeerLink | null { return this.hostId ? this.links.get(this.hostId) ?? null : null; }

  private onSignal(m: SignalMsg): void {
    if (this.closed) return;
    const d = (m.d ?? {}) as { v?: number; n?: string; a?: string; k?: number; x?: { n?: string; k?: number } };
    if (this.role === 'host') {
      if (m.t === 'hello') {
        this.knock(m.f, d.n, d.v === NET_VERSION ? 'linking' : 'version', d.k);
        this.sig.send({ t: 'host', to: m.f, d: { v: NET_VERSION, n: this.name } });
      } else if (m.t === 'offer') {
        const n = Number(d.a) || 0, had = this.tries.get(m.f) ?? 0;
        // the same call again: they haven't had our answer (an older one has nothing to say any more)
        if (n <= had) { if (n === had) this.links.get(m.f)?.repeat(); return; }
        this.tries.set(m.f, n);
        // a new offer from a phone we think we're linked to: its old link died, and it knew before we did
        this.links.get(m.f)?.close('replaced');
        this.names.set(m.f, String(d.x?.n ?? 'Player').slice(0, 16));
        this.knock(m.f, d.x?.n, 'linking', d.x?.k);
        void this.makeLink(m.f, false, String(n)).handle(m);
      } else if (m.t === 'redo' && !this.links.has(m.f)) {
        this.sig.send({ t: 'nolink', to: m.f, d: { a: d.a } }); // we gave that link up
      } else if (m.t === 'ice' || m.t === 'redo') {
        // (ahead of its offer: the list comes again)
        void this.links.get(m.f)?.handle(m);
      }
    } else {
      if (m.t === 'host') {
        if (d.v !== NET_VERSION) { this.otherVersion = true; this.onVersionMismatch(Number(d.v) || 0); return; }
        this.otherVersion = false; this.hostAt = performance.now();
        const cur = this.hostLink();
        if (cur?.state === 'connecting' || cur?.heard(DEAD_MS) || (cur && this.asleep())) { this.silent = 0; return; }
        // (twice in a row: after a pause the host's call can get here just ahead of its first packet)
        if (cur && ++this.silent < 2) return;
        this.silent = 0;
        // the host is there and the link is silent (this phone changed networks, say): start over with a new one
        cur?.close('no answer');
        this.hostId = m.f;
        this.names.set(m.f, String(d.n ?? 'Host').slice(0, 16));
        // (counting up, by the clock, so a reopened page is ahead of itself too)
        this.lastTry = Math.max(this.lastTry + 1, Date.now());
        this.makeLink(m.f, true, String(this.lastTry));
      } else if (m.t === 'nolink') {
        const l = this.hostLink();
        if (l && m.f === this.hostId && l.attempt === d.a && !l.heard(QUIET_MS)) l.close('no answer');
      } else if (m.t === 'answer' || m.t === 'ice' || m.t === 'redone') {
        if (m.f === this.hostId) void this.links.get(m.f)?.handle(m);
      }
    }
  }

  private makeLink(id: string, initiator: boolean, attempt: string): PeerLink {
    const l = new PeerLink(this.sig, id, initiator, attempt, iceServers(), 20000, initiator ? { n: this.name, k: this.fails } : undefined);
    this.links.set(id, l);
    l.onOpen = () => { this.fails = 0; this.door.delete(id); this.onNews(id, 'linked'); this.onLink(l, this.names.get(id) ?? 'Player'); };
    l.onData = (chan, data) => this.onData(id, chan, data);
    l.onRedo = (what) => this.onNews(id, what);
    l.onClose = (why) => {
      if (l.openedAt) this.onNews(id, 'closed');
      if (this.links.get(id) === l) this.links.delete(id);
      if (!this.closed) this.past = [...this.past, { ...told(l), why }].slice(-3);
      if (!l.openedAt && why !== 'replaced' && why !== 'left') {
        this.fails++; this.failed = l.answered ? 'blocked' : 'noanswer';
        const d = this.door.get(id);
        if (d) { d.tries++; d.state = 'blocked'; }
      }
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
    if (this.pulser) clearInterval(this.pulser);
    for (const l of this.links.values()) l.close('left');
    this.links.clear();
    this.sig.close();
  }
}

/** how a link did, without saying anything about whose it is */
const told = (l: PeerLink) => ({ state: l.state, answered: l.answered, ice: l.ice, ours: [...l.kinds.ours].sort(), theirs: [...l.kinds.theirs].sort(), opened: l.openedAt > 0 });
