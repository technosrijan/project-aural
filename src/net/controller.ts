import { CATALOG } from '../arsenal/catalog';
import type { Difficulty } from '../sim/bots';
import { Phase } from '../sim/match';
import type { ModeId, StrikeLength } from '../sim/modes';
import type { HumanSlot, InputCommand, Sim } from '../sim/sim';
import { Chan, type PeerLink } from './peer';
import { Room, type AtDoor, type JoinStep } from './room';
import { settleSides, sideCap, sideFor, sideSize, switchSide } from './sides';
import { ClientSession, HostSession, makeStart, type NetHooks, type StartMsg } from './session';
import { makeCode, makeId } from './signal';

/**
 * Play with friends: the room, the lobby before a match, and the match session.
 * main.ts holds one of these while you're in a room and calls its tick hooks.
 */

/** the gun an agent holds in the lobby (-1: not said) */
export interface Held { gun: number; finish: number }
const NO_GUN: Held = { gun: -1, finish: 0 };

export interface LobbyPlayer { id: string; name: string; squad: number; /** the agent they picked */ agent?: number; /** the gun in their agent's hands in the lobby, and its finish */ gun?: number; finish?: number; /** has a place in the match that's on */ in?: boolean }

export interface LobbyState {
  code: string;
  map: string;
  kind: ModeId;
  /** players a side (team modes) */
  size: number;
  /** Strike: quick or full */
  length: StrikeLength;
  /** bots fill the empty places */
  fill: boolean;
  difficulty: Difficulty;
  /** the host first */
  players: LobbyPlayer[];
  /** a match is on (someone joining now waits for the next one) */
  playing: boolean;
}

export interface HostStartConfig {
  mode: ModeId;
  size: number;
  length: StrikeLength;
  /** bots take the places nobody plays */
  fill: boolean;
  difficulty: Difficulty;
  /** the people on other phones, in actor order (right after the host) */
  humans: HumanSlot[];
}

export interface NetMainHooks extends NetHooks {
  /** host: set up the match in your own sim (main runs sim.startMatch and shows the intro) */
  hostStart(cfg: HostStartConfig): void;
  /** the lobby changed (players, settings, link state) */
  onLobby(state: LobbyState): void;
  /** a guest on another map: reload onto the host's map and rejoin */
  switchMap(map: string, code: string): void;
  /** a line for the lobby's status (connecting, linked, ping) */
  onStatus(text: string, ok: boolean): void;
  /** how the way in stands has changed: a guest's own, or who is at the host's door */
  onWay(): void;
  /** host: a bot took over for someone who dropped out, or they're back */
  onStandIn(name: string, bot: boolean): void;
  mapId: string;
}

type Json = { t: string; [k: string]: unknown };

export class NetController {
  host: HostSession | null = null;
  client: ClientSession | null = null;
  state: LobbyState;
  closed = false;
  private room!: Room;
  private held: Held;
  /** host: which phone each person here is on (never sent on) */
  private phones = new Map<string, string>();
  private told = '';

  private constructor(readonly role: 'host' | 'guest', readonly sim: Sim, readonly hooks: NetMainHooks, readonly name: string, code: string, private agent = 0, held: Held = NO_GUN) {
    this.held = held;
    this.state = { code, map: hooks.mapId, kind: 'tdm', size: 3, length: 'quick', fill: true, difficulty: 'normal', players: [], playing: false };
  }

  static async host(sim: Sim, hooks: NetMainHooks, name: string, agent = 0, held: Held = NO_GUN, code = makeCode()): Promise<NetController> {
    const c = new NetController('host', sim, hooks, name, code, agent, held);
    c.state.players = [{ id: 'host', name, squad: 0, agent, ...held }];
    const saved = loadSettings();
    if (saved) Object.assign(c.state, saved);
    await c.open();
    return c;
  }

