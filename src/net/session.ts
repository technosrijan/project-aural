import { Vector3 } from 'three';
import {
  BTN_ABILITY, BTN_JUMP, BTN_RELOAD, BTN_SWAP, Ev, EVF_CONFIRM, TICK_RATE, makeCommand, Team, type Actor, type InputCommand, type Sim,
  AGENT_GAP,
} from '../sim/sim';
import { defaultTuning } from '../config/tuning';
import { Match, Phase, isFfaKind, type MatchKind, type MatchRules } from '../sim/match';
import { ladderGuns } from '../sim/modes';
import { Chan } from './peer';
import { INPUT_REDUNDANCY, MAX_AGAIN, Msg, Reader, Writer, decodeInputs, encodeInputs, type NetInput } from './protocol';
import type { Room } from './room';
import { PingStats } from './pingStats';
import { LinkLog, netLog } from './netLog';

/**
 * A multiplayer match in progress.
 *
 * The host's phone runs the real match (its Sim, bots and all). Each person on another
 * phone is an actor there whose command comes from their inputs. The host sends each
 * guest a world update 30 times a second; the guest's own Sim (net = 'client') predicts
 * only that guest's own movement and gun, so they answer at once, and corrects them
 * when the host disagrees. Everyone else is drawn a few tens of milliseconds in the
 * past, between two updates, so they move smoothly; the host checks a guest's shots
 * against where targets were on that guest's screen.
 */

const TMS = 1000 / TICK_RATE;
const MAX_ACTORS = 16;
/** most inputs held for a guest before some are skipped */
const MAX_QUEUE = 10;
/** ticks without a word from a guest before a bot plays for them: 5 s, and 20 s while their phone is still loading the match */
const STAND_IN = 5 * TICK_RATE, STAND_IN_FIRST = 20 * TICK_RATE;
/** buttons that act on the press */
const PRESSES = BTN_RELOAD | BTN_SWAP | BTN_ABILITY | BTN_JUMP;
/** bits beside the slot of the gun in hand: a bot is playing this character */
const S_BOT = 2;
/** a world update every this many ticks (60 / 2 = 30 per second) */
const SNAP_EVERY = 2;
/** ticks after which what only makes a noise or a flash is no longer shown: after a gap in the signal all of it comes at once */
const STALE_EVENT = 30;

export interface RosterEntry { name: string; team: Team; squad: number; remote: boolean; /** the agent a person picked */ look?: number }

export interface StartMsg {
  t: 'start';
  /** your actor index on the host */
  you: number;
  kind: MatchKind;
  rules: MatchRules;
  map: string;
  /** in host order */
  list: RosterEntry[];
}

export interface NetHooks {
  /** a guest's match is set up (roster built): show the intro and HUD */
  onStart(kind: MatchKind): void;
  /** the host ended or left, or the link dropped for good */
  onLeave(why: string): void;
  /** the host went quiet (backgrounded, out of range): show or hide a notice */
  onStall(stalled: boolean): void;
}

// ---------------------------------------------------------------- per-actor flags in a world update
const F_ALIVE = 1, F_ADS = 2, F_SPRINT = 4, F_GROUND = 8, F_ACT = 16, F_ABIL = 32, F_DEF = 64, F_GUARD = 128;

function packFlags(a: Actor, tick: number): number {
  return (a.alive ? F_ALIVE : 0) | (a.ads ? F_ADS : 0) | (a.s.sprinting ? F_SPRINT : 0) | (a.s.grounded ? F_GROUND : 0) |
    (a.acting ? F_ACT : 0) | (a.abilityOut ? F_ABIL : 0) | (a.team === Team.Defend ? F_DEF : 0) | (a.guardUntil > tick ? F_GUARD : 0);
}

// =============================================================== host

interface Guest {
  id: string;
  /** their phone, so a reopened app finds its place again */
  phone: string;
  name: string;
  actor: number;
  queue: NetInput[];
  lastTick: number;
  last: NetInput;
  ack: number;
  /** shallowest the queue has been this second, and whether last second's had inputs to spare */
  low: number;
  spare: boolean;
  readonly pre: InputCommand;
  heardAt: number;
  /** ticks since their last input, whether there has been one, and whether a bot is playing for them */
  quiet: number;
  heard: boolean;
  bot: boolean;
  ping: PingStats;
  /** the last events index forwarded */
  sent: number;
  log: LinkLog;
}

export class HostSession {
  readonly role = 'host';
  clock: () => number = () => performance.now();
  readonly guests = new Map<string, Guest>();
  private w = new Writer();
  private ew = new Writer();
  private lastEvent: number;
  private ranAt = 0;
  /** a bot took over for someone, or they are back */
  onStandIn: (name: string, bot: boolean) => void = () => {};

