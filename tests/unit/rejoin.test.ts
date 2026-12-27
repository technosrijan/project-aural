import { describe, expect, it } from 'vitest';
import { Sim, TICK_RATE, makeCommand } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { RULES_DEFAULTS } from '../../src/sim/match';
import { MAPS } from '../../src/sim/allMaps';
import type { NetController } from '../../src/net/controller';

/**
 * Dropping out of a friends' match and coming back, through the real room, links and controllers. Only the browser is
 * pretended: WebRTC links that go silent when a phone is gone, and are called dead when the test says so, as on a phone,
 * where that takes the browser up to half a minute.
 */
const G = globalThis as any;
G.location = { search: '?sig=local', href: 'http://aural.test/?sig=local' };
let phone = '';
G.localStorage = { getItem: (k: string) => (k === 'phone.aural' ? phone : null), setItem: () => {} };

const all = new Map<number, Pc>();
let ids = 0;
class Channel {
  readyState = 'connecting'; bufferedAmount = 0; peer: Channel | null = null;
  onopen: (() => void) | null = null; onclose: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly pc: Pc) {}
  send(d: ArrayBuffer | string): void {
    const o = this.peer;
    if (this.readyState !== 'open' || !o || this.pc.cut || o.pc.cut) return;
    const data = typeof d === 'string' ? d : d.slice(0);
    setTimeout(() => { if (o.readyState === 'open') o.onmessage?.({ data }); }, 2);
  }
  close(): void { this.readyState = 'closed'; }
}
class Pc {
  id = ++ids; ch: Channel[] = []; other: Pc | null = null; cut = false; connectionState = 'new'; localDescription: unknown = null;
  onconnectionstatechange: (() => void) | null = null;
  constructor() { all.set(this.id, this); }
  createDataChannel(): Channel { const c = new Channel(this); this.ch.push(c); return c; }
  async createOffer() { return { type: 'offer', sdp: 'o' + this.id }; }
  async createAnswer() { return { type: 'answer', sdp: 'a' + this.id }; }
  async setLocalDescription(d: unknown) { this.localDescription = d; }
  async setRemoteDescription(d: { sdp: string }) {
    const o = this.other = all.get(Number(d.sdp.slice(1)))!;
    if (d.sdp[0] !== 'a') return;
    this.ch.forEach((c, i) => { c.peer = o.ch[i]; o.ch[i].peer = c; });
    setTimeout(() => { for (const p of [this, o] as Pc[]) for (const c of p.ch) { c.readyState = 'open'; c.onopen?.(); } }, 5);
  }
  async addIceCandidate() {}
  fail(): void { this.connectionState = 'failed'; this.onconnectionstatechange?.(); }
  close(): void { const o = this.other; if (o && !this.cut) setTimeout(() => { for (const c of o.ch) if (c.readyState === 'open') { c.readyState = 'closed'; c.onclose?.(); } }, 5); }
}
G.RTCPeerConnection = Pc;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
interface Player { net: NetController; sim: Sim; log: string[] }
const map = MAPS[0], hc = makeCommand();