  static async join(sim: Sim, hooks: NetMainHooks, name: string, code: string, agent = 0, held: Held = NO_GUN): Promise<NetController> {
    const c = new NetController('guest', sim, hooks, name, code, agent, held);
    await c.open();
    return c;
  }

  private async open(): Promise<void> {
    this.room = await Room.open(this.state.code, this.role, this.name);
    const r = this.room;
    r.onNews = (id, what) => this.news(id, what);
    r.onSignalUp = (n) => this.status(n);
    r.onVersionMismatch = () => this.way();
    r.onLink = (l, name) => this.onLink(l, name);
    r.onLinkClosed = (id, why) => this.onLinkClosed(id, why);
    r.onBeat = () => { if (this.closed) return; if (this.role === 'host') this.reseat(); this.look(); this.way(); };
    r.onData = (from, _chan, data) => {
      if (typeof data === 'string') { let m: Json; try { m = JSON.parse(data); } catch { return; } this.onJson(from, m); return; }
      if (this.host) this.host.onData(from, data);
      else if (this.client && from === r.hostId) this.client.onData(data);
    };
    this.status(r.sig.up);
    this.hooks.onLobby(this.state);
  }

  /** for the connection report: what became of a link, and which way it runs */
  private news(id: string, what: 'asked' | 'answered' | 'linked' | 'closed'): void {
    const log = this.host ? this.host.guests.get(id)?.log : this.client?.log;
    if (!log) return;
    log.mark(performance.now(), { asked: 'silent: looking for another way', answered: 'the phones agreed on a new search', linked: 'a new link', closed: 'the link was given up' }[what]);
    if (what === 'linked') this.lookAt = 0;
  }
  private lookAt = 0;
  private look(): void {
    const now = performance.now();
    if (now - this.lookAt < 5000 || !this.inMatch) return;
    this.lookAt = now;
    for (const [id, l] of this.room.links) {
      const log = this.host ? this.host.guests.get(id)?.log : this.client?.log;
      if (log && l.state === 'open') void l.route().then((r) => { if (r.kind !== 'unknown') log.way(now, r.says); });
    }
  }

  /** guest: how far the way into the room has got */
  get step(): JoinStep { return this.room.step; }
  /** guest: the host has you on the list. Before that you are at the door, whatever the lobby here says */
  get admitted(): boolean { return this.role === 'host' || this.state.players.some((p) => p.id === this.room.id); }
  /** host: who is trying to get in and hasn't managed yet */
  get atDoor(): AtDoor[] { return this.role === 'host' ? this.room.atDoor : []; }
  /** what to send on when a link won't come up; no addresses, names or code in it */
  report(): object { return this.room.report(); }
  private way(): void {
    const now = this.role === 'guest' ? `${this.step} ${this.admitted}` : this.atDoor.map((d) => `${d.id} ${d.state}`).join();
    if (now === this.told) return;
    this.told = now;
    this.hooks.onWay();
  }

  private status(relays: number): void {
    if (this.closed) return;
    this.way();
    if (relays === 0) { this.hooks.onStatus('Reaching the lookup servers… (needs internet for a moment)', false); return; }
    if (this.role === 'host') {
      let n = 0;
      for (const l of this.room.links.values()) if (l.state === 'open') n++;
      this.hooks.onStatus(n ? `${n} friend${n === 1 ? '' : 's'} linked` : 'Waiting for friends to join', true);
    } else {
      this.hooks.onStatus(this.room.hostLink()?.state === 'open' ? 'Linked to the host' : 'Looking for the host…', !!this.room.hostLink());
    }
  }

  get code(): string { return this.state.code; }
  get isClient(): boolean { return !!this.client?.started; }
  get inMatch(): boolean { return !!this.host || !!this.client?.started; }

  private sendJson(to: string, m: Json): void { this.room.send(to, Chan.R, JSON.stringify(m)); }
  private broadcastJson(m: Json): void { this.room.broadcast(Chan.R, JSON.stringify(m)); }

  // ------------------------------------------------------------ links