  constructor(readonly room: Room, readonly sim: Sim, players: { id: string; name: string; actor: number; phone?: string }[]) {
    netLog.begin('host');
    for (const p of players) {
      const log = new LinkLog(TMS, performance.now());
      netLog.links.set(p.actor, log);
      const g: Guest = {
        id: p.id, phone: p.phone ?? '', name: p.name, actor: p.actor, queue: [], lastTick: -1,
        last: { tick: 0, moveX: 0, moveY: 0, yaw: 0, pitch: 0, buttons: 0, buy: 0 }, ack: 0, low: MAX_QUEUE, spare: false, pre: makeCommand(),
        heardAt: 0, quiet: 0, heard: false, bot: false, ping: new PingStats(), sent: 0, log,
      };
      g.last.yaw = sim.actors[p.actor]?.s.yaw ?? 0;
      this.guests.set(p.id, g);
    }
    this.lastEvent = sim.events.written;
    sim.setStandard(true, defaultTuning().movement);
  }

  /** a guest dropped: they stand still until a bot steps in (preTick) or they're back */
  drop(id: string): void {
    const g = this.guests.get(id);
    if (!g) return;
    g.queue.length = 0;
    g.last = { ...g.last, moveX: 0, moveY: 0, buttons: 0, buy: 0 };
  }

  /**
   * The place of someone who dropped out and came back with a new link. By their phone; or by name (they
   * joined from the browser and came back in the app, say), as long as nobody else here goes by that name.
   * `live`: that link still works, so whoever has the place is playing.
   */
  findDropped(phone: string, name: string, live: (id: string) => boolean): Guest | null {
    const all = [...this.guests.values()];
    const own = phone ? all.find((g) => g.phone === phone && !live(g.id)) : undefined;
    if (own) return own;
    const named = name ? all.filter((g) => g.name === name) : [];
    return named.length === 1 && !live(named[0].id) ? named[0] : null;
  }

  /** their actor carries on under their new link */
  rebind(oldId: string, newId: string, phone = ''): void {
    const g = this.guests.get(oldId);
    if (!g) return;
    this.guests.delete(oldId);
    g.id = newId; if (phone) g.phone = phone; g.queue.length = 0; g.lastTick = -1; g.ack = 0;
    this.guests.set(newId, g);
  }

  onData(from: string, data: ArrayBuffer): void {
    const g = this.guests.get(from);
    if (!g) return;
    const kind = new DataView(data).getUint8(0);
    if (kind === Msg.Input) {
      const d = decodeInputs(data);
      if (!d) return;
      g.heardAt = this.clock();
      const newest = d.list.length ? d.list[d.list.length - 1].tick : 0;
      g.log.packet(g.heardAt, newest, 1);
      if (g.lastTick < 0) g.lastTick = newest - 2; // new here: what they did before is done with
      for (const c of d.list) {
        if (c.tick <= g.lastTick) continue;
        g.lastTick = c.tick;
        g.quiet = 0; g.heard = true;
        // what they saw is sent for the newest input; one that only arrives now, with a later packet, saw that much less
        c.seenAt = d.viewTick - (newest - c.tick); c.selfLag = d.selfLag;
        g.queue.push(c);
      }
    } else if (kind === Msg.Ping) {
      const r = new Uint8Array(data.slice(0));
      r[0] = Msg.Pong;
      this.room.send(from, Chan.U, r.buffer);
    } else if (kind === Msg.Pong) {
      const ms = g.ping.echo(new DataView(data).getUint32(4), this.clock());
      if (ms >= 0) g.log.rtt(ms);
    }
  }

  /**
   * Before each sim tick: every guest's next input becomes their actor's command. Each input is
   * played exactly once and in order, because that is what the guest's own phone predicted. If the
   * next one is late their actor waits a tick for it (from then on it is a tick further behind, so
   * the buffer grows to fit the link by itself); if inputs keep piling up, two are played in one tick.
   */
  preTick(): void {
    const sim = this.sim, at = this.clock();
    if (this.ranAt) for (const g of this.guests.values()) g.log.own(at, at - this.ranAt);
    this.ranAt = at;
    for (const g of this.guests.values()) {
      const a = sim.actors[g.actor];
      if (!a) continue;
      a.pre = null; a.skip = false;
      // counted in ticks of the match, so a pause of the host's own phone puts no bots in
      if (g.quiet++ > (g.heard ? STAND_IN : STAND_IN_FIRST)) {
        if (!g.bot && sim.match?.phase !== Phase.Over) { g.bot = true; sim.standIn(a); this.onStandIn(g.name, true); }
        continue;
      }
      if (g.bot) { g.bot = false; sim.handBack(a); this.onStandIn(g.name, false); }
      // far behind (a stall): skip ahead, keeping any button presses among what's dropped
      while (g.queue.length > MAX_QUEUE) { const c = g.queue.shift()!; g.ack = c.tick; g.queue[0].buttons |= c.buttons & PRESSES; if (c.buy && !g.queue[0].buy) g.queue[0].buy = c.buy; g.last = c; }
      const cmd = a.cmd as InputCommand;
      if (!g.queue.length) {
        if (this.clock() - g.heardAt > 250 || !g.ack) this.fill(cmd, { ...g.last, moveX: 0, moveY: 0, buttons: 0, buy: 0 }); // gone quiet (app in the background): stand still
        else { a.skip = true; cmd.buy = 0; }
        g.low = 0;
        continue;
      }
      // how deep the queue has stayed: two or more to spare for a second means it can be shorter
      g.low = Math.min(g.low, g.queue.length);
      if (sim.tick % TICK_RATE === 0) { g.spare = g.low >= 2; g.low = MAX_QUEUE; }
      if (g.queue.length >= 2 && (g.spare || g.queue.length > 5)) {
        g.spare = false;
        const c = g.queue.shift()!;
        g.ack = c.tick; g.last = c;
        a.pre = this.fill(g.pre, c);
      }
      const c = g.queue.shift()!;
      g.ack = c.tick; g.last = c;
      this.fill(cmd, c);
      a.seenAt = c.seenAt ?? NaN;
      a.selfAt = sim.tick + 1 - (c.selfLag ?? 0);
    }
  }

