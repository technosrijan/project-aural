import type { Difficulty } from '../sim/bots';
import type { MatchKind } from '../sim/match';
import { Phase } from '../sim/match';
import type { HumanSlot, InputCommand, Sim } from '../sim/sim';
import { Chan, type PeerLink } from './peer';
import { Room } from './room';
import { ClientSession, HostSession, makeStart, type NetHooks, type StartMsg } from './session';
import { makeCode } from './signal';

/**
 * Play with friends: the room, the lobby before a match, and the match session.
 * main.ts holds one of these while you're in a room and calls its tick hooks.
 */

export interface LobbyPlayer { id: string; name: string; squad: number }

export interface LobbyState {
  code: string;
  map: string;
  kind: MatchKind;
  /** players a side (team modes) */
  size: number;
  /** bots fill the empty places */
  fill: boolean;
  difficulty: Difficulty;
  /** the host first */
  players: LobbyPlayer[];
  /** a match is on (someone joining now waits for the next one) */
  playing: boolean;
}

export interface HostStartConfig {
  kind: MatchKind;
  humans: HumanSlot[];
  /** bots on the host's side, and against */
  allies: number;
  enemies: number;
  difficulty: Difficulty;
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
  mapId: string;
}

type Json = { t: string; [k: string]: unknown };

export class NetController {
  host: HostSession | null = null;
  client: ClientSession | null = null;
  state: LobbyState;
  closed = false;
  private room!: Room;

  private constructor(readonly role: 'host' | 'guest', readonly sim: Sim, readonly hooks: NetMainHooks, readonly name: string, code: string) {
    this.state = { code, map: hooks.mapId, kind: 'tdm', size: 3, fill: true, difficulty: 'normal', players: [], playing: false };
  }

  static async host(sim: Sim, hooks: NetMainHooks, name: string, code = makeCode()): Promise<NetController> {
    const c = new NetController('host', sim, hooks, name, code);
    c.state.players = [{ id: 'host', name, squad: 0 }];
    const saved = loadSettings();
    if (saved) Object.assign(c.state, saved);
    await c.open();
    return c;
  }

  static async join(sim: Sim, hooks: NetMainHooks, name: string, code: string): Promise<NetController> {
    const c = new NetController('guest', sim, hooks, name, code);
    await c.open();
    return c;
  }

  private async open(): Promise<void> {
    this.room = await Room.open(this.state.code, this.role, this.name);
    const r = this.room;
    r.onSignalUp = (n) => this.status(n);
    r.onVersionMismatch = () => this.hooks.onStatus('The host has a different version of Aural. Both of you: reopen the app to update.', false);
    r.onLink = (l, name) => this.onLink(l, name);
    r.onLinkClosed = (id, why) => this.onLinkClosed(id, why);
    r.onData = (from, _chan, data) => {
      if (typeof data === 'string') { let m: Json; try { m = JSON.parse(data); } catch { return; } this.onJson(from, m); return; }
      if (this.host) this.host.onData(from, data);
      else if (this.client && from === r.hostId) this.client.onData(data);
    };
    this.status(r.sig.up);
    this.hooks.onLobby(this.state);
  }

  private status(relays: number): void {
    if (this.closed) return;
    if (relays === 0) { this.hooks.onStatus('Reaching the lookup servers… (needs internet for a moment)', false); return; }
    if (this.role === 'host') {
      const n = this.room.links.size;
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
      this.sendJson(l.remoteId, { t: 'join', name: this.name, map: this.hooks.mapId });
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
      this.status(this.room.sig.up);
      if (this.client?.started) this.hooks.onStall(true);
      this.hooks.onStatus(`Lost the host (${why}). Trying again…`, false);
    }
  }