  private onLink(l: PeerLink, name: string): void {
    if (this.role === 'guest') {
      this.sendJson(l.remoteId, { t: 'join', name: this.name, map: this.hooks.mapId, agent: this.agent, ...this.held, phone: phoneId() });
      this.status(this.room.sig.up);
      return;
    }
    // host: wait for their join message (it carries their map)
    void name;
    this.status(this.room.sig.up);
  }

  private onLinkClosed(id: string, why: string): void {
    if (this.closed) return;
    if (this.role === 'host') {
      const i = this.state.players.findIndex((p) => p.id === id);
      if (i > 0) {
        this.state.players.splice(i, 1);
        this.host?.drop(id);
        this.pushLobby();
      }
      this.status(this.room.sig.up);
    } else if (id === this.room.hostId || !this.room.hostId) {
      void why;
      // off the list until the host has us again
      this.state.players = this.state.players.filter((p) => p.id !== this.room.id);
      this.status(this.room.sig.up);
      if (this.client?.started) this.client.cutOff();
      this.hooks.onStatus('Lost the host. Trying again…', false);
    }
  }

  private onJson(from: string, m: Json): void {
    if (this.role === 'host') {
      if (m.t === 'join') {
        const name = String(m.name ?? 'Player').slice(0, 16) || 'Player';
        let p = this.state.players.find((x) => x.id === from);
        if (!p) {
          // on the host's team while it has room
          p = { id: from, name, squad: sideFor(this.state.players, this.state.kind) };
          this.state.players.push(p);
        }
        p.agent = agentNo(m.agent); p.gun = gunNo(m.gun); p.finish = finishNo(m.gun, m.finish);
        this.phones.set(from, String(m.phone ?? '').slice(0, 40));
        this.reseat(from);
        this.pushLobby();
      } else if (m.t === 'squad') {
        const p = this.state.players.find((x) => x.id === from);
        if (p && !this.state.playing && p.squad !== (m.squad ? 1 : 0) && switchSide(this.state.players, from, this.state.kind)) this.pushLobby();
      } else if (m.t === 'agent') {
        const p = this.state.players.find((x) => x.id === from);
        if (p) { p.agent = agentNo(m.agent); if (m.gun !== undefined) { p.gun = gunNo(m.gun); p.finish = finishNo(m.gun, m.finish); } this.pushLobby(); }
      } else if (m.t === 'leave') {
        this.room.links.get(from)?.close('left');
      }
    } else {
      if (m.t === 'lobby') {
        this.state = m.state as LobbyState;
        if (this.state.map !== this.hooks.mapId) { this.hooks.switchMap(this.state.map, this.state.code); return; }
        // it ended, or began again without you, while you were cut off
        // (not on the list at all: the host hasn't got to our join yet)
        const me = this.state.players.find((p) => p.id === this.room.id);
        if (this.client?.started && (!this.state.playing || (me && !me.in))) this.endClient('The match ended while you were away');
        this.hooks.onLobby(this.state);
        this.way();
      } else if (m.t === 'start') {
        const s = m as unknown as StartMsg;
        if (s.map !== this.hooks.mapId) { this.hooks.switchMap(s.map, this.state.code); return; }
        this.client?.close();
        this.client = new ClientSession(this.room, this.sim, this.hooks);
        this.client.start(s);
      } else if (m.t === 'end') {
        this.endClient('The host ended the match');
      }
    }
  }