  private fill(cmd: InputCommand, c: NetInput): InputCommand {
    cmd.tick = this.sim.tick + 1; cmd.moveX = c.moveX; cmd.moveY = c.moveY; cmd.yaw = c.yaw; cmd.pitch = c.pitch;
    cmd.buttons = c.buttons; cmd.buy = c.buy;
    return cmd;
  }

  /** After each sim tick: pass on events, send world updates. */
  postTick(): void {
    const sim = this.sim, t = sim.tick;
    this.sendEvents();
    if (t % SNAP_EVERY === 0) for (const g of this.guests.values()) this.sendSnap(g);
    if (t % 30 === 0) {
      const now = this.clock();
      const b = new ArrayBuffer(8), v = new DataView(b);
      for (const g of this.guests.values()) {
        v.setUint8(0, Msg.Ping); v.setUint32(4, g.ping.sendNow(now));
        this.room.send(g.id, Chan.U, b);
      }
    }
  }

  private sendSnap(g: Guest): void {
    const sim = this.sim, t = sim.tick, w = this.w.reset();
    const n = Math.min(sim.actors.length, MAX_ACTORS);
    w.u8(Msg.Snap); w.u32(t); w.u32(g.ack); w.u8(g.actor); w.u8(n);
    for (let i = 0; i < n; i++) {
      const a = sim.actors[i], p = a.s;
      w.u8(packFlags(a, t));
      w.f32(p.pos.x); w.f32(p.pos.y); w.f32(p.pos.z);
      w.ang(p.yaw); w.i16(Math.round(p.pitch * 10000));
      w.u8(Math.max(0, a.hp)); w.u8(a.load.shield); w.u8(a.w.current); w.u8(a.w.slot | (a.brain ? S_BOT : 0));
      w.u8(a.kills); w.u8(a.deaths); w.u8(a.squad);
      w.u8(Math.round(p.crouch * 255)); w.i8(Math.round(Math.max(-1, Math.min(1, p.leanOff / 0.4)) * 127));
      w.u8(a.ladderStep);
    }
    // the guest's own character in full, for their prediction and HUD
    const me = sim.actors[g.actor], mw = me.w;
    w.f32(me.s.vel.x); w.f32(me.s.vel.y); w.f32(me.s.vel.z);
    w.i16(mw.mag[0]); w.i16(mw.mag[1]); w.i16(mw.reserve[0]); w.i16(mw.reserve[1]);
    w.u8(mw.owned); w.u8(mw.gun[0]); w.u8(mw.gun[1]);
    w.u16(me.load.credits); w.u8(me.load.smokes); w.u8(Math.round(me.abilityBusy * 20));
    for (let k = 0; k < me.load.bought.length; k++) w.u8(me.load.bought[k]);
    const m = sim.match;
    w.u8(m ? 1 : 0);
    if (m) {
      w.u8(m.phase); w.u8(m.round); w.u16(m.score[0]); w.u16(m.score[1]); w.i32(m.phaseEnd - t);
      w.i8(m.winner); w.i8(m.lastWinner); w.u8(m.lastReason); w.u8(m.swapped ? 1 : 0);
      const c = m.charge;
      w.u8(c.state); w.i8(c.carrier); w.f32(c.x); w.f32(c.y); w.f32(c.z); w.i8(c.site);
      w.i8(c.plantBy); w.f32(c.plantT); w.i8(c.defuseBy); w.f32(c.defuseT); w.i32(c.detonateAt - t);
      w.u8(m.cards[0]); w.u8(m.cards[1]); for (let k = 0; k < 4; k++) w.f32(m.arena[k]); w.i8(m.arenaSite);
    }
    // guns on the floor, slot for slot
    const dr = sim.drops;
    w.u8(dr.count());
    for (let i = 0; i < dr.cap; i++) {
      if (!dr.active[i]) continue;
      w.u8(i); w.u8(dr.gun[i]); w.f32(dr.x[i]); w.f32(dr.y[i]); w.f32(dr.z[i]); w.f32(dr.yaw[i]); w.i32(dr.at[i] - t);
      w.i16(dr.mag[i]); w.i16(dr.reserve[i]);
    }
    this.room.send(g.id, Chan.U, w.bytes());
  }