async function player(name: string, code?: string): Promise<Player> {
  const { NetController } = await import('../../src/net/controller');
  const sim = new Sim(defaultTuning(), undefined, 3, map), log: string[] = [];
  const hooks = {
    mapId: map.id, switchMap: () => {}, onStatus: () => {}, onLobby: () => {},
    hostStart: (c: any) => sim.startMatch(0, 'easy', { ...RULES_DEFAULTS, killTarget: 99, timeS: 600 }, { kind: 'tdm', allies: 1, humans: c.humans }),
    onStart: () => log.push('start'), onLeave: (w: string) => log.push(w), onStall: () => {}, onStandIn: (n: string, b: boolean) => log.push(`${n} ${b ? 'out' : 'back'}`),
  };
  const net = code ? await NetController.join(sim, hooks, name, code) : await NetController.host(sim, hooks, name);
  if (!code) net.set({ kind: 'tdm' });
  return { net, sim, log };
}
/** plays on for a while on the phones given (the host first) */
async function play(ms: number, ...ps: Player[]): Promise<void> {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    for (const p of ps) {
      if (p.net.host) { hc.tick = p.sim.tick + 1; hc.yaw = p.sim.player.yaw; p.net.preTick(); p.sim.step(hc); p.net.postTick(hc); }
      else if (p.net.client?.started) { const c = p.sim.commands.write(p.sim.tick + 1, 0, 1, p.sim.player.yaw, 0, 0, 0); p.sim.step(c); p.net.postTick(c); p.net.beforeRender(performance.now()); }
    }
    await sleep(1000 / TICK_RATE);
  }
}
const until = async (ok: () => boolean, ms: number, ...ps: Player[]) => { const end = performance.now() + ms; while (!ok() && performance.now() < end) await play(100, ...ps); return ok(); };
const pcs = (p: Player): Pc[] => [...(p.net as any).room.links.values()].map((l: any) => l.pc);
/** the app is swiped away: nothing more comes from it, and nobody is told */
const swipeAway = (p: Player) => { for (const pc of pcs(p)) pc.cut = true; clearInterval((p.net as any).room.timer); (p.net as any).room.sig.close(); };
const fresh = (p: Player) => !!p.net.client?.started && performance.now() - (p.net.client as any).lastSnapAt < 300;
const names = (p: Player) => p.net.state.players.map((q) => q.name).join();
const done = (...ps: Player[]) => { for (const p of ps) p.net.leave(); };

async function match(...guests: [string, string][]): Promise<Player[]> {
  const host = await player('Host'), ps = [host];
  for (const [name, id] of guests) {
    phone = id;
    const g = await player(name, host.net.code);
    await until(() => host.net.state.players.length === ps.length + 1, 6000);
    ps.push(g);
  }
  host.net.start();
  expect(await until(() => ps.slice(1).every(fresh), 4000, ...ps)).toBe(true);
  return ps;
}

describe('dropping out of a friends\' match and coming back', () => {
  it('a reopened app gets its place back, though the host still thinks the old link is alive', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    host.sim.actors[1].kills = 7;
    swipeAway(a);
    phone = 'pa';
    const b = await player('Aman', host.net.code);
    expect(await until(() => fresh(b), 12000, host, b)).toBe(true);
    expect(b.net.client!.hostIndex).toBe(1);
    expect(b.sim.actors[0].kills).toBe(7);
    expect(names(host)).toBe('Host,Aman');
    done(host, b);
  }, 40000);

  it('a namesake joining late waits for the next match, and the first one keeps their place', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    phone = 'pb';
    const b = await player('Aman', host.net.code);
    await play(6000, host, a, b);
    expect(fresh(a)).toBe(true);
    expect(b.net.client).toBeNull();
    expect(names(host)).toBe('Host,Aman,Aman');
    // not even when the first one drops out: that place is kept for them
    swipeAway(a);
    await play(6000, host, b);
    expect(b.net.client).toBeNull();
    phone = 'pa';
    const c = await player('Aman', host.net.code);
    expect(await until(() => fresh(c), 12000, host, b, c)).toBe(true);
    done(host, b, c);
  }, 40000);

  it('another network: a new link within seconds, before either phone calls the old one dead', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    for (const pc of [...pcs(host), ...pcs(a)]) pc.cut = true;
    expect(fresh(a)).toBe(true);
    await play(1000, host, a);
    expect(fresh(a)).toBe(false);
    expect(await until(() => fresh(a), 10000, host, a)).toBe(true);
    expect(a.log).toEqual(['start']);
    expect(names(host)).toBe('Host,Aman');
    done(host, a);
  }, 40000);

  it('the match ended while they were cut off: they are out of it too, and in the next one', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    for (const pc of [...pcs(host), ...pcs(a)]) pc.cut = true;
    host.net.stopMatch();
    expect(await until(() => a.net.client === null, 12000, a)).toBe(true);
    expect(a.log.at(-1)).toBe('The match ended while you were away');
    host.net.start();
    expect(await until(() => fresh(a), 4000, host, a)).toBe(true);
    done(host, a);
  }, 40000);
});