  /**
   * Host: puts people who came back with a new link into the place they had. Looked at when someone joins and
   * every couple of seconds after, since their old link can seem alive for a while after the app was closed.
   * A name alone counts only on the way in (`joining`): a namesake already waiting here is somebody else.
   */
  private reseat(joining = ''): void {
    const h = this.host, links = this.room.links, live = (id: string) => !!links.get(id)?.heard(2500);
    for (const p of this.state.players.slice(1)) {
      if (!live(p.id)) continue;
      const phone = this.phones.get(p.id) ?? '';
      const mine = h?.guests.get(p.id);
      if (mine) { p.squad = this.sim.actors[mine.actor]?.squad === 0 ? 0 : 1; if (phone) mine.phone = phone; }
      const back = h && !mine && this.state.playing ? h.findDropped(phone, p.id === joining ? p.name : '', live) : null;
      if (back) {
        const old = back.id;
        p.squad = this.sim.actors[back.actor]?.squad === 0 ? 0 : 1;
        h!.rebind(old, p.id, phone);
        this.pushLobby();
        this.sendJson(p.id, makeStart(this.sim, back.actor, this.hooks.mapId, this.name) as unknown as Json);
        links.get(old)?.close('replaced');
      }
      // the same phone's older, silent link: not another player
      if (phone) for (const q of this.state.players.slice(1)) if (q.id !== p.id && this.phones.get(q.id) === phone && !live(q.id)) links.get(q.id)?.close('replaced');
    }
  }

  private endClient(why: string): void {
    if (this.client) { this.client.close(); this.client = null; }
    this.hooks.onLeave(why);
  }

  // ------------------------------------------------------------ host lobby controls

  private pushLobby(): void {
    if (this.role !== 'host') return;
    saveSettings(this.state);
    for (const p of this.state.players) p.in = p.id === 'host' || !!this.host?.guests.has(p.id);
    this.hooks.onLobby(this.state);
    this.broadcastJson({ t: 'lobby', state: this.state });
  }

  set(patch: Partial<Pick<LobbyState, 'kind' | 'size' | 'length' | 'fill' | 'difficulty'>>): void {
    if (this.role !== 'host') return;
    Object.assign(this.state, patch);
    if (patch.kind) settleSides(this.state.players, this.state.kind);
    this.pushLobby();
  }

  /** host: move a player to the other side; guest: ask to move yourself */
  switchSide(id: string): void {
    if (this.role === 'guest') {
      const me = this.state.players.find((p) => p.id === this.room.id);
      this.sendJson(this.room.hostId, { t: 'squad', squad: me && me.squad === 0 ? 1 : 0 });
      return;
    }
    if (switchSide(this.state.players, id, this.state.kind)) this.pushLobby();
  }

  /** you picked another agent while in the room */
  setAgent(agent: number): void {
    this.agent = agent;
    this.present();
  }
  /** you gave your agent another gun or finish to hold in the lobby */
  setHeld(held: Held): void {
    if (held.gun === this.held.gun && held.finish === this.held.finish) return;
    this.held = held;
    this.present();
  }
  private present(): void {
    if (this.role === 'guest') { if (this.linked) this.sendJson(this.room.hostId, { t: 'agent', agent: this.agent, ...this.held }); return; }
    Object.assign(this.state.players[0], { agent: this.agent, ...this.held });
    this.pushLobby();
  }

  /** host: always; guest: while the link to the host is up */
  get linked(): boolean { return !this.closed && (this.role === 'host' || this.room.hostLink()?.state === 'open'); }

  get myId(): string { return this.role === 'host' ? 'host' : this.room.id; }

  /** host: start (or restart) the match with everyone in the lobby */
  start(): void {
    if (this.role !== 'host') return;
    const st = this.state, ffa = st.kind === 'ffa' || st.kind === 'ladder';
    // linked guests, at most a full side each (two in Duel); anyone past that waits in the lobby
    const cap = sideCap(st.kind);
    const taken = [1, 0];
    const guests = st.players.slice(1).filter((p) => {
      if (this.room.links.get(p.id)?.state !== 'open') return false;
      if (ffa) return taken[0]++ < 9;
      const side = p.squad ? 1 : 0;
      return taken[side]++ < cap;
    });
    const humans: HumanSlot[] = guests.map((p) => ({ name: p.name, squad: ffa ? 1 : p.squad, look: agentNo(p.agent) }));
    this.host?.close();
    this.hooks.hostStart({ mode: st.kind, size: ffa ? st.size : sideSize(st.size, taken[0], taken[1], st.kind), length: st.length, fill: st.fill, difficulty: st.difficulty, humans });
    // humans sit right after the host, in this order
    this.host = new HostSession(this.room, this.sim, guests.map((p, k) => ({ id: p.id, name: p.name, actor: 1 + k, phone: this.phones.get(p.id) })));
    this.host.onStandIn = (name, bot) => this.hooks.onStandIn(name, bot);
    st.playing = true;
    this.pushLobby();
    guests.forEach((p, k) => this.sendJson(p.id, makeStart(this.sim, 1 + k, this.hooks.mapId, this.name) as unknown as Json));
  }

