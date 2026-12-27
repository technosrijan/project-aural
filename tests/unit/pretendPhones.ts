import { BTN_ADS, BTN_FIRE, Sim, TICK_RATE, makeCommand } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { RULES_DEFAULTS, type MatchKind, type MatchRules } from '../../src/sim/match';
import { MAPS } from '../../src/sim/allMaps';
import type { Difficulty } from '../../src/sim/bots';
import { ClientSession, HostSession, makeStart } from '../../src/net/session';
import { Chan } from '../../src/net/peer';
import type { Room } from '../../src/net/room';

/** Two phones in one process with a bad network between them, and either phone can be paused. For the netcode tests. */
export const TMS = 1000 / TICK_RATE;
export { BTN_ADS, BTN_FIRE };

interface Link { delay?: number; jitter?: number; loss?: number; kind?: MatchKind; squad?: number; bots?: number; allies?: number; difficulty?: Difficulty; rules?: Partial<MatchRules> }
interface Hands { moveX?: number; moveY?: number; yaw?: number; pitch?: number; buttons?: number; buy?: number }
type Packet = { at: number; data: ArrayBuffer | string };

export function phones(o: Link = {}) {
  const { delay = 50, jitter = 0, loss = 0, kind = 'tdm', squad = 1 } = o, map = MAPS[0];
  const host = new Sim(defaultTuning(), undefined, 3, map), guest = new Sim(defaultTuning(), undefined, 9, map);
  let now = 0, seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const net = { up: true, late: 0 };
  const toGuest: Packet[] = [], toHost: Packet[] = [], lastR = [0, 0];
  const put = (q: Packet[], k: number, chan: Chan, data: ArrayBuffer | string): boolean => {
    if (!net.up) return false;
    let at = now + delay + rand() * jitter + net.late;
    if (chan === Chan.U) { if (rand() < loss) return true; } else at = lastR[k] = Math.max(at, lastR[k]);
    q.push({ at, data }); q.sort((a, b) => a.at - b.at);
    return true;
  };
  const hostRoom = { send: (_to: string, chan: Chan, data: ArrayBuffer | string) => put(toGuest, 0, chan, data) } as unknown as Room;
  const guestRoom = { hostLink: () => ({ send: (chan: Chan, data: ArrayBuffer | string) => put(toHost, 1, chan, data) }) } as unknown as Room;
  host.startMatch(o.bots ?? 0, o.difficulty ?? 'normal', { ...RULES_DEFAULTS, killTarget: 99, timeS: 600, ...o.rules }, { kind, allies: o.allies ?? 0, humans: [{ name: 'Guest', squad }] });
  const hs = new HostSession(hostRoom, host, [{ id: 'g', name: 'Guest', actor: 1, phone: 'p1' }]);
  const cs = new ClientSession(guestRoom, guest, { onStart: () => {}, onLeave: () => {}, onStall: () => {} });
  hs.clock = cs.clock = () => now;
  cs.start(makeStart(host, 1, map.id, 'Hosty'));
  const hc = makeCommand();
  /** one tick of real time; a paused phone does nothing, and what was sent to it waits */
  const tick = (g: Hands = {}, h: Hands = {}, paused: 'host' | 'guest' | null = null) => {
    now += TMS;
    if (paused !== 'guest') while (toGuest.length && toGuest[0].at <= now) { const m = toGuest.shift()!; if (typeof m.data !== 'string') cs.onData(m.data); }
    if (paused !== 'host') {
      while (toHost.length && toHost[0].at <= now) { const m = toHost.shift()!; if (typeof m.data !== 'string') hs.onData('g', m.data); }
      hs.preTick();
      Object.assign(hc, { moveX: 0, moveY: 0, yaw: host.player.yaw, pitch: 0, buttons: 0, buy: 0 }, h, { tick: host.tick + 1 });
      host.step(hc);
      hs.postTick();
    }
    if (paused !== 'guest') {
      const c = guest.commands.write(guest.tick + 1, g.moveX ?? 0, g.moveY ?? 0, g.yaw ?? guest.player.yaw, g.pitch ?? 0, g.buttons ?? 0, g.buy ?? 0);
      guest.step(c);
      cs.postTick(c);
      cs.beforeRender(now);
    }
  };
  const run = (s: number, g?: Hands, h?: Hands, paused: 'host' | 'guest' | null = null) => { for (let i = 0; i < Math.round(s * TICK_RATE); i++) tick(g, h, paused); };
  /** is the guest's screen stuck on the newest update, with nothing after it to move towards? */
  const held = () => { const f = (cs as any).frames; return (cs as any).renderTick >= f[f.length - 1].tick; };
  return { host, guest, hs, cs, net, map, tick, run, held };
}
