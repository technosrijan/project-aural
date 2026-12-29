import type { Signal, SignalMsg } from './signal';

/**
 * One direct WebRTC link to another phone, with two channels set up in advance
 * (no extra round trip): 'u' drops late packets and never resends (movement,
 * world state), 'r' is ordered and reliable (chat, lobby, round events).
 */

export const ICE_SERVERS: RTCIceServer[] = [
  // STUN only tells a phone its public address; nothing is relayed through these
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/** what sort of address a candidate is: "host", "srflx v4" (as seen from outside), "relay v6" */
export function kindOf(candidate: string): string {
  const p = candidate.split(' '), type = p[7] ?? '?', ip = p[4] ?? '';
  return ip.endsWith('.local') ? `${type} hidden` : `${type} ${ip.includes(':') ? 'v6' : 'v4'}${p[2]?.toLowerCase() === 'tcp' ? ' tcp' : ''}`;
}

export const enum Chan { U = 0, R = 1 }

export type LinkState = 'connecting' | 'open' | 'closed';

export interface RouteInfo {
  /** 'lan' direct on the local network, 'nat' direct through the router's public address, 'relay' through a TURN server */
  kind: 'lan' | 'nat' | 'relay' | 'unknown';
  local: string;
  remote: string;
  protocol: string;
  /** the same without any address: 'nat srflx v6 to host v6 udp cellular' */
  says: string;
  rttMs: number;
}

/** how long a fast packet may wait to leave, and how much may be waiting before new ones are left out */
const FRESH_MS = 150, WAITING = 1000;
/** between two searches for another way to the same phone */
const REDO_MS = 4000;

const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fd|fe80|127\.)/i;

export class PeerLink {
  readonly pc: RTCPeerConnection;
  readonly u: RTCDataChannel;
  readonly r: RTCDataChannel;
  state: LinkState = 'connecting';
  readonly startedAt = performance.now();
  openedAt = 0;
  /** when anything last came through: the browser itself can take half a minute to call a dead link dead */
  heardAt = performance.now();
  /** the other side's description has come: both phones have heard each other through the lookup servers */
  get answered(): boolean { return this.met; }
  private met = false;
  /** the kinds of address each side offered, for the report: like "srflx v6", never the address itself */
  readonly kinds = { ours: new Set<string>(), theirs: new Set<string>() };
  /** how far the search for a way through got */
  ice = 'new';
  onOpen: () => void = () => {};
  onClose: (why: string) => void = () => {};
  onData: (chan: Chan, data: ArrayBuffer | string) => void = () => {};
  /** setup steps, for the connection test's log */
  static onLog: (s: string) => void = () => {};
  private pending: RTCIceCandidateInit[] = [];
  /** our candidates so far: the whole list goes each time, so a message lost on the way costs nothing */
  private mine: RTCIceCandidateInit[] = [];
  private known = new Set<string>();
  private soon: ReturnType<typeof setTimeout> | null = null;
  private again: ReturnType<typeof setInterval>;
  private haveRemote = false;
  /** their offer or answer is being taken in (it can come twice) */
  private took = false;
  /** searches for another way so far (both phones count the same), when the last began, and whether it is still on */
  redos = 0;
  private redoAt = -Infinity;
  private redoing = false;
  onRedo: (what: 'asked' | 'answered') => void = () => {};
  private timer: ReturnType<typeof setTimeout>;