  /** host: back to the lobby (the guests' matches end too) */
  stopMatch(): void {
    if (this.role !== 'host') return;
    this.host?.close(); this.host = null;
    this.state.playing = false;
    this.broadcastJson({ t: 'end' });
    this.pushLobby();
  }

  // ------------------------------------------------------------ frame hooks

  preTick(): void { this.host?.preTick(); }
  postTick(cmd: InputCommand): void {
    if (this.host) this.host.postTick();
    else if (this.client) this.client.postTick(cmd);
  }
  beforeRender(now: number): void { this.client?.beforeRender(now); }

  /** ping (ms) per actor index on this phone: guests see their ping to the host on the host's row */
  pings(): Map<number, number> {
    if (this.host) return this.host.pings();
    const m = new Map<number, number>();
    if (this.client?.started) m.set(this.client.hostIndex, this.client.pingMs());
    return m;
  }

  /** guest: how long the host has been silent (ms) */
  get quietMs(): number { return this.client?.started ? this.client.quietMs : 0; }

  /** host: closing the room now would end a match under friends who are playing it */
  get wouldEnd(): boolean { return this.role === 'host' && !!this.host && !this.matchOver() && this.state.players.length > 1; }

  /** is the match over on this phone */
  matchOver(): boolean { return this.sim.match?.phase === Phase.Over; }

  leave(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.role === 'host') this.broadcastJson({ t: 'end' });
    else if (this.room.hostId) this.sendJson(this.room.hostId, { t: 'leave' });
    this.host?.close(); this.client?.close();
    this.host = null; this.client = null;
    // let the goodbye go out before the links close
    setTimeout(() => this.room.close(), 150);
  }
}

/** this phone's own number, made up once: how the host knows a reopened app from a friend with the same name. Not under `aural.`, so a backup doesn't carry it to another phone. */
const PHONE = 'phone.aural';
let madeUp = '';
function phoneId(): string {
  try { const s = localStorage.getItem(PHONE); if (s) return s; } catch { /* private mode */ }
  madeUp ||= makeId();
  try { localStorage.setItem(PHONE, madeUp); } catch { /* private mode: for as long as the page is open */ }
  return madeUp;
}

/** an agent number from another phone: a small whole number or the first agent */
const agentNo = (v: unknown): number => { const n = Math.floor(Number(v)); return n >= 0 && n < 16 ? n : 0; };

const KEY = 'aural.lobby.v1';
function loadSettings(): Partial<LobbyState> | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s) return null;
    return { kind: s.kind, size: s.size, length: s.length ?? 'quick', fill: s.fill, difficulty: s.difficulty };
  } catch { return null; }
}
function saveSettings(s: LobbyState): void {
  try { localStorage.setItem(KEY, JSON.stringify({ kind: s.kind, size: s.size, length: s.length, fill: s.fill, difficulty: s.difficulty })); } catch { /* private mode */ }
}
/** a gun and finish from another phone: ones this version has, or none (-1) and the gun's own look */
const gunNo = (v: unknown): number => { const n = Math.floor(Number(v)); return n >= 0 && n < CATALOG.length ? n : -1; };
const finishNo = (gun: unknown, v: unknown): number => { const g = gunNo(gun), n = Math.floor(Number(v)); return g >= 0 && n >= 0 && n < CATALOG[g].finishes.length ? n : 0; };
