import { expect } from 'vitest';
import { Sim, TICK_RATE, makeCommand } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { RULES_DEFAULTS } from '../../src/sim/match';
import { MAPS } from '../../src/sim/allMaps';
import type { NetController } from '../../src/net/controller';

/**
 * Friends' rooms through the real room, links and controllers. Only the browser and the networks are pretended:
 * WebRTC links that go silent when a phone is gone (and are called dead when the test says so, as on a phone, where
 * that takes the browser up to half a minute), links that can't open, and lookup servers that lose messages.
 */
const G = globalThis as any;
G.location = { search: '?sig=local', href: 'http://aural.test/?sig=local' };
/** which phone's storage is being read, and what the pretend networks do */
export const world = { phone: '', blocked: false, lose: 0, /** a search for another way finds none */ stuck: false };
G.localStorage = { getItem: (k: string) => (k === 'phone.aural' ? world.phone : null), setItem: () => {} };
// the lookup servers: a share of the messages never arrives
const say = BroadcastChannel.prototype.postMessage;
BroadcastChannel.prototype.postMessage = function (m: unknown) { if (Math.random() >= world.lose) say.call(this, m); };

const all = new Map<number, Pc>();
let ids = 0;
class Channel {
  readyState = 'connecting'; bufferedAmount = 0; peer: Channel | null = null;
  onopen: (() => void) | null = null; onclose: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null;
  private held: unknown[] = [];
  constructor(readonly pc: Pc) {}
  send(d: ArrayBuffer | string): void {
    const o = this.peer;
    if (this.readyState !== 'open' || !o) return;
    const data = typeof d === 'string' ? d : d.slice(0);
    if (this.pc.cut || o.pc.cut || this.held.length) {
      // the reliable channel keeps at it until there is a way through
      if (this.pc.ch.indexOf(this) === 1 && this.held.push(data) === 1) {
        const t = setInterval(() => {
          if (this.readyState === 'open' && (this.pc.cut || o.pc.cut)) return;
          clearInterval(t);
          for (const h of this.held.splice(0)) this.send(h as string);
        }, 50);
      }
      return;
    }
    setTimeout(() => { if (o.readyState === 'open') o.onmessage?.({ data }); }, 2);
  }
  close(): void { this.readyState = 'closed'; }
}
class Pc {
  id = ++ids; ch: Channel[] = []; other: Pc | null = null; cut = false; connectionState = 'new'; signalingState = 'stable'; localDescription: unknown = null;
  onconnectionstatechange: (() => void) | null = null; onicecandidate: ((e: { candidate: unknown }) => void) | null = null;
  readonly heard = new Set<string>();
  constructor() { all.set(this.id, this); }
  createDataChannel(): Channel { const c = new Channel(this); this.ch.push(c); return c; }
  async createOffer() { return { type: 'offer', sdp: 'o' + this.id }; }
  async createAnswer() { return { type: 'answer', sdp: 'a' + this.id }; }
  async setLocalDescription(d: unknown) {
    this.localDescription = d; this.signalingState = (d as { type: string }).type === 'offer' ? 'have-local-offer' : 'stable';
    const c = `candidate:1 1 udp 1 2401:db8::${this.id} 5000 typ srflx`;
    setTimeout(() => this.onicecandidate?.({ candidate: { candidate: c, toJSON: () => ({ candidate: c }) } }), 1);
  }
  async setRemoteDescription(d: { sdp: string }) {
    const o = this.other = all.get(Number(d.sdp.slice(1)))!;
    if (d.sdp[0] !== 'a') return;
    this.signalingState = 'stable';
    // a second search on a link that was up: the same channels, by another way
    if (this.ch[0].peer) { if (!world.stuck) this.cut = o.cut = false; return; }
    this.ch.forEach((c, i) => { c.peer = o.ch[i]; o.ch[i].peer = c; });
    if (world.blocked) setTimeout(() => this.fail(), 300); // (the one who called gives up first)
    else this.through();
  }
  /** a way through opens once each side knows an address of the other */
  through(): void {
    const o = this.other;
    if (world.blocked || !o?.ch[0].peer || !this.heard.size || !o.heard.size || this.ch[0].readyState !== 'connecting') return;
    setTimeout(() => { for (const p of [this, o] as Pc[]) for (const c of p.ch) { c.readyState = 'open'; c.onopen?.(); } }, 5);
  }
  async addIceCandidate(c: { candidate: string }) { this.heard.add(c.candidate); this.through(); }
  fail(): void { this.connectionState = 'failed'; this.onconnectionstatechange?.(); }
  close(): void { const o = this.other; if (o && !this.cut) setTimeout(() => { for (const c of o.ch) if (c.readyState === 'open') { c.readyState = 'closed'; c.onclose?.(); } }, 5); }
}
G.RTCPeerConnection = Pc;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface Player { net: NetController; sim: Sim; log: string[] }
const map = MAPS[0], hc = makeCommand();

