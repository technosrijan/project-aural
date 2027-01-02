import { describe, expect, it } from 'vitest';
import { BTN_FIRE, BTN_RELOAD, Sim, TICK_RATE, makeCommand } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { RULES_DEFAULTS } from '../../src/sim/match';
import { GUN_IDS } from '../../src/arsenal/catalog';
import { MAPS } from '../../src/sim/allMaps';
import { ClientSession, HostSession, makeStart } from '../../src/net/session';
import { Chan } from '../../src/net/peer';
import type { Room } from '../../src/net/room';

const TMS = 1000 / TICK_RATE;

/** Two phones in one process: messages arrive `delayTicks` later; `loss` of fast-channel packets vanish. */
function pair(delayTicks: number, loss = 0, kind: 'tdm' | 'ffa' | 'strike' = 'tdm', squad = 1) {
  const map = MAPS[0];
  const host = new Sim(defaultTuning(), undefined, 3, map);
  const guest = new Sim(defaultTuning(), undefined, 9, map);
  let now = 0;
  const toGuest: { at: number; chan: Chan; data: ArrayBuffer | string }[] = [];
  const toHost: { at: number; chan: Chan; data: ArrayBuffer | string }[] = [];
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lossy = (chan: Chan) => chan === Chan.U && rand() < loss;
  const hostRoom = {
    send: (_to: string, chan: Chan, data: ArrayBuffer | string) => { if (!lossy(chan)) toGuest.push({ at: now + delayTicks * TMS, chan, data }); return true; },
  } as unknown as Room;
  const link = { send: (chan: Chan, data: ArrayBuffer | string) => { if (!lossy(chan)) toHost.push({ at: now + delayTicks * TMS, chan, data }); return true; } };
  const guestRoom = { hostLink: () => link } as unknown as Room;

  host.startMatch(kind === 'strike' ? 1 : 0, 'normal', { ...RULES_DEFAULTS, killTarget: 40, timeS: 300, respawnS: 3 }, { kind, humans: [{ name: 'Guest', squad }] });
  const hs = new HostSession(hostRoom, host, [{ id: 'g', name: 'Guest', actor: 1 }]);
  const cs = new ClientSession(guestRoom, guest, { onStart: () => {}, onLeave: () => {}, onStall: () => {} });
  hs.clock = () => now; cs.clock = () => now;
  cs.start(makeStart(host, 1, map.id, 'Hosty'));

  const deliver = () => {
    while (toGuest.length && toGuest[0].at <= now) { const m = toGuest.shift()!; if (typeof m.data !== 'string') cs.onData(m.data); }
    while (toHost.length && toHost[0].at <= now) { const m = toHost.shift()!; if (typeof m.data !== 'string') hs.onData('g', m.data); }
  };
  const hostCmd = makeCommand();
  /** one tick on both phones; guest plays `g` */
  const tick = (g: { moveX?: number; moveY?: number; yaw?: number; pitch?: number; buttons?: number; buy?: number }) => {
    now += TMS;
    deliver();
    hs.preTick();
    hostCmd.tick = host.tick + 1; hostCmd.yaw = host.player.yaw;
    host.step(hostCmd);
    hs.postTick();
    const c = guest.commands.write(guest.tick + 1, g.moveX ?? 0, g.moveY ?? 0, g.yaw ?? guest.player.yaw, g.pitch ?? 0, g.buttons ?? 0, g.buy ?? 0);
    guest.step(c);
    cs.postTick(c);
    cs.beforeRender(now);
  };
  return { host, guest, hs, cs, tick, map };
}