  /** New sim events go to every guest, minus what their own phone already showed. */
  private sendEvents(): void {
    const ev = this.sim.events;
    if (ev.written === this.lastEvent) return;
    const from = Math.max(this.lastEvent, ev.written - ev.cap);
    const sm = this.sim.smokes;
    for (const g of this.guests.values()) {
      const w = this.ew.reset();
      w.u8(Msg.Events); w.u32(this.sim.tick);
      const countAt = w.o; w.u8(0);
      let count = 0;
      for (let i = from; i < ev.written && count < 250; i++) {
        const e = i % ev.cap, type = ev.type[e], who = ev.actor[e];
        let flags = ev.flags[e];
        const own = who === g.actor;
        // their own shots, reloads and swaps already played on their phone; only what a shot hit is news
        if (own && (type === Ev.Reload || type === Ev.Swap || type === Ev.Dry)) continue;
        if (own && type === Ev.Shot) { if (ev.target[e] < 0) continue; flags |= EVF_CONFIRM; }
        // smokes land on the guest's own clock; respawns come with the world update
        if (type === Ev.Land || (type === Ev.Respawn && own)) continue;
        w.u8(type); w.i8(who); w.i16(ev.target[e]); w.u8(ev.zone[e]); w.i16(ev.dmg[e]); w.u8(flags); w.u8(ev.slot[e]);
        if (type === Ev.Shot) for (let k = 0; k < 9; k++) w.f32(ev.v[e * 9 + k]);
        else if (type === Ev.Cast) {
          const s = ev.target[e];
          w.f32(sm.ox[s]); w.f32(sm.oy[s]); w.f32(sm.oz[s]); w.f32(sm.x[s]); w.f32(sm.y[s]); w.f32(sm.z[s]);
        }
        count++;
      }
      if (!count) continue;
      w.v.setUint8(countAt, count);
      this.room.send(g.id, Chan.R, w.bytes());
    }
    this.lastEvent = ev.written;
  }

  /** ping to each guest (ms, median of the last 10 s), for the scoreboard */
  pings(): Map<number, number> {
    const now = this.clock(), out = new Map<number, number>();
    for (const g of this.guests.values()) out.set(g.actor, g.ping.summary(now).p50);
    return out;
  }

  close(): void { this.sim.setStandard(false); for (const a of this.sim.actors) { a.skip = false; a.pre = null; a.seenAt = a.selfAt = NaN; } }
}

// =============================================================== guest

interface SnapFrame { tick: number; pos: Float32Array; yaw: Float32Array; pitch: Float32Array; at: number }

export class ClientSession {
  readonly role = 'client';
  clock: () => number = () => performance.now();
  /** your actor index on the host */
  hostIndex = 0;
  started = false;
  private kind: MatchKind = 'tdm';
  /** team modes: you play the host's squad 1, so squads are swapped to keep you at 0 */
  private swapSquads = false;
  private frames: SnapFrame[] = [];
  private offsetMs = -Infinity;
  private lastSnapAt = 0;
  private stalled = false;
  private jitterMs = 8;
  private lastGap = 0;
  private predicted = new Float32Array(128 * 3);
  private sentInputs: NetInput[] = [];
  private forceSnap = true;
  /** a bot played for you while you were away (or you've just come in): take your gun as the host has it */
  private settle = true;
  /** updates in a row that came later than the clock says, and the best of them */
  private late = 0;
  private lateBest = -Infinity;
  private wasAlive = true;
  private renderTick = 0;
  readonly ping = new PingStats();
  readonly log: LinkLog;
  /** the newest of our inputs the host has played */
  private acked = 0;
  private ranAt = 0;
  /** smoke slots: host slot -> ours */
  private smokeMap = new Int8Array(16).fill(-1);
  private vtmp = new Vector3();

  constructor(readonly room: Room, readonly sim: Sim, readonly hooks: NetHooks) {
    netLog.begin('guest');
    this.log = new LinkLog(TMS, performance.now());
    netLog.links.set(0, this.log);
    sim.net = 'client';
    sim.setStandard(true, defaultTuning().movement);
  }

  // index and squad turned so you are actor 0 and squad 0, as in a game on your own
  private idx(h: number): number { return h === this.hostIndex ? 0 : h === 0 ? this.hostIndex : h; }
  private sq(s: number): number {
    if (isFfaKind(this.kind)) return this.idx(s);
    return this.swapSquads && (s === 0 || s === 1) ? 1 - s : s;
  }