  private onJson(from: string, m: Json): void {
    if (this.role === 'host') {
      if (m.t === 'join') {
        const name = String(m.name ?? 'Player').slice(0, 16) || 'Player';
        let p = this.state.players.find((x) => x.id === from);
        if (!p) {
          // put them on the smaller side
          const a = this.state.players.filter((x) => x.squad === 0).length, b = this.state.players.length - a;
          p = { id: from, name, squad: a > b ? 1 : 0 };
          this.state.players.push(p);
        }
        // back after dropping out of the match in progress: straight into their old place
        const back = this.host?.findDropped(name, (id) => id !== from && this.room.links.get(id)?.state === 'open');
        if (back && back.id !== from && this.state.playing) {
          p.squad = this.sim.actors[back.actor]?.squad === 0 ? 0 : 1;
          this.host!.rebind(back.id, from);
          this.sendJson(from, makeStart(this.sim, back.actor, this.hooks.mapId, this.name) as unknown as Json);
        }
        this.pushLobby();
      } else if (m.t === 'squad') {
        const p = this.state.players.find((x) => x.id === from);
        if (p && !this.state.playing) { p.squad = m.squad ? 1 : 0; this.pushLobby(); }
      } else if (m.t === 'leave') {
        this.room.links.get(from)?.close('left');
      }
    } else {
      if (m.t === 'lobby') {
        this.state = m.state as LobbyState;
        if (this.state.map !== this.hooks.mapId) { this.hooks.switchMap(this.state.map, this.state.code); return; }
        this.hooks.onLobby(this.state);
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

  private endClient(why: string): void {
    if (this.client) { this.client.close(); this.client = null; }
    this.hooks.onLeave(why);
  }

  // ------------------------------------------------------------ host lobby controls

  private pushLobby(): void {
    if (this.role !== 'host') return;
    saveSettings(this.state);
    this.hooks.onLobby(this.state);
    this.broadcastJson({ t: 'lobby', state: this.state });
  }

  set(patch: Partial<Pick<LobbyState, 'kind' | 'size' | 'fill' | 'difficulty'>>): void {
    if (this.role !== 'host') return;
    Object.assign(this.state, patch);
    this.pushLobby();
  }

  /** host: move a player to the other side; guest: ask to move yourself */
  switchSide(id: string): void {
    if (this.role === 'guest') {
      const me = this.state.players.find((p) => p.id === this.room.id);
      this.sendJson(this.room.hostId, { t: 'squad', squad: me && me.squad === 0 ? 1 : 0 });
      return;
    }
    const p = this.state.players.find((x) => x.id === id);
    if (p) { p.squad = p.squad ? 0 : 1; this.pushLobby(); }
  }

  get myId(): string { return this.role === 'host' ? 'host' : this.room.id; }

  /** host: start (or restart) the match with everyone in the lobby */
  start(): void {
    if (this.role !== 'host') return;
    const st = this.state, ffa = st.kind === 'ffa';
    const guests = st.players.slice(1).filter((p) => this.room.links.get(p.id)?.state === 'open');
    const humans: HumanSlot[] = guests.map((p) => ({ name: p.name, squad: ffa ? 1 : p.squad }));
    const mine = ffa ? 0 : 1 + guests.filter((p) => p.squad === 0).length;
    const theirs = ffa ? 0 : guests.filter((p) => p.squad === 1).length;
    const size = Math.max(1, Math.min(5, st.size));
    const allies = ffa || !st.fill ? 0 : Math.max(0, size - mine);
    const enemies = ffa ? (st.fill ? Math.max(0, 8 - guests.length) : 0) : st.fill ? Math.max(0, size - theirs) : 0;
    this.host?.close();
    this.hooks.hostStart({ kind: st.kind, humans, allies, enemies, difficulty: st.difficulty });
    // humans sit right after the host, in this order
    this.host = new HostSession(this.room, this.sim, guests.map((p, k) => ({ id: p.id, name: p.name, actor: 1 + k })));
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

const KEY = 'aural.lobby.v1';
function loadSettings(): Partial<LobbyState> | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s) return null;
    return { kind: s.kind, size: s.size, fill: s.fill, difficulty: s.difficulty };
  } catch { return null; }
}
function saveSettings(s: LobbyState): void {
  try { localStorage.setItem(KEY, JSON.stringify({ kind: s.kind, size: s.size, fill: s.fill, difficulty: s.difficulty })); } catch { /* private mode */ }
}