describe('multiplayer netcode', () => {
  it('plays with the game\'s own guns and movement on both phones, whatever one of them holds', () => {
    const { host, guest } = pair(3), came = new Sim(defaultTuning(), undefined, 1, MAPS[0]);
    for (const s of [host, guest]) { s.tuning.weapons.rifle.rpm = 1200; s.tuning.movement.runSpeed = 12; }
    for (const s of [host, guest]) { expect(s.gunDef(0)).toEqual(came.gunDef(0)); expect(s.move).toEqual(came.move); }
  });
  it('turns the roster so the guest is actor 0 and on squad 0', () => {
    const { guest } = pair(3);
    expect(guest.actors.length).toBe(2);
    expect(guest.actors[1].name).toBe('Hosty');
    expect(guest.actors[0].squad).toBe(0);
    expect(guest.actors[1].squad).toBe(1);
    expect(guest.net).toBe('client');
  });

  it("guest's predicted movement matches the host's simulation of it", () => {
    const { host, guest, tick } = pair(4, 0.05);
    for (let i = 0; i < 40; i++) tick({}); // spawn in
    expect(guest.you.alive).toBe(true);
    const start = guest.player.pos.clone();
    for (let i = 0; i < 120; i++) tick({ moveY: 1, yaw: guest.player.yaw + (i < 60 ? 0.01 : -0.01) });
    for (let i = 0; i < 20; i++) tick({});
    const moved = guest.player.pos.distanceTo(start);
    expect(moved).toBeGreaterThan(3);
    const auth = host.actors[1].s.pos;
    expect(guest.player.pos.distanceTo(auth)).toBeLessThan(0.15);
  });

  it('a heavy gun slows the guest the same on both phones: no corrections while running and turning', () => {
    const p = pair(3);
    for (const s of [p.host, p.guest]) { const w = s.actors[s === p.host ? 1 : 0].w; w.owned |= 1; w.gun[0] = GUN_IDS.anvil; w.slot = 0; }
    let worst = 0;
    const rec = (p.cs as any).reconcile.bind(p.cs);
    (p.cs as any).reconcile = (ack: number, x: number, y: number, z: number, ...rest: any[]) => {
      const o = (ack % 128) * 3, pr = (p.cs as any).predicted;
      if (p.guest.tick > 120 && ack <= p.guest.tick) worst = Math.max(worst, Math.hypot(pr[o] - x, pr[o + 1] - y, pr[o + 2] - z));
      rec(ack, x, y, z, ...rest);
    };
    for (let i = 0; i < 600; i++) p.tick({ moveX: Math.sin(i / 25) > 0 ? 1 : -1, moveY: Math.sin(i / 60) > 0.2 ? 1 : -1, yaw: Math.sin(i / 90) * 2 });
    expect(worst).toBeLessThan(0.03);
  });

  it("guest sees the host where the host is (a little behind), and the host's state", () => {
    const { host, guest, tick } = pair(3);
    for (let i = 0; i < 60; i++) tick({});
    const seen = guest.actors[1].s.pos, real = host.actors[0].s.pos;
    expect(seen.distanceTo(real)).toBeLessThan(0.5);
    expect(guest.actors[1].hp).toBe(host.actors[0].hp);
    expect(guest.match!.phase).toBe(host.match!.phase);
  });

  it("a guest's shot at the host lands on the host, checked where the guest saw it", () => {
    const { host, guest, tick } = pair(4);
    for (let i = 0; i < 60; i++) tick({});
    // two open spots 5-12 m apart with nothing between: the guest there (the host moves it), the host here
    const nav = host.nav;
    let A = -1, B = -1;
    for (let i = 0; i < nav.x.length && A < 0; i++) for (let j = 0; j < nav.x.length; j++) {
      const d = Math.hypot(nav.x[i] - nav.x[j], nav.z[i] - nav.z[j]);
      if (d > 5 && d < 12 && nav.y[i] < 0.5 && nav.y[j] < 0.5 && host.lineClear(nav.x[i], 1.6, nav.z[i], nav.x[j], 1.3, nav.z[j])) { A = i; B = j; break; }
    }
    expect(A).toBeGreaterThanOrEqual(0);
    host.actors[1].s.pos.set(nav.x[A], nav.y[A] + 0.1, nav.z[A]);
    host.actors[0].s.pos.set(nav.x[B], nav.y[B] + 0.1, nav.z[B]);
    host.actors[0].guardUntil = 0; host.actors[1].guardUntil = 0;
    for (let i = 0; i < 30; i++) tick({});
    const me = guest.player.pos, them = guest.actors[1].s.pos;
    expect(me.distanceTo(host.actors[1].s.pos)).toBeLessThan(0.2);
    const dx = them.x - me.x, dz = them.z - me.z;
    const yaw = Math.atan2(-dx, -dz);
    const dist = Math.hypot(dx, dz);
    const pitch = Math.atan2((them.y + 1.2) - (me.y + 1.6), dist);
    const hp0 = host.actors[0].hp;
    let fired = 0;
    for (let i = 0; i < 40; i++) { tick({ yaw, pitch, buttons: i < 20 ? BTN_FIRE : 0 }); fired++; }
    expect(fired).toBe(40);
    // hit, or killed and already back up with full health
    expect(host.actors[0].hp < hp0 || host.actors[0].deaths > 0).toBe(true);
  });

  it('Strike with a guest on your side: buying on the guest phone spends their money on the host', () => {
    const { host, guest, tick } = pair(3, 0, 'strike', 0);
    for (let i = 0; i < 20; i++) tick({});
    expect(host.match!.phase).toBe(0); // buy phase
    expect(guest.actors[0].squad).toBe(0);
    expect(guest.actors[1].squad).toBe(0); // the host is on the guest's team
    const before = host.actors[1].load.credits;
    expect(guest.you.load.credits).toBe(before);
    tick({ buy: 2 }); // a light shield
    for (let i = 0; i < 20; i++) tick({});
    expect(host.actors[1].load.credits).toBeLessThan(before);
    expect(guest.you.load.credits).toBe(host.actors[1].load.credits);
    expect(host.actors[1].load.shield).toBeGreaterThan(0);
  });

  it('a gun loaded shell by shell: both phones count the same shells, and the count on yours never steps back', () => {
    for (const [delay, loss] of [[2, 0], [6, 0.05]]) {
      const { host, guest, tick } = pair(delay, loss);
      for (let i = 0; i < 90; i++) tick({});
      const mine = guest.you.w, theirs = host.actors[1].w;
      for (const [sim, a] of [[guest, guest.you], [host, host.actors[1]]] as const) { a.w.owned |= 1; a.w.gun[0] = 3; a.w.slot = 0; sim.refillGuns(a); a.w.equipT = 0; a.w.mag[0] = 1; }
      host.actors[0].s.pos.y += 40; // out of the way
      for (let i = 0; i < 30; i++) tick({});
      expect([mine.mag[0], theirs.mag[0]]).toEqual([1, 1]);
      let most = 1, i = 0;
      const load = (ticks: number, buttons = 0) => { for (let k = 0; k < ticks; k++, i++) { tick({ buttons: k < 3 ? buttons : 0 }); expect(mine.mag[0], `tick ${i}`).toBeGreaterThanOrEqual(most); most = mine.mag[0]; } };
      load(Math.round(1.3 * TICK_RATE), BTN_RELOAD);
      expect(mine.mag[0]).toBe(3);
      // the trigger: one shot out, on both
      for (let k = 0; k < 24; k++) tick({ buttons: k < 3 ? BTN_FIRE : 0 });
      expect([mine.mag[0], mine.reloading]).toEqual([2, false]);
      for (let k = 0; k < 60; k++) tick({});
      expect([mine.mag[0], theirs.mag[0], theirs.reloading]).toEqual([2, 2, false]);
      // and all the way
      most = 2; load(Math.round(3.5 * TICK_RATE), BTN_RELOAD);
      expect([mine.mag[0], theirs.mag[0]]).toEqual([6, 6]);
    }
  });
});