  start(m: StartMsg): void {
    const sim = this.sim;
    this.hostIndex = m.you;
    this.kind = m.kind;
    this.swapSquads = !isFfaKind(m.kind) && m.list[m.you].squad === 1;
    const list: RosterEntry[] = new Array(m.list.length);
    for (let h = 0; h < m.list.length; h++) {
      const r = m.list[h];
      list[this.idx(h)] = { name: r.name, team: r.team, squad: this.sq(r.squad), remote: h !== m.you && (h === 0 || r.remote), look: r.look };
    }
    sim.mode = 'match';
    sim.match = new Match(m.rules, m.kind);
    sim.smokes.clear();
    sim.ladder = m.kind === 'ladder' ? ladderGuns() : [];
    sim.setRoster(list);
    const you = sim.actors[0];
    you.kills = 0; you.deaths = 0; you.alive = false;
    this.frames.length = 0;
    this.forceSnap = true;
    this.wasAlive = false;
    this.settle = true;
    this.started = true;
    this.smokeMap.fill(-1);
    this.hooks.onStart(m.kind);
  }

  /** After each of your ticks: remember where prediction put you, send your latest inputs. */
  postTick(cmd: InputCommand): void {
    if (!this.started) return;
    const p = this.sim.actors[0].s.pos, o = (this.sim.tick % 128) * 3;
    this.predicted[o] = p.x; this.predicted[o + 1] = p.y; this.predicted[o + 2] = p.z;
    this.sentInputs.push({ tick: cmd.tick, moveX: cmd.moveX, moveY: cmd.moveY, yaw: cmd.yaw, pitch: cmd.pitch, buttons: cmd.buttons, buy: cmd.buy });
    // whatever the host hasn't played yet goes again with every packet, so a burst of lost ones costs no steps
    const keep = Math.max(INPUT_REDUNDANCY, Math.min(MAX_AGAIN, cmd.tick - this.acked));
    while (this.sentInputs.length > keep) this.sentInputs.shift();
    const hl = this.room.hostLink();
    if (hl) hl.send(Chan.U, encodeInputs(this.sentInputs, this.renderTick, this.sim.tick - this.sim.you.selfAt));
    if (cmd.tick % 30 === 0 && hl) {
      const b = new ArrayBuffer(8), v = new DataView(b);
      v.setUint8(0, Msg.Ping); v.setUint32(4, this.ping.sendNow(this.clock()));
      hl.send(Chan.U, b);
    }
  }

  onData(data: ArrayBuffer): void {
    const kind = new DataView(data).getUint8(0);
    const r = new Reader(data);
    r.o = 1; // past the message type
    if (kind === Msg.Snap) this.onSnap(r);
    else if (kind === Msg.Events) this.onEvents(r);
    else if (kind === Msg.Ping) {
      const r = new Uint8Array(data.slice(0)); r[0] = Msg.Pong;
      this.room.hostLink()?.send(Chan.U, r.buffer);
    } else if (kind === Msg.Pong) { const ms = this.ping.echo(new DataView(data).getUint32(4), this.clock()); if (ms >= 0) this.log.rtt(ms); }
  }