export async function player(name: string, code?: string): Promise<Player> {
  const { NetController } = await import('../../src/net/controller');
  const sim = new Sim(defaultTuning(), undefined, 3, map), log: string[] = [];
  const hooks = {
    mapId: map.id, switchMap: () => {}, onStatus: () => {}, onLobby: () => {}, onWay: () => {},
    hostStart: (c: any) => sim.startMatch(0, 'easy', { ...RULES_DEFAULTS, killTarget: 99, timeS: 600 }, { kind: 'tdm', allies: 1, humans: c.humans }),
    onStart: () => log.push('start'), onLeave: (w: string) => log.push(w), onStall: () => {}, onStandIn: (n: string, b: boolean) => log.push(`${n} ${b ? 'out' : 'back'}`),
  };
  const net = code ? await NetController.join(sim, hooks, name, code) : await NetController.host(sim, hooks, name);
  if (!code) net.set({ kind: 'tdm' });
  return { net, sim, log };
}
/** plays on for a while on the phones given (the host first) */
export async function play(ms: number, ...ps: Player[]): Promise<void> {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    for (const p of ps) {
      if (p.net.host) { hc.tick = p.sim.tick + 1; hc.yaw = p.sim.player.yaw; p.net.preTick(); p.sim.step(hc); p.net.postTick(hc); }
      else if (p.net.client?.started) { const c = p.sim.commands.write(p.sim.tick + 1, 0, 1, p.sim.player.yaw, 0, 0, 0); p.sim.step(c); p.net.postTick(c); p.net.beforeRender(performance.now()); }
    }
    await sleep(1000 / TICK_RATE);
  }
}
export const until = async (ok: () => boolean, ms: number, ...ps: Player[]) => { const end = performance.now() + ms; while (!ok() && performance.now() < end) await play(100, ...ps); return ok(); };
export const pcs = (p: Player): Pc[] => [...(p.net as any).room.links.values()].map((l: any) => l.pc);
/** the app is swiped away: nothing more comes from it, and nobody is told */
export const swipeAway = (p: Player) => { for (const pc of pcs(p)) pc.cut = true; clearInterval((p.net as any).room.timer); (p.net as any).room.sig.close(); };
export const fresh = (p: Player) => !!p.net.client?.started && performance.now() - (p.net.client as any).lastSnapAt < 300;
export const names = (p: Player) => p.net.state.players.map((q) => q.name).join();
export const done = (...ps: Player[]) => { for (const p of ps) p.net.leave(); };

export async function match(...guests: [string, string][]): Promise<Player[]> {
  const host = await player('Host'), ps = [host];
  for (const [name, id] of guests) {
    world.phone = id;
    const g = await player(name, host.net.code);
    await until(() => host.net.state.players.length === ps.length + 1, 6000);
    ps.push(g);
  }
  host.net.start();
  expect(await until(() => ps.slice(1).every(fresh), 4000, ...ps)).toBe(true);
  return ps;
}
