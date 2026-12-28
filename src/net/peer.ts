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
  rttMs: number;
}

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
  get answered(): boolean { return this.haveRemote; }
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
  private timer: ReturnType<typeof setTimeout>;

  constructor(private sig: Signal, readonly remoteId: string, readonly initiator: boolean,
    /** which try this is (made up by the one who calls): what belongs to an older one is not for this link */
    readonly attempt: string,
    iceServers: RTCIceServer[] = ICE_SERVERS, timeoutMs = 20000, private extra: unknown = undefined) {
    this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
    this.u = this.pc.createDataChannel('u', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
    this.r = this.pc.createDataChannel('r', { negotiated: true, id: 1, ordered: true });
    for (const [ch, k] of [[this.u, Chan.U], [this.r, Chan.R]] as const) {
      ch.binaryType = 'arraybuffer';
      ch.onopen = () => this.checkOpen();
      ch.onclose = () => this.close('channel closed');
      ch.onmessage = (e) => { this.heardAt = performance.now(); this.onData(k, e.data as ArrayBuffer | string); };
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
      if (s === 'failed' || s === 'closed') this.close('connection ' + s);
    };
    this.timer = setTimeout(() => { if (this.state === 'connecting') this.close('timed out'); }, timeoutMs);
    // until it's open, everything again every second or two: the lookup servers keep nothing and promise nothing
    this.again = setInterval(() => this.repeat(), 1500);
    if (initiator) void this.offer();
  }

  private sendMine(): void {
    if (this.state === 'connecting' && this.mine.length) this.sig.send({ t: 'ice', to: this.remoteId, d: { a: this.attempt, c: this.mine } });
  }
  /** says our part of the setup once more (the offer until it's answered, or our answer) */
  repeat(): void {
    if (this.state !== 'connecting') { clearInterval(this.again); return; }
    const sdp = this.pc.localDescription;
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

  /** open, and something came through lately (both phones say something every two seconds, see Room.beacon) */
  heard(withinMs: number): boolean { return this.state === 'open' && performance.now() - this.heardAt < withinMs; }

  /** Feed a signalling message from the remote side. */
  async handle(m: SignalMsg): Promise<void> {
    if (this.state === 'closed' || (m.d as { a?: string } | undefined)?.a !== this.attempt) return;
    if (m.t !== 'ice') PeerLink.onLog(`got ${m.t}`);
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
    this.haveRemote = true;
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
    // a slow link: drop unreliable packets instead of queueing them (they'd only arrive late)
    if (chan === Chan.U && ch.bufferedAmount > 64 * 1024) return false;
    try { ch.send(data as never); return true; } catch { return false; }
  }

  /** How the link runs: from the selected candidate pair. */
  async route(): Promise<RouteInfo> {
    const info: RouteInfo = { kind: 'unknown', local: '', remote: '', protocol: '', rttMs: -1 };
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