  private onSnap(r: Reader): void {
    if (!this.started) return;
    const sim = this.sim, now = this.clock();
    const tick = r.u32(), ack = r.u32(), me = r.u8(), n = r.u8();
    if (me !== this.hostIndex) return;
    this.acked = Math.max(this.acked, ack);
    if (this.frames.length && tick <= this.frames[this.frames.length - 1].tick) return; // late, out of order
    this.log.packet(now, tick, SNAP_EVERY);
    // clock: the fastest-arriving updates set the host's clock; a slow drift lets it creep back
    const cand = tick * TMS - now;
    if (cand > this.offsetMs) { this.offsetMs = cand; this.late = 0; this.lateBest = -Infinity; }
    else if (cand < this.offsetMs - 50) {
      // the host's phone paused, or lost time: once a run of updates agrees (one late packet doesn't count), go by them
      this.lateBest = Math.max(this.lateBest, cand);
      if (++this.late >= 8) { this.offsetMs = this.lateBest; this.late = 0; this.lateBest = -Infinity; }
    } else { this.offsetMs += (cand - this.offsetMs) * 0.02; this.late = 0; this.lateBest = -Infinity; }
    if (this.lastSnapAt) {
      const gap = now - this.lastSnapAt;
      this.jitterMs += (Math.abs(gap - this.lastGap) - this.jitterMs) * 0.05;
      this.lastGap = gap;
    }
    this.lastSnapAt = now;
    if (this.stalled) { this.stalled = false; this.hooks.onStall(false); }

    const f: SnapFrame = { tick, pos: new Float32Array(MAX_ACTORS * 3), yaw: new Float32Array(MAX_ACTORS), pitch: new Float32Array(MAX_ACTORS), at: now };
    let myX = 0, myY = 0, myZ = 0, myYaw = 0, myFlags = 0, mySlot = 0;
    for (let h = 0; h < n; h++) {
      const flags = r.u8();
      const x = r.f32(), y = r.f32(), z = r.f32(), yaw = r.ang(), pitch = r.i16() / 10000;
      const hp = r.u8(), shield = r.u8(), gun = r.u8(), slot = r.u8(), kills = r.u8(), deaths = r.u8(), squad = r.u8();
      const crouch = r.u8() / 255, leanOff = (r.i8() / 127) * 0.4, rung = r.u8();
      const i = this.idx(h);
      const a = sim.actors[i];
      if (!a) continue;
      a.ladderStep = rung; a.hp = hp; a.load.shield = shield; a.kills = kills; a.deaths = deaths;
      a.team = flags & F_DEF ? Team.Defend : Team.Attack;
      a.squad = this.sq(squad);
      a.guardUntil = flags & F_GUARD ? sim.tick + 2 : 0;
      if (i === 0) { myX = x; myY = y; myZ = z; myYaw = yaw; myFlags = flags; mySlot = slot; continue; }
      a.remote = (slot & S_BOT) === 0;
      // others' crouch and peek, for their bodies and their hit shapes here
      a.s.crouch = a.s.prevCrouch = crouch; a.s.leanOff = a.s.prevLeanOff = leanOff; a.s.lean = leanOff / 0.36;
      a.alive = (flags & F_ALIVE) !== 0;
      a.ads = (flags & F_ADS) !== 0;
      a.s.sprinting = (flags & F_SPRINT) !== 0;
      a.s.grounded = (flags & F_GROUND) !== 0;
      a.acting = (flags & F_ACT) !== 0;
      a.abilityOut = (flags & F_ABIL) !== 0;
      a.w.slot = slot & 1; a.w.gun[a.w.slot] = gun;
      f.pos[i * 3] = x; f.pos[i * 3 + 1] = y; f.pos[i * 3 + 2] = z; f.yaw[i] = yaw; f.pitch[i] = pitch;
    }
    // you
    const you = sim.actors[0], w = you.w;
    const vx = r.f32(), vy = r.f32(), vz = r.f32();
    const mag0 = r.i16(), mag1 = r.i16(), res0 = r.i16(), res1 = r.i16();
    const owned = r.u8(), g0 = r.u8(), g1 = r.u8();
    you.load.credits = r.u16(); you.load.smokes = r.u8(); you.abilityBusy = r.u8() / 20;
    for (let k = 0; k < you.load.bought.length; k++) you.load.bought[k] = r.u8();
    const alive = (myFlags & F_ALIVE) !== 0;
    you.acting = (myFlags & F_ACT) !== 0;
    you.abilityOut = (myFlags & F_ABIL) !== 0;
    const invChanged = w.owned !== owned || w.gun[0] !== g0 || w.gun[1] !== g1;
    if (invChanged) {
      w.owned = owned; w.gun[0] = g0; w.gun[1] = g1;
      if (!(owned & (1 << w.slot))) w.slot = owned & 1 ? 0 : 1;
    }
    const settle = this.settle || (mySlot & S_BOT) !== 0;
    this.settle = (mySlot & S_BOT) !== 0;
    if (settle) { w.slot = mySlot & 1; w.reloadT = 0; w.equipT = 0; this.forceSnap = true; }
    // ammo: the host's count, unless your gun is mid-string, reloading or just loaded (then yours is newer)
    if (settle || invChanged || (w.reloadT === 0 && w.equipT === 0 && w.sinceShot > 0.35 && w.sinceLoad > 0.35)) {
      w.mag[0] = mag0; w.mag[1] = mag1; w.reserve[0] = res0; w.reserve[1] = res1;
    }
    if (alive && !this.wasAlive) {
      // back in: start from where the host put you
      you.alive = true; you.s.pos.set(myX, myY, myZ); you.s.prevPos.copy(you.s.pos);
      you.s.vel.set(vx, vy, vz); you.s.yaw = myYaw; you.s.prevYaw = myYaw; you.s.pitch = 0;
      w.reloadT = 0; w.equipT = 0; w.recoilP = w.recoilY = w.pendP = w.pendY = 0; w.bloom = 0;
      sim.events.push(Ev.Respawn, 0);
      this.forceSnap = false;
      this.fillPredicted(ack);
    } else if (!alive && you.alive) {
      you.alive = false; you.s.vel.set(0, 0, 0);
    } else if (alive) {
      this.reconcile(ack, myX, myY, myZ, vx, vy, vz, (myFlags & F_GROUND) !== 0);
    }
    this.wasAlive = alive;
    // the match
    if (r.u8()) {
      const m = sim.match!;
      m.phase = r.u8() as Phase; m.round = r.u8();
      const s0 = r.u16(), s1 = r.u16();
      if (!isFfaKind(this.kind) && this.swapSquads) { m.score[0] = s1; m.score[1] = s0; } else { m.score[0] = s0; m.score[1] = s1; }
      m.phaseEnd = sim.tick + r.i32();
      const win = r.i8(), lastWin = r.i8();
      m.winner = win < 0 ? win : isFfaKind(this.kind) ? this.idx(win) : this.sq(win);
      m.lastWinner = lastWin < 0 ? lastWin : this.sq(lastWin);
      m.lastReason = r.u8(); m.swapped = r.u8() === 1;
      const c = m.charge;
      c.state = r.u8(); const car = r.i8(); c.carrier = car < 0 ? car : this.idx(car);
      c.x = r.f32(); c.y = r.f32(); c.z = r.f32(); c.site = r.i8();
      const pb = r.i8(); c.plantBy = pb < 0 ? pb : this.idx(pb); c.plantT = r.f32();
      const db = r.i8(); c.defuseBy = db < 0 ? db : this.idx(db); c.defuseT = r.f32();
      c.detonateAt = sim.tick + r.i32();
      m.cards[0] = r.u8(); m.cards[1] = r.u8(); for (let k = 0; k < 4; k++) m.arena[k] = r.f32(); m.arenaSite = r.i8();
    }
    const dr = sim.drops, nd = r.u8();
    dr.active.fill(0);
    for (let k = 0; k < nd; k++) {
      const i = r.u8();
      dr.active[i] = 1; dr.gun[i] = r.u8(); dr.x[i] = r.f32(); dr.y[i] = r.f32(); dr.z[i] = r.f32(); dr.yaw[i] = r.f32();
      dr.at[i] = sim.tick + r.i32(); dr.mag[i] = r.i16(); dr.reserve[i] = r.i16();
    }
    this.frames.push(f);
    if (this.frames.length > 40) this.frames.shift();
  }