  constructor(private sig: Signal, readonly remoteId: string, readonly initiator: boolean,
    /** which try this is (made up by the one who calls): what belongs to an older one is not for this link */
    readonly attempt: string,
    iceServers: RTCIceServer[] = ICE_SERVERS, timeoutMs = 20000, private extra: unknown = undefined) {
    this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
    // (thrown away once it has waited FRESH_MS to leave: after a gap in the signal a second or two of old world updates
    // would otherwise go out first, one after the other, and everything new would wait behind them)
    this.u = this.pc.createDataChannel('u', { negotiated: true, id: 0, ordered: false, maxPacketLifeTime: FRESH_MS });
    this.r = this.pc.createDataChannel('r', { negotiated: true, id: 1, ordered: true });
    for (const [ch, k] of [[this.u, Chan.U], [this.r, Chan.R]] as const) {
      ch.binaryType = 'arraybuffer';
      ch.onopen = () => this.checkOpen();
      ch.onclose = () => this.close('channel closed');
      ch.onmessage = (e) => { this.heardAt = performance.now(); if (this.redoing && this.haveRemote) this.settled(); this.onData(k, e.data as ArrayBuffer | string); };
    }
    this.pc.onicecandidate = (e) => {
      if (e.candidate) {
        PeerLink.onLog(`candidate ${e.candidate.type ?? '?'} ${e.candidate.protocol ?? ''} ${e.candidate.address ?? ''}`);
        this.kinds.ours.add(kindOf(e.candidate.candidate));
        this.mine.push(e.candidate.toJSON());
        this.soon ??= setTimeout(() => { this.soon = null; this.sendMine(); }, 80);
      } else PeerLink.onLog('candidates done');
    };
    this.pc.oniceconnectionstatechange = () => { this.ice = this.pc.iceConnectionState; PeerLink.onLog(`ice ${this.ice}`); };
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      PeerLink.onLog(`connection ${s}`);
      // (a link that was up isn't given up here: another way may still be found, and Room ends it if none is)
      if (s === 'closed' || (s === 'failed' && !this.openedAt)) this.close('connection ' + s);
    };
    this.timer = setTimeout(() => { if (this.state === 'connecting') this.close('timed out'); }, timeoutMs);
    // until it's open, everything again every second or two: the lookup servers keep nothing and promise nothing
    this.again = setInterval(() => this.repeat(), 1500);
    if (initiator) void this.offer();
  }

  private sendMine(): void {
    if ((this.state === 'connecting' || this.redoing) && this.mine.length) this.sig.send({ t: 'ice', to: this.remoteId, d: { a: this.attempt, r: this.redos, c: this.mine } });
  }
  /** says our part of the setup once more (the offer until it's answered, or our answer) */
  repeat(): void {
    if (this.state !== 'connecting' && !this.redoing) { clearInterval(this.again); return; }
    const sdp = this.pc.localDescription;
    if (this.redoing) {
      if (performance.now() - this.redoAt > 20000) { this.settled(); return; }
      if (sdp && this.initiator && !this.haveRemote) this.sig.send({ t: 'redo', to: this.remoteId, d: { a: this.attempt, r: this.redos, sdp } });
      else if (sdp && !this.initiator) this.sig.send({ t: 'redone', to: this.remoteId, d: { a: this.attempt, r: this.redos, sdp } });
      this.sendMine();
      return;
    }
    if (sdp && this.initiator && !this.haveRemote) this.sig.send({ t: 'offer', to: this.remoteId, d: { a: this.attempt, sdp, x: this.extra } });
    else if (sdp && !this.initiator) this.sig.send({ t: 'answer', to: this.remoteId, d: { a: this.attempt, sdp } });
    this.sendMine();
  }

  private async offer(): Promise<void> {
    try {
      const o = await this.pc.createOffer();
      await this.pc.setLocalDescription(o);
      this.sig.send({ t: 'offer', to: this.remoteId, d: { a: this.attempt, sdp: this.pc.localDescription, x: this.extra } });
    } catch (e) { this.close('offer failed: ' + String(e)); }
  }

  private settled(): void { this.redoing = false; clearInterval(this.again); }
  private begin(n: number): void {
    this.redos = n; this.redoAt = performance.now(); this.redoing = true;
    this.haveRemote = false; this.pending.length = 0; this.mine = []; this.known.clear();
    clearInterval(this.again);
    this.again = setInterval(() => this.repeat(), 1500);
  }

  /**
   * The link has gone quiet: look for another way to the same phone (it may have a new address), while the old way
   * is kept in case it comes back. Everything on the link stays as it is, so the match just carries on.
   */
  async recover(): Promise<void> {
    if (!this.initiator || this.state !== 'open' || performance.now() - this.redoAt < REDO_MS) return;
    this.begin(this.redos + 1);
    const n = this.redos;
    this.onRedo('asked');
    try {
      const o = await this.pc.createOffer({ iceRestart: true });
      if (n !== this.redos || (this.state as LinkState) !== 'open') return;
      await this.pc.setLocalDescription(o);
      this.sig.send({ t: 'redo', to: this.remoteId, d: { a: this.attempt, r: n, sdp: this.pc.localDescription } });
    } catch (e) { PeerLink.onLog('no other way: ' + String(e)); this.settled(); }
  }

  private async redo(m: SignalMsg): Promise<void> {
    const d = m.d as { r?: number; sdp: RTCSessionDescriptionInit }, n = Number(d.r) || 0;
    if (this.state !== 'open') return;
    try {
      if (m.t === 'redo' && !this.initiator) {
        if (n === this.redos) { this.repeat(); return; }
        if (n < this.redos) return;
        this.begin(n);
        await this.pc.setRemoteDescription(d.sdp);
        if (n !== this.redos) return;
        await this.flushIce();
        await this.pc.setLocalDescription(await this.pc.createAnswer());
        this.sig.send({ t: 'redone', to: this.remoteId, d: { a: this.attempt, r: n, sdp: this.pc.localDescription } });
        this.onRedo('answered');
      } else if (m.t === 'redone' && this.initiator && n === this.redos && !this.haveRemote && this.pc.signalingState === 'have-local-offer') {
        await this.pc.setRemoteDescription(d.sdp);
        await this.flushIce();
        this.onRedo('answered');
      }
    } catch (e) { PeerLink.onLog('no other way: ' + String(e)); }
  }

  /** open, and something came through lately (both phones say something more than once a second, see Room.pulse) */
  heard(withinMs: number): boolean { return this.state === 'open' && performance.now() - this.heardAt < withinMs; }

  /** Feed a signalling message from the remote side. */
  async handle(m: SignalMsg): Promise<void> {
    if (this.state === 'closed' || (m.d as { a?: string } | undefined)?.a !== this.attempt) return;
    if (m.t !== 'ice') PeerLink.onLog(`got ${m.t}`);
    if (m.t === 'redo' || m.t === 'redone') { await this.redo(m); return; }
    try {
      if (m.t === 'offer' && !this.initiator && !this.took) {
        this.took = true;
        const d = m.d as { sdp: RTCSessionDescriptionInit };
        await this.pc.setRemoteDescription(d.sdp);
        await this.flushIce();
        const a = await this.pc.createAnswer();
        await this.pc.setLocalDescription(a);
        this.sig.send({ t: 'answer', to: this.remoteId, d: { a: this.attempt, sdp: this.pc.localDescription } });
      } else if (m.t === 'answer' && this.initiator && !this.took) {
        this.took = true;
        const d = m.d as { sdp: RTCSessionDescriptionInit };
        await this.pc.setRemoteDescription(d.sdp);
        await this.flushIce();
      } else if (m.t === 'ice') {
        if ((Number((m.d as { r?: number }).r) || 0) !== this.redos) return; // of another search: the list comes again
        for (const c of ((m.d as { c?: RTCIceCandidateInit[] }).c ?? []).slice(0, 60)) {
          const s = String(c?.candidate ?? '');
          if (!s || this.known.has(s)) continue;
          this.known.add(s);
          this.kinds.theirs.add(kindOf(s));
          PeerLink.onLog(`remote candidate ${s.split(' ').slice(4, 8).join(' ')}`);
          if (this.haveRemote) void this.pc.addIceCandidate(c).catch(() => {});
          else this.pending.push(c);
        }
      }
    } catch (e) { this.close('setup failed: ' + String(e)); }
  }

  private async flushIce(): Promise<void> {
    this.haveRemote = this.met = true;
    for (const c of this.pending) await this.pc.addIceCandidate(c).catch(() => {});
    this.pending.length = 0;
  }

  private checkOpen(): void {
    if (this.state !== 'connecting' || this.u.readyState !== 'open' || this.r.readyState !== 'open') return;
    this.state = 'open';
    this.openedAt = this.heardAt = performance.now();
    clearTimeout(this.timer); clearInterval(this.again);
    this.onOpen();
  }

  send(chan: Chan, data: ArrayBuffer | ArrayBufferView | string): boolean {
    const ch = chan === Chan.U ? this.u : this.r;
    if (ch.readyState !== 'open') return false;
    // a slow link: leave unreliable packets out instead of queueing them (they'd only arrive late)
    if (chan === Chan.U && ch.bufferedAmount > WAITING) return false;
    try { ch.send(data as never); return true; } catch { return false; }
  }

  /** How the link runs: from the selected candidate pair. */
  async route(): Promise<RouteInfo> {
    const info: RouteInfo = { kind: 'unknown', local: '', remote: '', protocol: '', says: '', rttMs: -1 };
    try {
      const stats = await this.pc.getStats();
      let pair: any = null;
      stats.forEach((s: any) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId);
      });
      if (!pair) stats.forEach((s: any) => { if (s.type === 'candidate-pair' && (s.nominated || s.selected) && s.state === 'succeeded') pair = s; });
      if (!pair) return info;
      const lc: any = stats.get(pair.localCandidateId), rc: any = stats.get(pair.remoteCandidateId);
      const addr = (c: any) => (c ? String(c.address ?? c.ip ?? '') : '');
      info.local = `${lc?.candidateType ?? '?'} ${addr(lc)}`.trim();
      info.remote = `${rc?.candidateType ?? '?'} ${addr(rc)}`.trim();
      info.protocol = String(lc?.protocol ?? '');
      if (typeof pair.currentRoundTripTime === 'number') info.rttMs = pair.currentRoundTripTime * 1000;
      const types = [lc?.candidateType, rc?.candidateType];
      if (types.includes('relay')) info.kind = 'relay';
      else if (types.every((t) => t === 'host') || (PRIVATE.test(addr(rc)) || addr(rc).endsWith('.local'))) info.kind = 'lan';
      else info.kind = 'nat';
      const sort = (c: any) => `${c?.candidateType ?? '?'}${addr(c) ? (addr(c).includes(':') ? ' v6' : addr(c).endsWith('.local') ? ' hidden' : ' v4') : ''}`;
      info.says = `${info.kind}, ${sort(lc)} to ${sort(rc)} ${info.protocol}${lc?.networkType ? ` ${lc.networkType}` : ''}`.trim();
    } catch { /* stats not available */ }
    return info;
  }

  close(why = 'closed'): void {
    if (this.state === 'closed') return;
    const was: LinkState = this.state;
    this.state = 'closed';
    clearTimeout(this.timer); clearInterval(this.again);
    try { this.u.close(); this.r.close(); this.pc.close(); } catch { /* gone */ }
    if (was === 'open' || was === 'connecting') this.onClose(why);
  }
}