  private fillPredicted(ack: number): void {
    const p = this.sim.actors[0].s.pos;
    for (let t = ack; t <= this.sim.tick; t++) {
      const o = (t % 128) * 3;
      this.predicted[o] = p.x; this.predicted[o + 1] = p.y; this.predicted[o + 2] = p.z;
    }
  }

  /** The host's word on where you were after input `ack`: if prediction drifted, take it and replay since. */
  private reconcile(ack: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, grounded: boolean): void {
    const sim = this.sim, s = sim.actors[0].s;
    if (ack > sim.tick || sim.tick - ack > 100) return;
    const o = (ack % 128) * 3;
    const err = Math.hypot(this.predicted[o] - x, this.predicted[o + 1] - y, this.predicted[o + 2] - z);
    if (err < 0.03 && !this.forceSnap) return;
    const before = this.vtmp.copy(s.pos);
    s.pos.set(x, y, z); s.vel.set(vx, vy, vz); s.grounded = grounded;
    for (let t = ack + 1; t <= sim.tick; t++) {
      const c = sim.commands.get(t);
      if (c) sim.replayMove(c, t);
      const k = (t % 128) * 3;
      this.predicted[k] = s.pos.x; this.predicted[k + 1] = s.pos.y; this.predicted[k + 2] = s.pos.z;
    }
    // small corrections ease in over the next frame; big ones (teleports) snap
    if (s.pos.distanceTo(before) > 2 || this.forceSnap) s.prevPos.copy(s.pos);
    else s.prevPos.add(this.vtmp.subVectors(s.pos, before));
    this.forceSnap = false;
  }

  private onEvents(r: Reader): void {
    if (!this.started) return;
    const sim = this.sim, ev = sim.events;
    // how long ago that was on the host
    const at = r.u32(), old = Number.isFinite(this.offsetMs) ? (this.clock() + this.offsetMs) / TMS - at : 0;
    const n = r.u8();
    for (let k = 0; k < n; k++) {
      const type = r.u8(), who = r.i8(), target = r.i16(), zone = r.u8(), dmg = r.i16(), flags = r.u8(), slot = r.u8();
      const v: number[] = [];
      if (type === Ev.Shot) for (let j = 0; j < 9; j++) v.push(r.f32());
      else if (type === Ev.Cast) for (let j = 0; j < 6; j++) v.push(r.f32());
      if (old > STALE_EVENT && (type === Ev.Shot || type === Ev.Reload || type === Ev.Swap || type === Ev.Dry)) continue;
      const actor = who < 0 ? who : this.idx(who);
      let tgt = target;
      if (type === Ev.Shot || type === Ev.Kill) tgt = target < 0 ? target : this.idx(target);
      else if (type === Ev.Phase) tgt = target < 0 ? target : isFfaKind(this.kind) ? this.idx(target) : this.sq(target);
      if (type === Ev.Cast) {
        const s = sim.smokes.cast(actor, sim.tick, v[0], v[1], v[2], v[3], v[4], v[5]);
        if (target >= 0 && target < this.smokeMap.length) this.smokeMap[target] = s;
        tgt = s;
      }
      if (type === Ev.Kill && tgt === 0) { sim.actors[0].alive = false; }
      const e = ev.push(type, actor);
      ev.target[e] = tgt; ev.zone[e] = zone; ev.dmg[e] = dmg; ev.flags[e] = flags; ev.slot[e] = slot;
      if (type === Ev.Shot) for (let j = 0; j < 9; j++) ev.v[e * 9 + j] = v[j];
    }
  }

  /**
   * Before drawing: everyone else between the two world updates around "now minus a
   * little" on the host's clock. Also notices when the host has gone quiet.
   */
  beforeRender(now: number): void {
    if (!this.started) return;
    if (this.ranAt) this.log.own(now, now - this.ranAt);
    this.ranAt = now;
    if (this.lastSnapAt && now - this.lastSnapAt > 1500 && !this.stalled) { this.stalled = true; this.hooks.onStall(true); }
    const fr = this.frames;
    if (!fr.length) return;
    const delay = Math.max(40, Math.min(150, SNAP_EVERY * TMS + 10 + this.jitterMs * 2));
    let rt = (now + this.offsetMs - delay) / TMS;
    const newest = fr[fr.length - 1].tick;
    if (rt > newest) rt = newest; // never guess ahead
    if (rt < fr[0].tick) rt = fr[0].tick;
    this.renderTick = rt;
    let a0 = fr[0], a1 = fr[0];
    for (let i = fr.length - 1; i >= 0; i--) { if (fr[i].tick <= rt) { a0 = fr[i]; a1 = fr[Math.min(fr.length - 1, i + 1)]; break; } }
    const span = a1.tick - a0.tick, f = span > 0 ? (rt - a0.tick) / span : 0;
    const actors = this.sim.actors, you = actors[0];
    for (let i = 1; i < actors.length && i < MAX_ACTORS; i++) {
      const a = actors[i], s = a.s, o = i * 3;
      const x = a0.pos[o] + (a1.pos[o] - a0.pos[o]) * f;
      const y = a0.pos[o + 1] + (a1.pos[o + 1] - a0.pos[o + 1]) * f;
      const z = a0.pos[o + 2] + (a1.pos[o + 2] - a0.pos[o + 2]) * f;
      const jump = Math.abs(a1.pos[o] - a0.pos[o]) + Math.abs(a1.pos[o + 2] - a0.pos[o + 2]) > 3;
      const nx = jump ? a1.pos[o] : x, ny = jump ? a1.pos[o + 1] : y, nz = jump ? a1.pos[o + 2] : z;
      // speed for walk cycles and footsteps, from the two updates
      if (span > 0 && !jump) s.vel.set((a1.pos[o] - a0.pos[o]) / (span * (1 / TICK_RATE)), (a1.pos[o + 1] - a0.pos[o + 1]) / (span / TICK_RATE), (a1.pos[o + 2] - a0.pos[o + 2]) / (span / TICK_RATE));
      s.pos.set(nx, ny, nz);
      // the host moves bots out of your way, but you see that a moment late: never draw one inside you
      if (!a.remote && a.alive && you.alive && Math.abs(ny - you.s.pos.y) < 1.5) {
        const ex = nx - you.s.pos.x, ez = nz - you.s.pos.z, d = Math.hypot(ex, ez);
        if (d < AGENT_GAP && d > 1e-3) { s.pos.x = you.s.pos.x + ex / d * AGENT_GAP; s.pos.z = you.s.pos.z + ez / d * AGENT_GAP; }
      }
      s.prevPos.copy(s.pos);
      let dy = a1.yaw[i] - a0.yaw[i];
      if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
      s.yaw = a0.yaw[i] + dy * f; s.prevYaw = s.yaw;
      s.pitch = a0.pitch[i] + (a1.pitch[i] - a0.pitch[i]) * f;
    }
  }

  /** the link itself is gone: the next world update ends the wait */
  cutOff(): void { this.stalled = true; this.hooks.onStall(true); }

  /** how long nothing has come from the host (ms) */
  get quietMs(): number { return this.lastSnapAt ? this.clock() - this.lastSnapAt : 0; }

  /** ping to the host (ms) */
  pingMs(): number { return this.ping.summary(this.clock()).p50; }

  close(): void { this.sim.net = null; this.sim.setStandard(false); this.started = false; }
}

/** The start message for the person playing actor `you` in the host's match. */
export function makeStart(sim: Sim, you: number, map: string, hostName = 'Host'): StartMsg {
  const m = sim.match!;
  return {
    t: 'start', you, kind: m.kind, rules: m.rules, map,
    list: sim.actors.map((a) => ({ name: a.index === 0 ? hostName : a.name, team: a.team, squad: a.squad, remote: a.remote, look: a.look })),
  };
}

