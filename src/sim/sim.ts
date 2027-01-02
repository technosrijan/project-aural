import { Vector3 } from 'three';
import { CollisionWorld } from './collision';
import { MAP, type MapDef } from './map';
import type { Tuning } from '../config/tuning';
import {
  BTN_ABILITY, BTN_ACT, BTN_ADS, BTN_FIRE, BTN_RELOAD, BTN_SWAP, PlayerState, TICK_DT, TICK_RATE, eyePos,
  CommandRing, PLAYER_HEIGHT, PLAYER_RADIUS, eyeHeight, makeCommand, moveActor, type InputCommand,
} from './core';
import { BODY, rayBody, Zone } from './body';
import { CATALOG, GUN_IDS } from '../arsenal/catalog';
import { GUN_KEYS, Gun, Slot, WeaponState, adsWeight, falloff, spreadFor, type WeaponDef } from './weapons';
import { NavGraph } from './nav';
import { BotBrain, Duty, SKILLS, type Difficulty } from './bots';
import { Rng } from './rng';
import { SMOKE_DEFAULTS, Smokes, smokeTarget } from './smoke';
import { Drops } from './drops';
import {
  CARD_PICK, ChargeState, EndReason, gunOf, Loadout, Match, Phase, READY, RULES_DEFAULTS, CREDIT_CAP, SHIELD_ABSORB, applyBuy, botBuy, hasCharge, isFfaKind, isGunItem, isRoundMode,
  type Item, type MatchKind, type MatchRules,
} from './match';

import { DUEL_CARDS, DUEL_PAD, LOADOUT_CARDS, ladderGuns } from './modes';

export * from './core';

/** run speed multiplier and wall penetration per gun id (arsenal/catalog.ts) */
const GUN_MOBILITY = CATALOG.map((g) => g.mobility);
const GUN_PEN = CATALOG.map((g) => g.pen);
/** thickest cover (m) each penetration level shoots through, and what's left of the damage at that thickness */
const PEN_DEPTH = [0, 0.3, 0.65, 1.25];
const PEN_KEEP = 0.45;
const penO = new Vector3();
/** how many ticks back positions are kept, for checking shots against what the shooter saw */
const HIST = 32, HIST_ACTORS = 16, HIST_F = 6;
/** the furthest back a shot is checked (ticks, a quarter second): keeps very laggy shots fair */
const MAX_REWIND = 24;
const past = new Float32Array(HIST_F);
const DEG = Math.PI / 180;
/** team deathmatch: an enemy closer than this (metres) to your spawn moves you elsewhere */
const TDM_SAFE = 16;
/** room between two agents (m, centre to centre): shoulders never go into each other */
export const AGENT_GAP = 0.8;
/** the most two agents are moved apart in one tick (m): enough to stop two people sprinting at each other */
const PART_MAX = 0.13;
const partP = new Vector3(), partS = new Vector3();
/** guns bots pick from when they change between lives in deathmatch modes (the last is a one-shot scope: not on Easy) */
const DM_BOT_GUNS = [Gun.Rifle, Gun.Rifle, Gun.Smg, Gun.Shotgun, Gun.Sniper];

export const enum Team { Attack = 0, Defend = 1 }

/** Takes the part of an agent's speed that goes into its neighbour out; (dx, dz) points away from the neighbour. */
function slideOff(a: Actor, dx: number, dz: number): void {
  const v = a.s.vel, into = v.x * dx + v.z * dz;
  if (into < 0) { v.x -= dx * into; v.z -= dz * into; }
}

/** callsigns for your squad and for the other side, so the feed and scoreboard read like a real lobby */
export const ALLY_NAMES = ['Juno', 'Rook', 'Mako', 'Sable'];
export const FOE_NAMES = ['Nyx', 'Flint', 'Echo', 'Vale', 'Dax', 'Kestrel', 'Onyx', 'Pike', 'Rhee'];

/** One character in the world: the player (index 0) or a bot. */
export class Actor {
  readonly s = new PlayerState();
  readonly w = new WeaponState();
  /** the bot's own command for this tick (unused for the player) */
  readonly cmd: InputCommand = makeCommand();
  /** the agent a person picked (-1: a bot, drawn as whoever the match gives it) */
  look = -1;
  hp = 100;
  alive = true;
  respawnAt = 0;
  diedAt = -999;
  kills = 0;
  /** kills with a headshot */
  heads = 0;
  deaths = 0;
  godMode = false;
  ads = false;
  /** ticks held aimed in a row (a scope settles over its first few) */
  adsTicks = 0;
  /** weapon buttons last tick, for press edges */
  prevBtn = 0;
  lastShotTick = -999;
  lastHitTick = -999;
  lastHitBy = -1;
  brain: BotBrain | null = null;
  /** money, shield and smoke charges */
  readonly load = new Loadout();
  /** holding the smoke ready to throw (gun put away) */
  abilityOut = false;
  /** seconds until the gun is back after a throw */
  abilityBusy = 0;
  /** practice only: seconds until the next free smoke charge */
  smokeRecharge = 0;
  /** tick until which spawn protection holds (deathmatch modes): no damage taken */
  guardUntil = 0;
  /** deathmatch modes: the primary to come back with, -1 keep the current one */
  nextGun = -1;
  /** Gun Ladder: the rung you're on and kills on it so far */
  ladderStep = 0; ladderKills = 0;
  /** Retake: the loadout card picked this round (0 or 1) */
  card = 0;
  /** where this actor came in this round: Retake keeps you near it until the round goes live */
  holdX = 0; holdZ = 0;
  /** planting or defusing this tick: can't move or shoot */
  acting = false;
  /** where it last stood on the ground: a fall out of the map leaves its body (and anything it drops) here */
  readonly safe = new Vector3();
  /** a person on another phone (multiplayer): plays `cmd`, which the host fills from their input each tick */
  remote = false;
  /** this place in the match is a person's, also while a bot plays it for them (multiplayer host) */
  seat = false;
  /** buy phase: said they're done buying */
  ready = false;
  /**
   * What was on this person's screen when they gave the command being played, as sim time in ticks
   * (NaN: check their shots against the present). seenAt: when they saw everyone else;
   * selfAt: when they saw their own position.
   */
  seenAt = NaN;
  selfAt = NaN;
  /** multiplayer host: this person's next input hasn't arrived, so they wait a tick (it plays when it comes) */
  skip = false;
  /** multiplayer host: an extra, older command to play first this tick (working off a backlog) */
  pre: InputCommand | null = null;
  /** alive when this tick's shots began: two people who shoot each other on the same tick both hit */
  armed = false;
  /**
   * team is the side played this round (attack or defend; Strike swaps it at half);
   * squad is who you're with for the whole match (0 yours, 1 theirs; in free-for-all
   * every bot is its own squad). Anyone in another squad is an enemy.
   */
  constructor(readonly index: number, public team: Team, readonly name: string, public squad = index === 0 ? 0 : 1) {}
}

export const enum Ev {
  Shot = 1, Reload = 2, Swap = 3, Dry = 4, Kill = 5, Respawn = 6,
  /** match phase changed: zone = new Phase, target = round winner (-1 none), slot = reason */
  Phase = 7,
  /** smoke thrown: target = smoke slot */
  Cast = 8,
  /** smoke landed and blooms: target = smoke slot */
  Land = 9,
  /** buy or sell: slot = item, flags EVF_SELL on a sell */
  Buy = 10,
  /** smoke readied or put away: flags 1 when readied */
  Ability = 11,
  /** charge: zone = new ChargeState (or 9 picked up, 10 plant started, 11 defuse started), target = site */
  Charge = 12,
  /** Strike: sides swapped at half */
  Sides = 13,
  /** a gun or ammo taken off the floor: target = drop slot, slot = gun, flags PICK_AMMO / PICK_SWAP */
  Pickup = 14,
  /** switched to the other gun because the one in hand ran out of ammo: slot = new gun */
  OutOfAmmo = 15,
}
/** Ev.Charge: your bots settled on a site (target), because you headed there or waited */
export const SQUAD_PLAN = 12;
/** Ev.Pickup: only the spare ammo was taken; the gun in hand was swapped for the one on the floor */
export const PICK_AMMO = 1, PICK_SWAP = 2;
export const EVF_KILL = 1, EVF_WORLD = 2, EVF_HEAD = 4, EVF_SHIELD = 8, EVF_SELL = 16;
/** a shotgun's second and later pellets: draw the tracer and hit, skip the sound and kick */
export const EVF_PELLET = 32;
/** multiplayer: the host confirming what your own (already drawn) shot hit: show the hit, not the shot */
export const EVF_CONFIRM = 64;
/** target ids at or above this are range dummies (id - DUMMY_BASE) */
export const DUMMY_BASE = 100;

/**
 * Everything that happened in the sim, as a ring of plain arrays. The renderer,
 * HUD and audio read new entries after each frame's ticks, so a shot's tracer,
 * hit marker and sound show on the frame it was fired.
 */
export class SimEvents {
  readonly cap = 512;
  written = 0;
  readonly type = new Uint8Array(this.cap);
  readonly actor = new Int8Array(this.cap);
  readonly target = new Int16Array(this.cap);
  readonly zone = new Uint8Array(this.cap);
  readonly dmg = new Int16Array(this.cap);
  readonly flags = new Uint8Array(this.cap);
  readonly slot = new Uint8Array(this.cap);
  /** origin, end point and surface normal, 9 floats per event */
  readonly v = new Float32Array(this.cap * 9);
  push(type: Ev, actor: number): number {
    const i = this.written % this.cap;
    this.written++;
    this.type[i] = type; this.actor[i] = actor; this.target[i] = -1; this.zone[i] = 0;
    this.dmg[i] = 0; this.flags[i] = 0; this.slot[i] = 0;
    return i;
  }
}

export interface TraceHit {
  /** 0 nothing, 1 world, 2 actor, 3 dummy */
  kind: number;
  index: number;
  zone: Zone;
  dist: number;
  readonly point: Vector3;
  readonly normal: Vector3;
}

// scratch
const zoneOut = new Uint8Array(1);
const smokeEye = new Vector3();
const sOrigin = new Vector3();
const sDir = new Vector3();
const losO = new Vector3();
const losD = new Vector3();
const smokeAt = new Vector3();

export type Mode = 'practice' | 'match';

/** A person on another phone in a multiplayer match. squad 0 plays with the host, 1 against. */
export interface HumanSlot { name: string; squad: number; look?: number; primary?: Gun }

export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly nav: NavGraph;
  readonly actors: Actor[] = [];
  readonly player: PlayerState;
  readonly commands = new CommandRing();
  readonly events = new SimEvents();
  readonly rng: Rng;
  readonly map: MapDef;
  readonly dummyCount: number;
  /** current and previous dummy x/z (y is 0); interpolated at render time */
  readonly dummyPos: Float32Array;
  readonly dummyPrev: Float32Array;
  readonly hit: TraceHit = { kind: 0, index: -1, zone: Zone.None, dist: Infinity, point: new Vector3(), normal: new Vector3() };
  readonly tuning: Tuning;
  readonly smokes = new Smokes(SMOKE_DEFAULTS);
  /** guns on the floor (Strike) */
  readonly drops = new Drops();
  mode: Mode = 'practice';
  match: Match | null = null;
  /**
   * Multiplayer. 'client': this phone shows a match run on the host: it predicts only its own
   * movement and gun (actor 0), deals no damage and runs no bots or rounds; everything else
   * comes from the host. null: the normal local game (also the host).
   */
  net: 'client' | null = null;
  /** where everyone was on recent ticks: feet x y z, crouch, head lean x z */
  private readonly hist = new Float32Array(HIST * HIST_ACTORS * HIST_F);
  private readonly histTick = new Int32Array(HIST).fill(-1);
  /** the run speed your own gun allowed on recent ticks, so replays after a correction match */
  private readonly mulAt = new Float32Array(128).fill(1);
  /** matches with friends run on the game's own gun and movement numbers, whatever this phone's settings say */
  private standard = false;
  private stdMove: Tuning['movement'] | null = null;
  private botCount = -1;
  private botDifficulty: Difficulty = 'normal';
  private defs: WeaponDef[];

  constructor(tuning: Tuning, world?: CollisionWorld, seed = 1, map: MapDef = MAP) {
    this.tuning = tuning;
    this.map = map;
    this.world = world ?? new CollisionWorld(map.boxes);
    this.rng = new Rng(seed);
    this.nav = new NavGraph(this.world, map.navNodes, map.navEdges);
    this.dummyCount = map.dummies.length;
    this.dummyPos = new Float32Array(this.dummyCount * 2);
    this.dummyPrev = new Float32Array(this.dummyCount * 2);
    this.defs = GUN_KEYS.map((k) => tuning.weapons[k] as WeaponDef);
    const pl = new Actor(0, Team.Attack, 'You');
    this.actors.push(pl);
    this.player = pl.s;
    pl.w.refill(this.defs);
    this.respawn();
    this.syncBots();
    this.updateDummies();
    this.dummyPrev.set(this.dummyPos);
  }

  get you(): Actor { return this.actors[0]; }

  /** The movement numbers in force. */
  get move(): Tuning['movement'] { return this.standard && this.stdMove ? this.stdMove : this.tuning.movement; }
  /** Same guns and movement for everyone (matches with friends), or back to this phone's own. */
  setStandard(on: boolean, move?: Tuning['movement']): void {
    this.standard = on;
    if (move) this.stdMove = move;
    this.defs = on ? CATALOG.map((g) => g.stats) : GUN_KEYS.map((k) => this.tuning.weapons[k] as WeaponDef);
  }

  /** Remembers where everyone stands at the end of this tick. */
  private record(): void {
    const s = this.tick % HIST, n = Math.min(this.actors.length, HIST_ACTORS);
    this.histTick[s] = this.tick;
    for (let i = 0; i < n; i++) {
      const p = this.actors[i].s, o = (s * HIST_ACTORS + i) * HIST_F, h = this.hist;
      h[o] = p.pos.x; h[o + 1] = p.pos.y; h[o + 2] = p.pos.z; h[o + 3] = p.crouch;
      h[o + 4] = Math.cos(p.yaw) * p.leanOff; h[o + 5] = -Math.sin(p.yaw) * p.leanOff;
    }
  }

  /** Where actor i was at sim time t (ticks, may fall between two): writes `past`. False if not known. */
  private at(i: number, t: number): boolean {
    if (!(t === t) || i >= HIST_ACTORS) return false;
    t = Math.max(this.tick - MAX_REWIND, Math.min(this.tick - 1, t));
    const t0 = Math.floor(t), f = t - t0, s0 = t0 % HIST, s1 = (t0 + 1) % HIST;
    if (t0 < 0 || this.histTick[s0] !== t0) return false;
    const h = this.hist, o0 = (s0 * HIST_ACTORS + i) * HIST_F, o1 = (s1 * HIST_ACTORS + i) * HIST_F;
    // the newer end may be this very tick, not recorded yet, or past a respawn: then use the older one
    const blend = f > 0 && this.histTick[s1] === t0 + 1 && Math.abs(h[o1] - h[o0]) + Math.abs(h[o1 + 2] - h[o0 + 2]) < 3;
    for (let k = 0; k < HIST_F; k++) past[k] = blend ? h[o0 + k] + (h[o1 + k] - h[o0 + k]) * f : h[o0 + k];
    return true;
  }

  /**
   * Spare ammo never runs out: practice, team deathmatch and free-for-all, where the
   * fight never stops for a new round. The round modes (Strike, Retake, Duel) count every bullet.
   */
  get bottomless(): boolean { return !this.match || !isRoundMode(this.match.kind); }

  /** Puts the player back at attacker spawn, alive and reloaded. */
  respawn(): void { this.respawnActor(this.actors[0]); }

  /** Makes the bot roster match tuning.bots (count and difficulty). Only allocates when it changes. */
  syncBots(): void {
    if (this.match) return; // a match keeps the roster it started with
    const b = this.tuning.bots;
    this.roster(b.count, b.difficulty);
  }

  /** Do bots pick scoped guns themselves? Not on Easy: nobody learning the game should drop to one shot from across the map. */
  get botsScope(): boolean { return this.botDifficulty !== 'easy'; }

  /** Enemies: anyone in another squad. */
  foes(a: Actor, b: Actor): boolean { return a.squad !== b.squad; }

  /**
   * Builds the bots: `allies` on your squad, then `n` enemies. ffa: every enemy is
   * its own squad. Enemies defend and you attack, until a Strike match swaps sides.
   */
  private roster(n: number, difficulty: Difficulty, force = false, allies = 0, ffa = false, humans: readonly HumanSlot[] = []): void {
    const count = Math.max(0, Math.min(ffa ? 9 : 5, Math.round(n)));
    const nAllies = ffa ? 0 : Math.max(0, Math.min(4, Math.round(allies)));
    if (!force && count === this.botCount && difficulty === this.botDifficulty && nAllies === 0) return;
    this.botCount = count; this.botDifficulty = difficulty;
    this.actors.length = 1;
    const you = this.actors[0];
    you.team = Team.Attack; you.squad = 0;
    // people on other phones come right after you, then the bots
    for (const h of humans) {
      const idx = this.actors.length;
      const sq = ffa ? idx : h.squad ? 1 : 0;
      const a = new Actor(idx, sq === 0 || ffa ? Team.Attack : Team.Defend, h.name, sq);
      if (ffa) a.team = Team.Defend;
      a.remote = a.seat = true; a.look = h.look ?? -1;
      this.actors.push(a);
    }
    const skill = SKILLS[difficulty] ?? SKILLS.normal;
    for (let i = 0; i < nAllies; i++) {
      const a = new Actor(this.actors.length, Team.Attack, ALLY_NAMES[i % ALLY_NAMES.length], 0);
      a.brain = new BotBrain(skill, 0);
      this.actors.push(a);
    }
    for (let i = 0; i < count; i++) {
      const idx = this.actors.length;
      const a = new Actor(idx, Team.Defend, FOE_NAMES[i % FOE_NAMES.length], ffa ? idx : 1);
      a.brain = new BotBrain(skill, 0);
      this.actors.push(a);
    }
    this.assignPosts();
    for (let i = 1; i < this.actors.length; i++) this.respawnActor(this.actors[i]);
  }

  /** Gives every defending bot a post to hold (shuffled, so each round sets up differently). */
  private assignPosts(): void {
    const posts = this.nav.posts.slice();
    for (let i = posts.length - 1; i > 0; i--) { const j = this.rng.int(i + 1); const t = posts[i]; posts[i] = posts[j]; posts[j] = t; }
    // deal them out site by site, so a squad never leaves one side of the map empty by chance
    const near = [posts.filter((n) => this.nearSite(this.nav.x[n], this.nav.z[n]) === 0), posts.filter((n) => this.nearSite(this.nav.x[n], this.nav.z[n]) === 1)];
    const lead = this.rng.int(2);
    posts.length = 0;
    for (let i = 0; near[0].length || near[1].length; i++) { const q = near[(i + lead) % 2].length ? near[(i + lead) % 2] : near[(i + lead + 1) % 2]; posts.push(q.shift()!); }
    let k = 0;
    const kind = this.match?.kind;
    for (const a of this.actors) {
      const b = a.brain;
      if (!b) continue;
      b.roam = kind === 'tdm' || kind === 'ffa' || kind === 'ladder' || kind === 'duel';
      b.attacking = !b.roam && a.team === Team.Attack;
      b.act = false;
      if (kind === 'duel' && this.arenaNodes.length) b.post = this.arenaNodes[this.rng.int(this.arenaNodes.length)];
      else if (b.attacking) b.post = this.nav.nearest(this.map.attackerSpawn.x, 0, this.map.attackerSpawn.z);
      else b.post = posts.length ? posts[k++ % posts.length] : 0;
    }
  }

  /**
   * Multiplayer host: a person's phone went quiet. A bot of the match's own difficulty carries on from
   * where they stand, with their gun and their money, until handBack().
   */
  standIn(a: Actor): void {
    const mt = this.match;
    if (a.brain || !mt) return;
    const nav = this.nav, p = a.s.pos, kind = mt.kind, c = a.cmd;
    const b = new BotBrain(SKILLS[this.botDifficulty] ?? SKILLS.normal, nav.nearest(p.x, p.y, p.z));
    b.roam = isFfaKind(kind) || kind === 'tdm' || kind === 'duel';
    b.attacking = !b.roam && a.team === Team.Attack;
    if (kind === 'duel' && this.arenaNodes.length) b.post = this.arenaNodes[this.rng.int(this.arenaNodes.length)];
    else if (!b.roam && !b.attacking && nav.posts.length) {
      let d = Infinity;
      for (const n of nav.posts) { const e = Math.hypot(nav.x[n] - p.x, nav.z[n] - p.z); if (e < d) { d = e; b.post = n; } }
    }
    a.remote = false; a.skip = false; a.pre = null; a.seenAt = a.selfAt = NaN;
    c.moveX = c.moveY = 0; c.buttons = 0; c.buy = 0; c.yaw = a.s.yaw; c.pitch = a.s.pitch;
    a.brain = b;
    if (!a.alive) return; // it starts afresh when they respawn
    b.reset(this, a);
    if (kind === 'strike' && mt.phase === Phase.Buy) botBuy(this, a);
  }

  /** Multiplayer host: they're back. Their character is theirs again, wherever the bot has taken it. */
  handBack(a: Actor): void {
    if (!a.brain) return;
    const c = a.cmd;
    a.brain = null; a.remote = true; a.ready = false; a.prevBtn = 0;
    // the gun up and ready, as their own phone takes it to be
    a.w.reloadT = 0; a.w.equipT = 0;
    c.moveX = c.moveY = 0; c.buttons = 0; c.buy = 0;
  }

  /** How many actors before `a` play the same side: spreads a team along its spawn. */
  private rank(a: Actor): number {
    let k = 0;
    for (let i = 0; i < a.index; i++) if (this.actors[i].team === a.team) k++;
    return k;
  }

  respawnActor(a: Actor): void {
    const p = a.s;
    const kind = this.match?.kind;
    if (kind === 'ffa' || kind === 'ladder') {
      this.ffaSpawn(a);
    } else if (kind === 'retake' && a.team === Team.Attack) {
      this.guardSpawn(a);
    } else if (kind === 'duel') {
      this.duelSpawn(a);
    } else if (a.team === Team.Attack) {
      const sp = this.map.attackerSpawn, R = this.map.spawnRoom;
      // a loose wedge: you at the point, the squad fanned out behind
      const k = this.rank(a), off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2.2;
      const back = Math.ceil(k / 2) * 1.4 * (sp.yaw === 0 ? 1 : -1);
      p.pos.set(Math.max(R.x0 + 0.6, Math.min(R.x1 - 0.6, sp.x + off)), sp.y, Math.max(R.z0 + 0.6, Math.min(R.z1 - 0.6, sp.z + back)));
      p.yaw = sp.yaw;
    } else {
      // defender spawn, spread along the back so bots don't stack
      const k = this.rank(a) % 5;
      const ds = this.map.defenderSpawn;
      // (a few tries, so nobody comes in touching a wall or a stall)
      for (let tries = 0; tries < 10; tries++) {
        p.pos.set(ds.x0 + k * ds.dx + this.rng.range(-0.5, 0.5), 0.1, ds.z + this.rng.range(-1, 1));
        if (!this.world.overlapsCapsule(p.pos, PLAYER_RADIUS, PLAYER_HEIGHT)) break;
      }
      p.yaw = 0;
    }
    if (kind === 'tdm') this.tdmSpawn(a);
    this.clearSpot(a);
    a.holdX = p.pos.x; a.holdZ = p.pos.z;
    if (kind === 'tdm' || kind === 'ffa') {
      // bots change guns now and then; you come back with what you picked
      if (a.brain && !a.seat && this.rng.int(3) === 0) a.nextGun = DM_BOT_GUNS[this.rng.int(DM_BOT_GUNS.length - (this.botsScope ? 0 : 1))];
      if (a.nextGun >= 0) a.w.gun[0] = a.nextGun;
    }
    p.prevPos.copy(p.pos);
    p.prevYaw = p.yaw;
    a.safe.copy(p.pos);
    p.vel.set(0, 0, 0);
    p.pitch = 0;
    p.grounded = false;
    p.sprinting = false;
    a.hp = 100;
    a.alive = true;
    a.acting = false;
    a.w.refill(this.defs);
    a.prevBtn = 0;
    a.abilityOut = false; a.abilityBusy = 0;
    if (!this.match) { a.load.smokes = 2; a.load.shield = 0; }
    if (kind === 'ladder') this.setLadderGun(a);
    a.guardUntil = kind === 'tdm' || kind === 'ffa' || kind === 'ladder' ? this.tick + 2 * TICK_RATE : 0;
    if (a.brain) a.brain.reset(this, a);
    this.events.push(Ev.Respawn, a.index);
  }

  /**
   * Team deathmatch: the team spawn, unless an enemy is close to it. Then a spot on
   * your own half of the map, of a dozen and a half tried, furthest from any enemy.
   */
  private tdmSpawn(a: Actor): void {
    const p = a.s, nav = this.nav, n = nav.x.length;
    const foeDist = (x: number, z: number): number => {
      let d = 1e9;
      for (const o of this.actors) if (o.alive && this.foes(a, o)) d = Math.min(d, Math.hypot(o.s.pos.x - x, o.s.pos.z - z));
      return d;
    };
    if (foeDist(p.pos.x, p.pos.z) >= TDM_SAFE && !this.watched(a, p.pos.x, p.pos.y, p.pos.z)) return;
    const as = this.map.attackerSpawn, ds = this.map.defenderSpawn;
    const ownX = a.team === Team.Attack ? as.x : ds.x0 + 2 * ds.dx, ownZ = a.team === Team.Attack ? as.z : ds.z;
    const othX = a.team === Team.Attack ? ds.x0 + 2 * ds.dx : as.x, othZ = a.team === Team.Attack ? ds.z : as.z;
    let best = -1, bestD = foeDist(p.pos.x, p.pos.z) - (this.watched(a, p.pos.x, p.pos.y, p.pos.z) ? 60 : 0);
    for (let k = 0; k < 18; k++) {
      const i = this.rng.int(n);
      if (nav.y[i] > 0.6) continue;
      if (Math.hypot(nav.x[i] - ownX, nav.z[i] - ownZ) > Math.hypot(nav.x[i] - othX, nav.z[i] - othZ)) continue;
      const d = foeDist(nav.x[i], nav.z[i]) - (this.watched(a, nav.x[i], nav.y[i], nav.z[i]) ? 60 : 0);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best < 0) return;
    p.pos.set(nav.x[best], nav.y[best] + 0.1, nav.z[best]);
    // face the enemy half
    p.yaw = Math.atan2(nav.x[best] - othX, nav.z[best] - othZ);
  }

  /** Someone alive stands where `a` is about to: moves it to the nearest free spot beside them. */
  clearSpot(a: Actor): void {
    const p = a.s.pos;
    const taken = (x: number, z: number): boolean => {
      for (const o of this.actors) if (o !== a && o.alive && Math.abs(o.s.pos.y - p.y) < 1.5 && Math.hypot(o.s.pos.x - x, o.s.pos.z - z) < 1.1) return true;
      return false;
    };
    if (!taken(p.x, p.z)) return;
    for (let r = 1.2; r < 5; r += 1.2) {
      for (let k = 0; k < 8; k++) {
        const an = (k + a.index) * Math.PI / 4, x = p.x + Math.sin(an) * r, z = p.z + Math.cos(an) * r;
        if (taken(x, z) || !this.lineClear(p.x, p.y + 0.9, p.z, x, p.y + 0.9, z)) continue;
        partP.set(x, p.y + 0.1, z);
        if (this.world.overlapsCapsule(partP, PLAYER_RADIUS, PLAYER_HEIGHT)) continue;
        // ground under it, at about the same height
        losO.set(x, p.y + 0.6, z); losD.set(0, -1, 0);
        if (this.world.raycast(losO, losD, 1.1) >= 1.1) continue;
        p.x = x; p.z = z;
        return;
      }
    }
  }

  /**
   * Agents keep their own space: any two closer than AGENT_GAP are moved apart. Bots give way to people,
   * so a teammate never blocks you; between equals, the one walking in gives way most. Nobody is moved
   * through a wall or off an edge: what one can't give, the other does.
   */
  private keepApart(): void {
    const A = this.actors;
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      for (let i = 1; i < A.length; i++) {
        const a = A[i];
        if (!a.alive) continue;
        for (let j = 0; j < i; j++) {
          const b = A[j];
          if (!b.alive) continue;
          let dx = a.s.pos.x - b.s.pos.x, dz = a.s.pos.z - b.s.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= AGENT_GAP * AGENT_GAP || Math.abs(a.s.pos.y - b.s.pos.y) > PLAYER_HEIGHT - 0.2) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-3) { dx = Math.sin(i * 2.4 + j); dz = Math.cos(i * 2.4 + j); } else { dx /= d; dz /= d; }
          const gap = Math.min(AGENT_GAP - d, PART_MAX);
          if (gap < 1e-4) continue;
          any = true;
          const share = this.yieldShare(a, b, dx, dz);
          let left = gap - this.shift(a, dx, dz, gap * share);
          left -= this.shift(b, -dx, -dz, left);
          if (left > 1e-3 && share < 1) this.shift(a, dx, dz, left);
          // nobody keeps running into the other: legs and speed match what really happens
          if (a.brain || !b.brain) slideOff(a, dx, dz);
          if (b.brain || !a.brain) slideOff(b, -dx, -dz);
        }
      }
      if (!any) break;
    }
  }

  /**
   * Multiplayer client: the host keeps everyone apart, bots out of your way and friends about half each.
   * Doing your part of it here too means bumping into a friend answers at once and is never corrected after.
   */
  private makeRoom(a: Actor): void {
    for (const o of this.actors) {
      if (o === a || !o.alive || !o.remote) continue;
      let dx = a.s.pos.x - o.s.pos.x, dz = a.s.pos.z - o.s.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= AGENT_GAP || d < 1e-3 || Math.abs(a.s.pos.y - o.s.pos.y) > PLAYER_HEIGHT - 0.2) continue;
      dx /= d; dz /= d;
      this.shift(a, dx, dz, Math.min(AGENT_GAP - d, PART_MAX) * this.yieldShare(a, o, dx, dz));
      slideOff(a, dx, dz);
    }
  }

  /** How much of the room `a` gives (0..1) when it's too close to `b`; (dx, dz) points from b to a. */
  private yieldShare(a: Actor, b: Actor, dx: number, dz: number): number {
    if (a.acting !== b.acting) return a.acting ? 0 : 1;
    if (!a.brain !== !b.brain) return a.brain ? 1 : 0;
    if (a.brain && b.brain) { const ya = a.brain.yielding(this.tick), yb = b.brain.yielding(this.tick); if (ya !== yb) return ya ? 1 : 0; }
    const ga = Math.max(0, -(a.s.vel.x * dx + a.s.vel.z * dz)), gb = Math.max(0, b.s.vel.x * dx + b.s.vel.z * dz);
    return ga + gb < 0.05 ? 0.5 : Math.max(0.3, Math.min(0.7, ga / (ga + gb)));
  }

  /** Moves one agent up to `by` metres along (dx, dz), sliding on walls, never off an edge. Returns how far it got. */
  private shift(a: Actor, dx: number, dz: number, by: number): number {
    if (by < 1e-4) return 0;
    const p = a.s, m = this.move, w = this.world, cos = Math.cos(m.maxSlopeDeg * DEG);
    partP.set(p.pos.x + dx * by, p.pos.y, p.pos.z + dz * by);
    w.resolveCapsule(partP, PLAYER_RADIUS, PLAYER_HEIGHT, cos, p.grounded ? m.stepHeight : 0);
    if (p.grounded && !w.groundContact) {
      partS.copy(partP); partS.y -= m.stepHeight;
      w.resolveCapsule(partS, PLAYER_RADIUS, PLAYER_HEIGHT, cos);
      if (!w.groundContact) return 0;
      partP.copy(partS);
    }
    const got = (partP.x - p.pos.x) * dx + (partP.z - p.pos.z) * dz;
    if (got <= 0 || w.overlapsCapsule(partP, PLAYER_RADIUS - 0.03, PLAYER_HEIGHT)) return 0;
    p.pos.copy(partP);
    const mt = this.match;
    if (mt && mt.phase === Phase.Buy) this.keepInSpawn(a);
    else if (mt && mt.kind === 'duel') this.keepInArena(a, mt);
    return got;
  }

  /** Is a living enemy within 55 m of this spot, with nothing between them and someone standing there? */
  private watched(a: Actor, x: number, y: number, z: number): boolean {
    for (const o of this.actors) {
      if (o === a || !o.alive || !this.foes(a, o)) continue;
      if (Math.hypot(o.s.pos.x - x, o.s.pos.z - z) < 55 && this.lineClear(x, y + 1.5, z, o.s.pos.x, o.s.pos.y + 1.5, o.s.pos.z)) return true;
    }
    return false;
  }

  /** Free-for-all: the spot, of a dozen tried, furthest from anyone alive. */
  private ffaSpawn(a: Actor): void {
    const nav = this.nav, n = nav.x.length, p = a.s;
    let best = 0, bestD = -1e9;
    for (let k = 0; k < 14; k++) {
      const i = this.rng.int(n);
      if (nav.y[i] > 0.6) continue;
      let dmin = 1e9;
      for (const o of this.actors) if (o !== a && o.alive) dmin = Math.min(dmin, Math.hypot(o.s.pos.x - nav.x[i], o.s.pos.z - nav.z[i]));
      if (this.watched(a, nav.x[i], nav.y[i], nav.z[i])) dmin -= 60;
      if (dmin > bestD) { bestD = dmin; best = i; }
    }
    p.pos.set(nav.x[best], nav.y[best] + 0.1, nav.z[best]);
    // face the middle of the map
    p.yaw = Math.atan2(nav.x[best], nav.z[best] - (this.map.arena.z0 + this.map.arena.z1) / 2);
  }

  /**
   * A place for a roaming bot to go next. It goes by what a person there would know: gunfire it can hear,
   * roughly where from, else parts of the map it hasn't been to lately, leaning to the middle (or, in a
   * team match, the enemy's half). It spreads out from its own team. It is never told where a quiet enemy is.
   */
  roamNode(a: Actor): number {
    const nav = this.nav, n = nav.x.length, p = a.s.pos, rng = this.rng, b = a.brain!;
    const kind = this.match?.kind;
    // Duel: only places inside the fence
    const fenced = kind === 'duel' && this.arenaNodes.length > 0 ? this.arenaNodes : null;
    // the nearest shooting it can hear
    let hx = NaN, hz = 0, hd = b.skill.hearing * 1.6;
    for (const o of this.actors) {
      if (!o.alive || !this.foes(a, o) || this.tick - o.lastShotTick > 4 * TICK_RATE) continue;
      const d = Math.hypot(o.s.pos.x - p.x, o.s.pos.z - p.z);
      if (d < hd) { hd = d; const blur = 3 + d * 0.15; hx = o.s.pos.x + rng.range(-blur, blur); hz = o.s.pos.z + rng.range(-blur, blur); }
    }
    // with nothing to go on: the middle of the arena; for a team, the far side of it
    const A = this.map.arena, ds = this.map.defenderSpawn, as = this.map.attackerSpawn;
    let cx = (A.x0 + A.x1) / 2, cz = (as.z + ds.z) / 2;
    if (kind === 'tdm') { const f = a.team === Team.Attack ? 0.72 : 0.28; cx = as.x + (ds.x0 + 2 * ds.dx - as.x) * f; cz = as.z + (ds.z - as.z) * f; }
    let best = -1, bestS = -Infinity;
    for (let k = 0; k < 9; k++) {
      const i = fenced ? fenced[rng.int(fenced.length)] : rng.int(n);
      const x = nav.x[i], z = nav.z[i], own = Math.hypot(x - p.x, z - p.z);
      if (own < 6) continue;
      let sc = rng.range(0, 14);
      if (hx === hx) sc -= Math.hypot(x - hx, z - hz);
      else if (!fenced) sc -= Math.hypot(x - cx, z - cz) * 0.3 + own * 0.2;
      for (let q = 0; q < b.been.length; q++) { const v = b.been[q]; if (v >= 0 && Math.hypot(x - nav.x[v], z - nav.z[v]) < (fenced ? 7 : 14)) sc -= 12; }
      if (kind === 'tdm') for (const o of this.actors) {
        if (o !== a && o.alive && o.brain && o.squad === a.squad && Math.hypot(x - nav.x[o.brain.node], z - nav.z[o.brain.node]) < 12) sc -= 10;
      }
      if (sc > bestS) { bestS = sc; best = i; }
    }
    return best >= 0 ? best : fenced ? fenced[rng.int(fenced.length)] : rng.int(n);
  }

  /** The only defender left on its side of the map: it stays when the others go to help elsewhere. */
  lastOnSite(a: Actor, x: number, z: number): boolean {
    const mine = this.nearSite(a.s.pos.x, a.s.pos.z);
    if (this.match?.kind !== 'strike' || mine === this.nearSite(x, z)) return false;
    for (const o of this.actors) if (o !== a && o.alive && o.team === a.team && this.nearSite(o.s.pos.x, o.s.pos.z) === mine) return false;
    return true;
  }

  /** Advances the world one fixed tick using the given player command. */
  step(cmd: InputCommand): void {
    if (this.net === 'client') { this.stepClient(cmd); return; }
    this.dummyPrev.set(this.dummyPos);
    this.tick++;
    this.updateDummies();
    const actors = this.actors, m = this.move, match = this.match;
    if (match) this.stepMatch(match, cmd);
    if (match && match.phase === Phase.Over) {
      // the match is decided: everyone stands where they are, nobody scores behind the results
      for (const a of actors) { a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw; a.s.vel.set(0, 0, 0); a.acting = false; }
      return;
    }
    const buying = match !== null && match.phase === Phase.Buy;
    const respawns = !match || !isRoundMode(match.kind);
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a.alive) {
        a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw;
        if (respawns && (!match || match.phase === Phase.Live) && this.tick >= a.respawnAt) this.respawnActor(a);
        continue;
      }
      if (a.skip) { a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw; continue; }
      // the player plays the given command; a bot plays its own (a bot with no brain stands still)
      const c = i === 0 ? cmd : a.cmd;
      const x0 = a.s.pos.x, y0 = a.s.pos.y, z0 = a.s.pos.z, yaw0 = a.s.yaw;
      if (a.pre) {
        if (a.acting) { a.pre.moveX = 0; a.pre.moveY = 0; a.pre.buttons &= ~BTN_FIRE; }
        moveActor(a.s, a.pre, m, this.world, this.tick, GUN_MOBILITY[a.w.current] ?? 1);
        if (a.pre.buy && !c.buy) c.buy = a.pre.buy;
      }
      if (a.brain) {
        if (buying) { c.moveX = 0; c.moveY = 0; c.buttons = 0; c.yaw = a.s.yaw; c.pitch = 0; }
        else a.brain.think(this, a);
      }
      // planting or defusing: hands on the charge, feet still
      if (a.acting) { c.moveX = 0; c.moveY = 0; c.buttons &= ~BTN_FIRE; }
      if (!moveActor(a.s, c, m, this.world, this.tick, GUN_MOBILITY[a.w.current] ?? 1)) {
        // fell out of the map: in a match that's a death (Strike doesn't bring you back mid-round)
        if (match) { this.fall(a); continue; }
        this.respawnActor(a);
      }
      if (a.pre) { a.s.prevPos.set(x0, y0, z0); a.s.prevYaw = yaw0; }
      if (a.s.grounded) a.safe.copy(a.s.pos);
      if (buying) this.keepInSpawn(a);
      else if (match && match.kind === 'duel') this.keepInArena(a, match);
      a.ads = (c.buttons & BTN_ADS) !== 0;
      a.adsTicks = a.ads ? Math.min(a.adsTicks + 1, 600) : 0;
    }
    this.keepApart();
    if (match && hasCharge(match.kind) && !buying) this.stepDrops(cmd);
    // everyone standing when the tick's shots begin gets to fire, so two people who shoot each other on
    // the same tick both hit; it used to go down the list, and whoever came first (the host) always won
    for (const a of actors) a.armed = a.alive && !a.skip;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a.armed) continue;
      if (a.pre) this.stepWeapon(a, a.pre, buying || a.acting);
      this.stepWeapon(a, i === 0 ? cmd : a.cmd, buying || a.acting);
    }
    this.stepSmokes();
    this.record();
  }

  /**
   * Multiplayer client tick: only your own movement and gun run here, so they answer your
   * thumbs at once. The host runs the real match; its world updates set everyone else.
   */
  private stepClient(cmd: InputCommand): void {
    this.tick++;
    const a = this.actors[0], match = this.match;
    const buying = match !== null && match.phase === Phase.Buy;
    if (!a.alive) { a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw; this.stepSmokes(); return; }
    if (a.acting) { cmd.moveX = 0; cmd.moveY = 0; cmd.buttons &= ~BTN_FIRE; }
    const mul = this.mulAt[this.tick % 128] = GUN_MOBILITY[a.w.current] ?? 1;
    moveActor(a.s, cmd, this.move, this.world, this.tick, mul);
    this.makeRoom(a);
    if (buying) this.keepInSpawn(a);
    else if (match && match.kind === 'duel') this.keepInArena(a, match);
    a.ads = (cmd.buttons & BTN_ADS) !== 0;
    a.adsTicks = a.ads ? Math.min(a.adsTicks + 1, 600) : 0;
    this.stepWeapon(a, cmd, buying || a.acting);
    this.stepSmokes();
    this.record();
  }

  /** Multiplayer client: moves your character one tick without the gun (replaying inputs after a correction). */
  replayMove(cmd: InputCommand, tick: number): void {
    const a = this.actors[0];
    if (!a.alive) return;
    const c = a.acting ? { ...cmd, moveX: 0, moveY: 0 } : cmd;
    moveActor(a.s, c, this.move, this.world, tick, this.mulAt[tick % 128]);
    this.makeRoom(a);
    if (this.match?.phase === Phase.Buy) this.keepInSpawn(a);
    else if (this.match?.kind === 'duel') this.keepInArena(a, this.match);
  }

  /**
   * Multiplayer client: builds the roster the host sent (already turned so you are 0).
   * Nobody here has a brain; the host's updates move them.
   */
  setRoster(list: readonly { name: string; team: Team; squad: number; remote: boolean; look?: number }[]): void {
    this.actors.length = 1;
    const you = this.actors[0];
    you.team = list[0].team; you.squad = list[0].squad;
    for (let i = 1; i < list.length; i++) {
      const r = list[i];
      const a = new Actor(i, r.team, r.name, r.squad);
      a.remote = r.remote; a.look = r.look ?? -1;
      a.w.refill(this.defs);
      this.actors.push(a);
    }
    this.botCount = -1;
  }

  // ------------------------------------------------------------ match

  /**
   * Starts a match. Strike (default): rounds with a buy phase, plant and defuse,
   * `allies` bots with you against `bots` defenders. Team deathmatch and
   * free-for-all: respawns, everyone starts with `primary` and a pistol.
   */
  startMatch(bots: number, difficulty: Difficulty, rules: MatchRules = RULES_DEFAULTS,
    opts: { kind?: MatchKind; allies?: number; primary?: Gun; humans?: readonly HumanSlot[] } = {}): void {
    const kind = opts.kind ?? 'strike';
    this.mode = 'match';
    this.match = new Match(rules, kind);
    this.smokes.clear();
    this.drops.clear();
    const humans = opts.humans ?? [];
    this.roster(bots, difficulty, true, isFfaKind(kind) ? 0 : opts.allies ?? 0, isFfaKind(kind), humans);
    if (isRoundMode(kind)) {
      for (const a of this.actors) {
        a.kills = 0; a.deaths = 0; a.heads = 0;
        a.load.credits = rules.startCredits; a.load.shield = 0; a.load.smokes = 0;
        a.w.owned = 2; a.w.gun[1] = Gun.Pistol;
        a.alive = false; // everyone comes back at the buy phase with pistols
      }
      this.nav.allowed = null;
      if (kind === 'duel') this.setupArena(this.match);
      this.beginBuy();
      return;
    }
    const mt = this.match;
    const guns = ['rifle', 'saber', 'smg', 'quill', 'shotgun', 'rifle', 'rattler', 'sniper', 'verdict', 'anvil', 'brawler', 'kestrel'].map((k) => GUN_IDS[k]);
    for (const a of this.actors) {
      a.kills = 0; a.deaths = 0; a.heads = 0;
      a.load.credits = 0; a.load.shield = 0; a.load.smokes = 1;
      a.w.owned = 3;
      a.w.gun[0] = a.index === 0 ? opts.primary ?? Gun.Rifle
        : a.remote ? humans[a.index - 1]?.primary ?? Gun.Rifle : guns[(a.index * 7) % guns.length];
      if (a.brain && !this.botsScope && CATALOG[a.w.gun[0]].stats.zoom > 2) a.w.gun[0] = Gun.Rifle;
      a.ladderStep = 0; a.ladderKills = 0;
      if (kind === 'ladder') a.load.smokes = 0;
    }
    this.ladder = kind === 'ladder' ? ladderGuns() : [];
    this.assignPosts();
    for (const a of this.actors) this.respawnActor(a);
    mt.phase = Phase.Live;
    mt.phaseEnd = this.tick + Math.round(rules.timeS * TICK_RATE);
    const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Live;
  }

  /** Back to the practice range: respawns on, free smokes, the bots from tuning. */
  startPractice(): void {
    this.nav.allowed = null;
    this.mode = 'practice';
    this.match = null;
    this.smokes.clear();
    this.drops.clear();
    this.roster(this.tuning.bots.count, this.tuning.bots.difficulty, true);
    for (const a of this.actors) { a.kills = 0; a.deaths = 0; a.heads = 0; a.w.owned = 3; a.w.gun[0] = Gun.Rifle; a.load.credits = 0; this.respawnActor(a); }
  }

  /** Refill the guns an actor carries and hold the best. */
  refillGuns(a: Actor): void { a.w.refill(this.defs, a.w.owned); }

  private beginBuy(): void {
    const mt = this.match!;
    mt.phase = Phase.Buy;
    mt.phaseEnd = this.tick + Math.round(mt.rules.buyS * TICK_RATE);
    this.smokes.clear();
    this.drops.clear();
    for (const a of this.actors) {
      const L = a.load;
      if (!a.alive) { a.w.owned = 2; a.w.gun[1] = Gun.Pistol; L.shield = 0; } // died: back to the free pistol, no shield
      L.bought.fill(0);
      a.ready = false;
      L.shieldBefore = L.shield; L.ownedBefore = a.w.owned; L.gunBefore = a.w.gun[0]; L.sideBefore = a.w.gun[1];
      if (L.smokes < 1) L.smokes = 1; // one free smoke every round
    }
    // the round that decides a level match: everyone can buy a full kit
    const w = mt.rules.winRounds;
    if (mt.rules.deciderCredits > 0 && mt.score[0] === w - 1 && mt.score[1] === w - 1) {
      for (const a of this.actors) a.load.credits = Math.max(a.load.credits, mt.rules.deciderCredits);
    }
    if (mt.kind === 'retake') { this.beginRetakeRound(mt); return; }
    if (mt.kind === 'duel') { this.beginDuelRound(mt); return; }
    this.assignPosts();
    for (const a of this.actors) this.respawnActor(a);
    for (const a of this.actors) if (a.brain) botBuy(this, a);
    // the charge starts with you when you attack, else with an attacking bot
    const ch = mt.charge;
    ch.reset();
    let carrier = -1;
    for (const a of this.actors) if (a.team === Team.Attack) { carrier = a.index; break; }
    ch.carrier = carrier;
    if (carrier < 0) ch.state = ChargeState.Defused; // nobody to carry it (no attackers): no charge this round
    mt.plan = this.rng.int(2);
    this.planSet = false; this.leadTick = this.tick + Math.round(mt.rules.buyS * TICK_RATE);
    this.spots = null;
    const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Buy;
  }

  /**
   * Retake: the charge goes down on a random spot of a random site, the guards come
   * in around it, the retakers at their spawn, and both sides get the same two
   * loadout cards to pick from. The fuse starts when the round goes live.
   */
  private beginRetakeRound(mt: Match): void {
    const ch = mt.charge, nav = this.nav;
    ch.reset();
    mt.plan = this.rng.int(2);
    const site = this.nodesOnSite(mt.plan);
    const node = site.length ? site[this.rng.int(site.length)] : nav.nearest(this.map.attackerSpawn.x, 0, this.map.attackerSpawn.z);
    ch.state = ChargeState.Planted; ch.site = mt.plan; ch.carrier = -1;
    ch.x = nav.x[node]; ch.y = nav.y[node]; ch.z = nav.z[node];
    ch.detonateAt = mt.phaseEnd + Math.round(mt.rules.fuseS * TICK_RATE);
    const n = LOADOUT_CARDS.length, c0 = this.rng.int(n);
    let c1 = this.rng.int(n - 1); if (c1 >= c0) c1++;
    mt.cards[0] = c0; mt.cards[1] = c1;
    this.assignPosts();
    this.spots = null;
    for (const a of this.actors) this.respawnActor(a);
    for (const a of this.actors) this.pickCard(a, a.brain ? this.rng.int(2) : 0, false);
    const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Buy;
  }

  /** Retake: take loadout card i (0 or 1) of the two on offer. */
  pickCard(a: Actor, i: number, announce = true): void {
    const mt = this.match;
    if (!mt || (mt.kind !== 'retake' && mt.kind !== 'duel')) return;
    const card = (mt.kind === 'duel' ? DUEL_CARDS : LOADOUT_CARDS)[mt.cards[i & 1]];
    a.card = i & 1;
    if (card.gun === Gun.Pistol) a.w.owned = 2;
    else { a.w.owned = 3; a.w.gun[0] = card.gun; }
    a.load.shield = card.shield; a.load.smokes = card.smokes;
    a.w.refill(this.defs);
    if (announce) { const e = this.events.push(Ev.Buy, a.index); this.events.slot[e] = CARD_PICK | a.card; }
  }

  // ------------------------------------------------------------ duel

  /** Duel: ground-level nav points inside the fence, sorted along its long side */
  private arenaNodes: number[] = [];

  /** Duel: fence a random site in, DUEL_PAD metres out from it, inside the map. */
  private setupArena(mt: Match): void {
    const L = this.map.look, A = this.map.arena, nav = this.nav;
    mt.arenaSite = this.rng.int(2);
    const r = mt.arenaSite === 0 ? L.siteRectA : L.siteRectB;
    const x0 = Math.max(A.x0 + 0.5, Math.min(r[0], r[2]) - DUEL_PAD), x1 = Math.min(A.x1 - 0.5, Math.max(r[0], r[2]) + DUEL_PAD);
    const z0 = Math.max(A.z0 + 0.5, Math.min(r[1], r[3]) - DUEL_PAD), z1 = Math.min(A.z1 - 0.5, Math.max(r[1], r[3]) + DUEL_PAD);
    mt.arena[0] = x0; mt.arena[1] = z0; mt.arena[2] = x1; mt.arena[3] = z1;
    const alongX = x1 - x0 >= z1 - z0;
    const nodes: number[] = [];
    for (let i = 0; i < nav.x.length; i++) {
      if (nav.y[i] < 0.6 && nav.x[i] > x0 + 1 && nav.x[i] < x1 - 1 && nav.z[i] > z0 + 1 && nav.z[i] < z1 - 1) nodes.push(i);
    }
    nodes.sort((a, b) => alongX ? nav.x[a] - nav.x[b] : nav.z[a] - nav.z[b]);
    // bots route inside the fence only: a route out and round (the usual way between two spots) ends
    // pinned against the fence, and the two sides never meet
    const mask = new Uint8Array(nav.x.length);
    let inside = 0;
    for (let i = 0; i < nav.x.length; i++) if (nav.x[i] > x0 && nav.x[i] < x1 && nav.z[i] > z0 && nav.z[i] < z1) { mask[i] = 1; inside++; }
    // the fence can cut a street off from the rest of the arena. Everyone starts, and bots walk, in the
    // biggest part that hangs together, so the two sides can always reach each other.
    let seen = 0, keep = 0, keepN = 0;
    const part = new Uint8Array(nav.x.length), queue: number[] = [];
    for (let i = 0; i < nav.x.length; i++) {
      if (!mask[i] || part[i]) continue;
      seen++; queue.length = 0; queue.push(i); part[i] = seen;
      for (let h = 0; h < queue.length; h++) for (let k = 0; ; k++) {
        const nb = nav.neighbour(queue[h], k);
        if (nb < 0) break;
        if (mask[nb] && !part[nb]) { part[nb] = seen; queue.push(nb); }
      }
      if (queue.length > keepN) { keepN = queue.length; keep = seen; }
    }
    for (let i = 0; i < mask.length; i++) if (part[i] !== keep) mask[i] = 0;
    this.arenaNodes = nodes.filter((i) => mask[i]);
    nav.allowed = inside > 1 ? mask : null;
  }

  /** Duel: everyone gets the same random card; the sides start at opposite ends of the fence. */
  private beginDuelRound(mt: Match): void {
    mt.charge.reset();
    mt.charge.state = ChargeState.Defused; // no charge in a duel
    const c = this.rng.int(DUEL_CARDS.length);
    mt.cards[0] = c; mt.cards[1] = c;
    this.assignPosts();
    for (const a of this.actors) this.respawnActor(a);
    for (const a of this.actors) this.pickCard(a, 0, false);
    const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Buy;
  }

  /** Duel spawn: your side's end of the fence (attack the low end, defend the high end), a few metres apart. */
  private duelSpawn(a: Actor): void {
    const nodes = this.arenaNodes, nav = this.nav, p = a.s, mt = this.match!;
    if (!nodes.length) return;
    const end = Math.max(1, Math.floor(nodes.length * 0.15));
    const from = a.team === Team.Attack ? 0 : nodes.length - end;
    let best = nodes[from], bestS = -Infinity;
    for (let k = 0; k < 16; k++) {
      const i = nodes[from + this.rng.int(end)];
      let near = 6;
      for (const o of this.actors) if (o !== a && o.alive) near = Math.min(near, Math.hypot(o.s.pos.x - nav.x[i], o.s.pos.z - nav.z[i]));
      if (near > bestS) { bestS = near; best = i; }
    }
    p.pos.set(nav.x[best], nav.y[best] + 0.1, nav.z[best]);
    // face the middle of the fence
    const cx = (mt.arena[0] + mt.arena[2]) / 2, cz = (mt.arena[1] + mt.arena[3]) / 2;
    p.yaw = Math.atan2(p.pos.x - cx, p.pos.z - cz);
  }

  /** Duel: nobody leaves the fence. */
  private keepInArena(a: Actor, mt: Match): void {
    const p = a.s.pos, v = a.s.vel, r = mt.arena;
    if (p.x < r[0]) { p.x = r[0]; if (v.x < 0) v.x = 0; } else if (p.x > r[2]) { p.x = r[2]; if (v.x > 0) v.x = 0; }
    if (p.z < r[1]) { p.z = r[1]; if (v.z < 0) v.z = 0; } else if (p.z > r[3]) { p.z = r[3]; if (v.z > 0) v.z = 0; }
  }

  /** Duel, live: last side standing; at time, the side with more health left; level health draws the round. */
  private stepDuel(mt: Match): void {
    let atk = 0, def = 0, hpA = 0, hpD = 0;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.team === Team.Attack) { atk++; hpA += a.hp + a.load.shield; } else { def++; hpD += a.hp + a.load.shield; }
    }
    if (atk === 0 && def === 0) this.drawRound(mt);
    else if (def === 0) this.endRound(mt, Team.Attack, EndReason.Elimination);
    else if (atk === 0) this.endRound(mt, Team.Defend, EndReason.Elimination);
    else if (this.tick >= mt.phaseEnd) {
      if (hpA === hpD) this.drawRound(mt);
      else this.endRound(mt, hpA > hpD ? Team.Attack : Team.Defend, EndReason.Health);
    }
  }

  /** A round nobody wins (Duel): no point, play the next one. */
  private drawRound(mt: Match): void {
    mt.lastWinner = -1; mt.lastReason = EndReason.Draw;
    for (const a of this.actors) a.acting = false;
    mt.phase = Phase.End; mt.phaseEnd = this.tick + Math.round(mt.rules.endS * TICK_RATE);
    const e = this.events.push(Ev.Phase, -1);
    this.events.zone[e] = mt.phase; this.events.target[e] = -1; this.events.slot[e] = EndReason.Draw;
  }

  /** Retake guards: a spot near the charge, a few metres from it and from each other. */
  private guardSpawn(a: Actor): void {
    const ch = this.match!.charge, nav = this.nav, p = a.s;
    let best = -1, bestS = -Infinity;
    for (let k = 0; k < 40; k++) {
      const i = this.rng.int(nav.x.length);
      if (nav.y[i] > 0.6) continue;
      const d = Math.hypot(nav.x[i] - ch.x, nav.z[i] - ch.z);
      if (d < 3 || d > 14) continue;
      let near = 1e9;
      for (const o of this.actors) if (o !== a && o.alive && o.team === a.team) near = Math.min(near, Math.hypot(o.s.pos.x - nav.x[i], o.s.pos.z - nav.z[i]));
      const sc = Math.min(near, 6) - Math.abs(d - 7) * 0.3;
      if (sc > bestS) { bestS = sc; best = i; }
    }
    if (best < 0) best = nav.nearest(ch.x, ch.y, ch.z);
    p.pos.set(nav.x[best], nav.y[best] + 0.1, nav.z[best]);
    // face away from the charge, toward where the retake comes from
    const ds = this.map.defenderSpawn;
    p.yaw = Math.atan2(p.pos.x - (ds.x0 + 2 * ds.dx), p.pos.z - ds.z);
  }

  private stepMatch(mt: Match, cmd: InputCommand): void {
    const t = this.tick;
    if (mt.phase === Phase.Buy) {
      // you, and anyone playing on another phone: buys, sells, card picks and "ready"
      let humans = 0, ready = 0;
      for (const a of this.actors) {
        if (a.index !== 0 && !a.remote) continue;
        const buy = a.index === 0 ? cmd.buy : a.cmd.buy;
        if (buy === READY) a.ready = true;
        else if (mt.kind === 'retake') { if ((buy & 0xfe) === CARD_PICK && a.alive) this.pickCard(a, buy & 1); }
        else if (mt.kind === 'duel') { /* no shop: the round's card is everyone's */ }
        else if (buy && a.alive && applyBuy(this, a, buy)) {
          const e = this.events.push(Ev.Buy, a.index); this.events.slot[e] = buy & 0x7f;
          if (buy & 0x80) this.events.flags[e] |= EVF_SELL;
        }
        humans++; if (a.ready) ready++;
      }
      // everyone (people, not bots) is done buying: start the round in 3 seconds
      if (humans > 0 && ready === humans && mt.phaseEnd > t + 3 * TICK_RATE) mt.phaseEnd = t + 3 * TICK_RATE;
      if (t >= mt.phaseEnd) {
        mt.phase = Phase.Live;
        mt.phaseEnd = t + Math.round(mt.rules.roundS * TICK_RATE);
        if (mt.kind === 'retake') { mt.charge.detonateAt = t + Math.round(mt.rules.fuseS * TICK_RATE); mt.phaseEnd = mt.charge.detonateAt; }
        for (const a of this.actors) a.load.bought.fill(0);
        const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Live;
      }
    } else if (mt.phase === Phase.Live) {
      if (!isRoundMode(mt.kind)) {
        if (cmd.buy) this.pickNextGun(this.actors[0], cmd.buy);
        for (const a of this.actors) if (a.remote && a.cmd.buy) this.pickNextGun(a, a.cmd.buy);
        this.stepDeathmatch(mt);
        return;
      }
      if (mt.kind === 'duel') { this.stepDuel(mt); return; }
      this.stepCharge(mt, cmd);
      if ((t + 7) % 15 === 0) this.botObjectives(mt);
      let atk = 0, def = 0, defs = 0;
      for (const a of this.actors) {
        if (a.team === Team.Defend) defs++;
        if (a.alive) { if (a.team === Team.Attack) atk++; else def++; }
      }
      const ch = mt.charge;
      if (ch.state === ChargeState.Detonated) this.endRound(mt, Team.Attack, EndReason.Detonated);
      else if (ch.state === ChargeState.Defused && ch.site >= 0) this.endRound(mt, Team.Defend, EndReason.Defused);
      else if (def === 0 && defs > 0) this.endRound(mt, Team.Attack, EndReason.Elimination);
      else if (atk === 0 && ch.state !== ChargeState.Planted) this.endRound(mt, Team.Defend, EndReason.Elimination);
      else if (ch.state !== ChargeState.Planted && t >= mt.phaseEnd) this.endRound(mt, Team.Defend, EndReason.Time);
    } else if (mt.phase === Phase.End) {
      if (t >= mt.phaseEnd) {
        mt.round++;
        if ((mt.rules.swapAfter > 0 && mt.round === mt.rules.swapAfter + 1) ||
          (mt.rules.swapEvery > 0 && (mt.round - 1) % mt.rules.swapEvery === 0)) this.swapSides(mt);
        this.beginBuy();
      }
    }
  }

  /** Half time: everyone changes side, money and guns start over. */
  private swapSides(mt: Match): void {
    mt.swapped = !mt.swapped;
    mt.lossStreak[0] = mt.lossStreak[1] = 0;
    for (const a of this.actors) {
      a.team = a.team === Team.Attack ? Team.Defend : Team.Attack;
      a.load.credits = mt.rules.startCredits; a.load.shield = 0; a.load.smokes = 0;
      a.w.owned = 2; a.w.gun[1] = Gun.Pistol;
      a.alive = false;
    }
    this.events.push(Ev.Sides, -1);
  }

  /**
   * Deathmatch modes: a buy command with a gun item picks the primary for your next
   * life. Takes effect at once while you're dead and still in spawn protection.
   */
  pickNextGun(a: Actor, code: number): void {
    const id = (code & 0x7f) as Item;
    if (!isGunItem(id) || CATALOG[gunOf(id)].slot !== 0) return;
    a.nextGun = gunOf(id);
    if (!a.alive || this.tick < a.guardUntil) {
      if (a.alive && a.w.gun[0] !== a.nextGun) { a.w.gun[0] = a.nextGun; a.w.refill(this.defs); }
    }
    const e = this.events.push(Ev.Buy, a.index); this.events.slot[e] = id;
  }

  /** Team deathmatch and free-for-all: first to the kill target, or the leader when time runs out. */
  private stepDeathmatch(mt: Match): void {
    const r = mt.rules;
    if ((this.tick + 7) % 15 === 0) this.botObjectives(mt);
    let over = this.tick >= mt.phaseEnd;
    if (mt.kind === 'tdm') {
      if (mt.score[0] >= r.killTarget || mt.score[1] >= r.killTarget) over = true;
      if (over) mt.winner = mt.score[0] > mt.score[1] ? 0 : mt.score[1] > mt.score[0] ? 1 : -1;
    } else if (mt.kind === 'ladder') {
      // a kill on the last rung ends it at once (kill() sets the winner); at time, highest rung wins
      if (mt.winner >= 0) over = true;
      else if (over) mt.winner = this.ladderLeader();
    } else {
      for (const a of this.actors) if (a.kills >= r.killTarget) over = true;
      if (over) mt.winner = this.ffaLeader();
    }
    if (!over) return;
    mt.phase = Phase.Over;
    const e = this.events.push(Ev.Phase, -1);
    this.events.zone[e] = Phase.Over; this.events.target[e] = mt.winner; this.events.slot[e] = EndReason.Time;
  }

  // ------------------------------------------------------------ gun ladder

  /** Gun Ladder: gun ids by rung */
  ladder: number[] = [];

  /** Gun Ladder: hand an actor the gun of its rung, and only that gun. */
  setLadderGun(a: Actor): void {
    if (!this.ladder.length) return;
    const g = this.ladder[Math.min(a.ladderStep, this.ladder.length - 1)];
    if (CATALOG[g]?.slot === 1) { a.w.gun[1] = g; a.w.refill(this.defs, 2); }
    else { a.w.gun[0] = g; a.w.refill(this.defs, 1); }
  }

  /** Gun Ladder: a kill on a rival. Enough of them move you up; one on the last rung wins. */
  private ladderKill(mt: Match, killer: Actor): void {
    const last = this.ladder.length - 1;
    killer.ladderKills++;
    const need = killer.ladderStep >= last ? 1 : mt.rules.ladderKills;
    if (killer.ladderKills < need) return;
    if (killer.ladderStep >= last) { mt.winner = killer.index; return; }
    killer.ladderStep++; killer.ladderKills = 0;
    if (killer.alive) this.setLadderGun(killer);
    const e = this.events.push(Ev.Buy, killer.index); this.events.slot[e] = 0x40 | killer.ladderStep;
  }

  /** Gun Ladder at time: highest rung, then kills on it, then fewest deaths. -1 when level. */
  ladderLeader(): number {
    const sc = (a: Actor) => a.ladderStep * 100 + a.ladderKills;
    const better = (a: Actor, b: Actor) => sc(a) > sc(b) || (sc(a) === sc(b) && a.deaths < b.deaths);
    let top = this.actors[0];
    for (const a of this.actors) if (better(a, top)) top = a;
    for (const a of this.actors) if (a !== top && sc(a) === sc(top) && a.deaths === top.deaths) return -1;
    return top.index;
  }

  /**
   * Free-for-all winner: most kills, then fewest deaths. -1 when the top two are level
   * on both: a draw, rather than the tie going to whoever happens to be listed first.
   */
  ffaLeader(): number {
    const better = (a: Actor, b: Actor) => a.kills > b.kills || (a.kills === b.kills && a.deaths < b.deaths);
    let top = this.actors[0];
    for (const a of this.actors) if (better(a, top)) top = a;
    for (const a of this.actors) if (a !== top && a.kills === top.kills && a.deaths === top.deaths) return -1;
    return top.index;
  }

  /** winner: the side (team) that won. Score, money and the event are by squad. */
  private endRound(mt: Match, winner: Team, reason: number): void {
    const r = mt.rules;
    const sq = winner === this.actors[0].team ? 0 : 1;
    mt.score[sq]++;
    mt.lastWinner = sq; mt.lastReason = reason;
    const loser = 1 - sq;
    mt.lossStreak[sq] = 0;
    const bonus = Math.min(2, mt.lossStreak[loser]) * r.lossBonus;
    mt.lossStreak[loser]++;
    for (const a of this.actors) {
      const L = a.load;
      L.credits = Math.min(CREDIT_CAP, L.credits + (a.team === winner ? r.winCredits : r.lossCredits + bonus));
      a.acting = false;
    }
    if (mt.score[sq] >= r.winRounds) { mt.phase = Phase.Over; mt.winner = sq; }
    else { mt.phase = Phase.End; mt.phaseEnd = this.tick + Math.round(r.endS * TICK_RATE); }
    const e = this.events.push(Ev.Phase, -1);
    this.events.zone[e] = mt.phase; this.events.target[e] = sq; this.events.slot[e] = reason;
  }

  // ------------------------------------------------------------ charge

  /** Which site a point is on: 0 A, 1 B, -1 neither. */
  siteAt(x: number, z: number): number {
    const L = this.map.look;
    const A = L.siteRectA, B = L.siteRectB;
    if (x >= Math.min(A[0], A[2]) && x <= Math.max(A[0], A[2]) && z >= Math.min(A[1], A[3]) && z <= Math.max(A[1], A[3])) return 0;
    if (x >= Math.min(B[0], B[2]) && x <= Math.max(B[0], B[2]) && z >= Math.min(B[1], B[3]) && z <= Math.max(B[1], B[3])) return 1;
    return -1;
  }

  /** The site a point is closer to: 0 A, 1 B. */
  nearSite(x: number, z: number): number {
    const A = this.map.look.siteRectA, B = this.map.look.siteRectB;
    const d = (r: readonly number[]) => Math.hypot(x - (r[0] + r[2]) / 2, z - (r[1] + r[3]) / 2);
    return d(A) <= d(B) ? 0 : 1;
  }

  private wantsAct(a: Actor, cmd: InputCommand): boolean {
    return ((a.index === 0 ? cmd.buttons : a.cmd.buttons) & BTN_ACT) !== 0;
  }

  private chargeEv(who: number, what: number, site = -1): void {
    const e = this.events.push(Ev.Charge, who); this.events.zone[e] = what; this.events.target[e] = site;
  }

  /** Carry, drop, pick up, plant, defuse, detonate. */
  private stepCharge(mt: Match, cmd: InputCommand): void {
    const ch = mt.charge, r = mt.rules, t = this.tick;
    for (const a of this.actors) a.acting = false;
    if (ch.state === ChargeState.Carried) {
      const c = this.actors[ch.carrier];
      if (!c || !c.alive) {
        ch.state = ChargeState.Dropped; ch.plantBy = -1; ch.plantT = 0;
        if (c) { ch.x = c.s.pos.x; ch.y = c.s.pos.y; ch.z = c.s.pos.z; }
        this.chargeEv(ch.carrier, ChargeState.Dropped);
        return;
      }
      ch.x = c.s.pos.x; ch.y = c.s.pos.y; ch.z = c.s.pos.z;
      const site = this.siteAt(ch.x, ch.z);
      if (site >= 0 && c.s.grounded && this.wantsAct(c, cmd)) {
        if (ch.plantBy !== c.index) { ch.plantBy = c.index; ch.plantT = 0; this.chargeEv(c.index, 10, site); }
        c.acting = true;
        ch.plantT += TICK_DT;
        if (ch.plantT >= r.plantS) {
          ch.state = ChargeState.Planted; ch.site = site; ch.carrier = -1;
          ch.detonateAt = t + Math.round(r.fuseS * TICK_RATE);
          mt.phaseEnd = ch.detonateAt; // the round clock becomes the fuse
          c.acting = false;
          this.chargeEv(c.index, ChargeState.Planted, site);
        }
      } else { ch.plantBy = -1; ch.plantT = 0; }
    } else if (ch.state === ChargeState.Dropped) {
      for (const a of this.actors) {
        if (!a.alive || a.team !== Team.Attack) continue;
        if (Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z) < 1.3 && Math.abs(a.s.pos.y - ch.y) < 1.5) {
          ch.state = ChargeState.Carried; ch.carrier = a.index;
          this.chargeEv(a.index, 9);
          break;
        }
      }
    } else if (ch.state === ChargeState.Planted) {
      if (t >= ch.detonateAt) {
        ch.state = ChargeState.Detonated;
        for (const a of this.actors) {
          if (!a.alive || Math.hypot(a.s.pos.x - ch.x, a.s.pos.y - ch.y, a.s.pos.z - ch.z) > r.blastR) continue;
          this.dropGun(a);
          a.hp = 0; a.alive = false; a.diedAt = t; a.deaths++; a.respawnAt = 0x7fffffff; a.s.vel.set(0, 0, 0);
          const e = this.events.push(Ev.Kill, a.index); this.events.target[e] = a.index; // killed by the blast
        }
        this.chargeEv(-1, ChargeState.Detonated, ch.site);
        return;
      }
      let by = -1;
      for (const a of this.actors) {
        if (!a.alive || a.team !== Team.Defend || !a.s.grounded) continue;
        if (Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z) < 1.6 && Math.abs(a.s.pos.y - ch.y) < 1.5 && this.wantsAct(a, cmd)) {
          if (by < 0 || a.index === ch.defuseBy) by = a.index;
        }
      }
      if (by < 0) { ch.defuseBy = -1; ch.defuseT = 0; return; }
      if (by !== ch.defuseBy) { ch.defuseBy = by; ch.defuseT = 0; this.chargeEv(by, 11, ch.site); }
      this.actors[by].acting = true;
      ch.defuseT += TICK_DT;
      if (ch.defuseT >= r.defuseS) {
        ch.state = ChargeState.Defused;
        this.actors[by].acting = false;
        this.chargeEv(by, ChargeState.Defused, ch.site);
      }
    }
  }

  /** Can this actor plant or defuse right now (for the button)? 1 plant, 2 defuse, 0 neither. */
  canAct(a: Actor): number {
    const mt = this.match;
    if (!mt || !hasCharge(mt.kind) || mt.phase !== Phase.Live || !a.alive) return 0;
    const ch = mt.charge;
    if (ch.state === ChargeState.Carried && ch.carrier === a.index && this.siteAt(a.s.pos.x, a.s.pos.z) >= 0) return 1;
    if (ch.state === ChargeState.Planted && a.team === Team.Defend &&
      Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z) < 1.6 && Math.abs(a.s.pos.y - ch.y) < 1.5) return 2;
    if (this.swapDrop(a) >= 0) return 3;
    return 0;
  }

  /** A gun on the floor this actor could swap its own for (a different main gun, in reach), or -1. */
  swapDrop(a: Actor): number {
    if (!a.alive || !a.w.has(Slot.Rifle)) return -1;
    const i = this.drops.near(a.s.pos.x, a.s.pos.y, a.s.pos.z);
    return i >= 0 && this.drops.gun[i] !== a.w.gun[Slot.Rifle] ? i : -1;
  }

  // ------------------------------------------------------------ guns on the floor

  /** Strike and Retake: a dying player's main gun falls where they stood, with the ammo left in it. */
  private dropGun(a: Actor): void {
    const mt = this.match;
    if (!mt || !hasCharge(mt.kind) || !a.w.has(Slot.Rifle)) return;
    const w = a.w;
    this.drops.add(w.gun[Slot.Rifle], w.mag[Slot.Rifle], w.reserve[Slot.Rifle], a.safe.x, a.safe.y, a.safe.z,
      a.s.yaw + 1.2 + ((a.index * 0.37 + this.tick * 0.011) % 0.8) - 0.4, this.tick);
    w.owned &= ~1;
  }

  /**
   * Walk over a gun: with no main gun you take it (and draw it), with the same gun you
   * take its spare ammo. With a different gun in hand a press of act swaps them
   * (plant and defuse come first). Bots pick guns up by walking over them too.
   */
  private stepDrops(cmd: InputCommand): void {
    const dr = this.drops;
    if (!dr.count()) return;
    const ev = this.events;
    for (const a of this.actors) {
      if (!a.alive || a.abilityOut) continue;
      const i = dr.near(a.s.pos.x, a.s.pos.y, a.s.pos.z);
      if (i < 0) continue;
      const w = a.w, gun = dr.gun[i], def = this.defs[gun];
      if (!w.has(Slot.Rifle)) {
        w.owned |= 1; w.gun[Slot.Rifle] = gun; w.mag[Slot.Rifle] = dr.mag[i]; w.reserve[Slot.Rifle] = dr.reserve[i];
        dr.active[i] = 0;
        w.startSwap(Slot.Rifle, def);
        const e = ev.push(Ev.Pickup, a.index); ev.target[e] = i; ev.slot[e] = gun;
      } else if (w.gun[Slot.Rifle] === gun) {
        const room = def.reserve - w.reserve[Slot.Rifle];
        if (room <= 0) continue;
        let take = Math.min(room, dr.mag[i] + dr.reserve[i]);
        w.reserve[Slot.Rifle] += take;
        const fromRes = Math.min(take, dr.reserve[i]); dr.reserve[i] -= fromRes; take -= fromRes; dr.mag[i] -= take;
        if (dr.mag[i] + dr.reserve[i] <= 0) dr.active[i] = 0;
        const e = ev.push(Ev.Pickup, a.index); ev.target[e] = i; ev.slot[e] = gun; ev.flags[e] = PICK_AMMO;
      } else {
        const act = (a.index === 0 ? cmd.buttons : a.cmd.buttons) & BTN_ACT;
        if (!act || (a.prevBtn & BTN_ACT) || this.canAct(a) !== 3) continue;
        // your gun goes down where theirs was, theirs comes up into your hands
        const myGun = w.gun[Slot.Rifle], myMag = w.mag[Slot.Rifle], myRes = w.reserve[Slot.Rifle];
        w.gun[Slot.Rifle] = gun; w.mag[Slot.Rifle] = dr.mag[i]; w.reserve[Slot.Rifle] = dr.reserve[i];
        dr.gun[i] = myGun; dr.mag[i] = myMag; dr.reserve[i] = myRes; dr.at[i] = this.tick;
        w.reloadT = 0;
        w.startSwap(Slot.Rifle, def);
        if (w.slot !== Slot.Rifle || w.equipT <= 0) { w.slot = Slot.Rifle; w.equipTotal = w.equipT = def.equipMs / 1000; }
        const e = ev.push(Ev.Pickup, a.index); ev.target[e] = i; ev.slot[e] = gun; ev.flags[e] = PICK_SWAP;
      }
    }
  }

  /** Fell out of the map during a match: a death, with the body where it last stood. */
  private fall(a: Actor): void {
    const mt = this.match!;
    a.s.pos.copy(a.safe); a.s.prevPos.copy(a.safe);
    this.dropGun(a);
    a.hp = 0; a.alive = false; a.diedAt = this.tick; a.deaths++;
    a.respawnAt = isRoundMode(mt.kind) ? 0x7fffffff : this.tick + Math.round(mt.rules.respawnS * TICK_RATE);
    a.abilityOut = false; a.acting = false;
    a.s.vel.set(0, 0, 0);
    const e = this.events.push(Ev.Kill, a.index); this.events.target[e] = a.index; this.events.flags[e] = EVF_WORLD;
  }

  // ------------------------------------------------------------ bot plans

  private siteNodes: number[][] | null = null;
  private nodesOnSite(site: number): number[] {
    if (!this.siteNodes) {
      const nav = this.nav;
      this.siteNodes = [[], []];
      for (let i = 0; i < nav.x.length; i++) {
        const s = this.siteAt(nav.x[i], nav.z[i]);
        if (s >= 0 && nav.y[i] < 0.6) this.siteNodes[s].push(i);
      }
    }
    return this.siteNodes[site];
  }

  /** Strike: the attackers' plan is settled (they know which site), and where the person with the charge last stood still. */
  private planSet = false;
  private leadX = 0; private leadZ = 0; private leadTick = 0;

  /**
   * Which site the attack goes to. With a person carrying the charge, their squad goes where they go: it stays
   * with them until they are clearly headed for a site. If they wait around, the squad picks one and says so.
   */
  private squadPlan(mt: Match): void {
    const ch = mt.charge, c = ch.state === ChargeState.Carried ? this.actors[ch.carrier] : null;
    if (!c || c.brain) { this.planSet = true; return; }
    const L = this.map.look, x = c.s.pos.x, z = c.s.pos.z;
    const far = (r: readonly number[]): number => Math.hypot(x - (r[0] + r[2]) / 2, z - (r[1] + r[3]) / 2);
    const A = far(L.siteRectA), B = far(L.siteRectB), min = Math.min(A, B), max = Math.max(A, B);
    let want = -1;
    if (min < 15 || min < max * 0.5) want = A < B ? 0 : 1;
    else if (!this.planSet) {
      if (Math.hypot(x - this.leadX, z - this.leadZ) > 5) { this.leadX = x; this.leadZ = z; this.leadTick = Math.max(this.leadTick, this.tick); }
      else if (this.tick - this.leadTick > 12 * TICK_RATE) want = mt.plan;
    }
    if (want < 0 || (this.planSet && want === mt.plan)) return;
    mt.plan = want; this.planSet = true;
    for (const a of this.actors) if (a.brain && a.alive && a.team === Team.Attack) { this.chargeEv(a.index, SQUAD_PLAN, want); break; }
  }

  /** Nav points that look onto the planted charge, 4 to 17 m from it: where guards and covering defenders stand. Worked out once per plant. */
  private spots: number[] | null = null;
  private chargeSpots(ch: Match['charge']): number[] {
    if (this.spots) return this.spots;
    const nav = this.nav, out: number[] = [];
    for (let i = 0; i < nav.n; i++) {
      const d = Math.hypot(nav.x[i] - ch.x, nav.z[i] - ch.z);
      if (d < 4 || d > 17 || Math.abs(nav.y[i] - ch.y) > 3) continue;
      if (this.wallClear(nav.x[i], nav.y[i] + 1.5, nav.z[i], ch.x, ch.y + 0.6, ch.z)) out.push(i);
    }
    return this.spots = out;
  }

  /** The spot nobody on the team has taken, around `want` metres from the charge and not far out of the way. */
  private spotFor(a: Actor, ch: Match['charge'], want: number): number {
    const nav = this.nav;
    let best = -1, bs = -Infinity;
    for (const i of this.chargeSpots(ch)) {
      let sc = this.rng.range(0, 3) - Math.abs(Math.hypot(nav.x[i] - ch.x, nav.z[i] - ch.z) - want) - Math.hypot(nav.x[i] - a.s.pos.x, nav.z[i] - a.s.pos.z) * 0.25;
      for (const o of this.actors) {
        if (o === a || !o.alive || o.team !== a.team) continue;
        const x = o.brain ? nav.x[o.brain.post] : o.s.pos.x, z = o.brain ? nav.z[o.brain.post] : o.s.pos.z;
        if (Math.hypot(nav.x[i] - x, nav.z[i] - z) < 4) sc -= 8;
      }
      if (sc > bs) { bs = sc; best = i; }
    }
    return best >= 0 ? best : nav.nearest(ch.x, ch.y, ch.z);
  }

  /** Another place to guard the charge from (the same one late in the fuse: nobody moves back in then). */
  otherSpot(a: Actor): number {
    const mt = this.match;
    if (!mt || (mt.charge.state === ChargeState.Planted && mt.charge.detonateAt - this.tick < (mt.rules.defuseS + 5) * TICK_RATE)) return a.brain!.post;
    return this.spotFor(a, mt.charge, 9);
  }

  /** The nearest nav point, on foot, clear of the blast. */
  private wayOut(a: Actor, ch: Match['charge'], r: number): number {
    const nav = this.nav;
    return nav.nearestOnFoot(nav.nearest(a.s.pos.x, a.s.pos.y, a.s.pos.z), (i) => Math.hypot(nav.x[i] - ch.x, nav.z[i] - ch.z) > r + 4);
  }

  /** Every quarter second: what each bot should be doing for the mode's objective, and where. */
  private botObjectives(mt: Match): void {
    if (!hasCharge(mt.kind)) return; // roaming bots pick their own way
    if (mt.charge.state === ChargeState.Planted) this.plantedObjectives(mt);
    else this.siteObjectives(mt);
  }

  /** The charge is down: attackers guard it, defenders go and defuse it, and both get out when it can't be stopped any more. */
  private plantedObjectives(mt: Match): void {
    const ch = mt.charge, r = mt.rules, nav = this.nav;
    const left = (ch.detonateAt - this.tick) / TICK_RATE;
    const by = ch.defuseBy >= 0 ? this.actors[ch.defuseBy] : null;
    const saved = by !== null && r.defuseS - ch.defuseT <= left; // a defuse is running and will make it
    const dist = (a: Actor): number => Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z);
    // who can still get there in time, and who goes: the nearest, who keeps the job unless someone is much closer
    let defuser = -1, bd = Infinity, foes = 0;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.team === Team.Attack) { foes++; continue; }
      if (!a.brain) continue;
      const d = dist(a);
      if (left < r.defuseS + 0.2 + Math.max(0, d - 1.5) / 5.5) continue;
      const v = d - (a.brain.duty === Duty.Defuse ? 4 : 0) + (a.brain.seen ? 6 : 0);
      if (v < bd) { bd = v; defuser = a.index; }
    }
    if (by && by.team === Team.Defend) defuser = by.index;
    const chargeNode = nav.nearest(ch.x, ch.y, ch.z);
    for (const a of this.actors) {
      const b = a.brain;
      if (!b || !a.alive) continue;
      b.act = false; b.goTo(NaN, NaN);
      const d = dist(a);
      // no time left to stand and trade shots on the way in
      b.hurry = a.team === Team.Defend && left < r.defuseS + d / 5.5 + 12;
      if (a.team === Team.Attack) {
        if (by) {
          // the defuse makes a noise: after a moment the guards go and stop it
          if (saved && ch.defuseT >= b.skill.defuseHearS && d < 35) b.order(this, a, Duty.Stop, chargeNode);
        } else if (left < r.defuseS - 0.3) {
          // too late for anyone to defuse: the round is won, get clear
          if (d < r.blastR + 3) { b.hurry = true; if (b.duty !== Duty.Leave) b.order(this, a, Duty.Leave, this.wayOut(a, ch, r.blastR)); }
          else b.order(this, a, Duty.Guard, b.duty === Duty.Leave ? b.post : nav.nearest(a.s.pos.x, a.s.pos.y, a.s.pos.z));
        } else if (b.duty !== Duty.Guard) b.order(this, a, Duty.Guard, this.spotFor(a, ch, 9));
        else b.order(this, a, Duty.Guard, b.post);
      } else if (a.index === defuser) {
        b.order(this, a, Duty.Defuse, chargeNode);
        b.goTo(ch.x, ch.z);
        if (d < 1.5 && !b.seen) b.act = true;
      } else if (defuser < 0) {
        // can't be stopped any more
        if (d < r.blastR + 6) { if (b.duty !== Duty.Leave) b.order(this, a, Duty.Leave, this.wayOut(a, ch, r.blastR)); }
        else if (b.duty !== Duty.Leave) b.order(this, a, Duty.Leave, nav.nearest(a.s.pos.x, a.s.pos.y, a.s.pos.z));
      } else if (b.duty !== Duty.Cover) b.order(this, a, Duty.Cover, this.spotFor(a, ch, foes ? 7 : 5));
      else b.order(this, a, Duty.Cover, b.post);
    }
  }

  /** Strike before the plant: get the charge to a site. */
  private siteObjectives(mt: Match): void {
    const ch = mt.charge, nav = this.nav;
    this.spots = null;
    this.squadPlan(mt);
    // nearest attacking bot fetches a dropped charge, nearest defender within reach watches over it
    let fetcher = -1, watcher = -1;
    if (ch.state === ChargeState.Dropped) {
      let bd = Infinity, wd = 30;
      for (const a of this.actors) {
        if (!a.brain || !a.alive) continue;
        const d = Math.hypot(a.s.pos.x - ch.x, a.s.pos.z - ch.z) - (a.brain.duty !== Duty.None ? 3 : 0);
        if (a.team === Team.Attack) { if (d < bd) { bd = d; fetcher = a.index; } }
        else if (d < wd) { wd = d; watcher = a.index; }
      }
    }
    // with four or more attacking, one goes a different way for the first part of the round: it holds the
    // middle or the far side, so the attack isn't always the whole squad through one door
    let lurker = -1, atk = 0;
    if (this.planSet && ch.state === ChargeState.Carried && mt.phaseEnd - this.tick > (mt.rules.roundS - 45) * TICK_RATE) {
      for (const a of this.actors) if (a.alive && a.team === Team.Attack) { atk++; if (a.brain && a.index !== ch.carrier) lurker = a.index; }
      if (atk < 4) lurker = -1;
    }
    const lead = this.planSet ? null : this.actors[ch.carrier];
    for (const a of this.actors) {
      const b = a.brain;
      if (!b || !a.alive) continue;
      b.act = false; b.goTo(NaN, NaN);
      b.hurry = a.team === Team.Attack && (a.index === ch.carrier || a.index === fetcher) && mt.phaseEnd - this.tick < 25 * TICK_RATE;
      if (a.team !== Team.Attack) {
        if (a.index === watcher) b.order(this, a, Duty.Guard, b.duty === Duty.Guard ? b.post : this.spotFor(a, ch, 8));
        else if (b.duty !== Duty.None) b.order(this, a, Duty.None, b.post);
        continue;
      }
      if (a.index === fetcher) {
        b.order(this, a, Duty.Carry, nav.nearest(ch.x, ch.y, ch.z));
        b.goTo(ch.x, ch.z);
        continue;
      }
      if (lead) {
        // the person with the charge hasn't shown which site yet: stay around them
        if (Math.hypot(nav.x[b.post] - lead.s.pos.x, nav.z[b.post] - lead.s.pos.z) > 8) b.order(this, a, Duty.None, this.besides(a, lead));
        continue;
      }
      if (a.index === lurker) {
        let far = -1, fd = -1;
        for (const name of this.map.pushTargets) {
          const i = nav.names.indexOf(name);
          if (i < 0) continue;
          const r = mt.plan === 0 ? this.map.look.siteRectA : this.map.look.siteRectB;
          const d = Math.hypot(nav.x[i] - (r[0] + r[2]) / 2, nav.z[i] - (r[1] + r[3]) / 2);
          // (the list also has the attackers' own spawn: no use there)
          if (Math.hypot(nav.x[i] - this.map.attackerSpawn.x, nav.z[i] - this.map.attackerSpawn.z) < 25) continue;
          if (d > fd) { fd = d; far = i; }
        }
        if (far >= 0) { b.order(this, a, Duty.None, far); continue; }
      }
      const site = this.nodesOnSite(mt.plan);
      if (!site.length) continue;
      const carrying = ch.state === ChargeState.Carried && ch.carrier === a.index;
      const post = this.siteAt(nav.x[b.post], nav.z[b.post]) === mt.plan ? b.post : site[(a.index * 5 + mt.round) % site.length];
      b.order(this, a, carrying ? Duty.Carry : Duty.None, post);
      // plant as soon as it's on the site and nobody is in sight
      if (carrying && this.siteAt(a.s.pos.x, a.s.pos.z) === mt.plan && !b.seen) b.act = true;
    }
  }

  /** A nav point within 9 m of someone, on the side they're headed (standing still: the enemy's side), away from the others with them. */
  private besides(a: Actor, lead: Actor): number {
    const nav = this.nav, p = lead.s.pos, v = lead.s.vel, ds = this.map.defenderSpawn;
    const going = Math.hypot(v.x, v.z) > 2;
    const fx = going ? v.x : ds.x0 + 2 * ds.dx - p.x, fz = going ? v.z : ds.z - p.z, fl = Math.hypot(fx, fz) || 1;
    let best = -1, bs = -Infinity;
    for (let i = 0; i < nav.n; i++) {
      const dx = nav.x[i] - p.x, dz = nav.z[i] - p.z, d = Math.hypot(dx, dz);
      if (d < 2.5 || d > 9 || Math.abs(nav.y[i] - p.y) > 2) continue;
      // in the same street, not the next one over
      if (!this.wallClear(p.x, p.y + 1.2, p.z, nav.x[i], nav.y[i] + 1.2, nav.z[i])) continue;
      let sc = (dx * fx + dz * fz) / fl + this.rng.range(0, 3);
      for (const o of this.actors) if (o !== a && o.alive && o.brain && o.team === a.team && Math.hypot(nav.x[i] - nav.x[o.brain.post], nav.z[i] - nav.z[o.brain.post]) < 2.5) sc -= 6;
      if (sc > bs) { bs = sc; best = i; }
    }
    return best >= 0 ? best : nav.nearest(p.x, p.y, p.z);
  }

  /** Buy phase: you can walk around your spawn but not out of it. */
  private keepInSpawn(a: Actor): void {
    const p = a.s.pos, v = a.s.vel;
    if (this.match?.kind === 'retake' || this.match?.kind === 'duel') {
      // guards hold their spot on site, retakers theirs: a couple of metres of room
      const dx = p.x - a.holdX, dz = p.z - a.holdZ, d = Math.hypot(dx, dz);
      if (d > 2) { p.x = a.holdX + (dx / d) * 2; p.z = a.holdZ + (dz / d) * 2; v.x = 0; v.z = 0; }
      return;
    }
    let R: { x0: number; x1: number; z0: number; z1: number } = this.map.spawnRoom;
    if (a.team !== Team.Attack) {
      const ds = this.map.defenderSpawn, xa = ds.x0, xb = ds.x0 + 4 * ds.dx;
      R = { x0: Math.min(xa, xb) - 2.5, x1: Math.max(xa, xb) + 2.5, z0: ds.z - 3, z1: ds.z + 3 };
    }
    if (p.x < R.x0) { p.x = R.x0; if (v.x < 0) v.x = 0; } else if (p.x > R.x1) { p.x = R.x1; if (v.x > 0) v.x = 0; }
    if (p.z < R.z0) { p.z = R.z0; if (v.z < 0) v.z = 0; } else if (p.z > R.z1) { p.z = R.z1; if (v.z > 0) v.z = 0; }
  }

  // ------------------------------------------------------------ smoke

  private stepSmokes(): void {
    const sm = this.smokes, t = this.tick;
    for (let i = 0; i < sm.cap; i++) {
      if (sm.landTick[i] === t && sm.endTick[i] > t) { const e = this.events.push(Ev.Land, sm.owner[i]); this.events.target[e] = i; }
    }
    if (!this.match) {
      // practice: smokes come back on their own
      for (const a of this.actors) {
        if (a.load.smokes >= 2) { a.smokeRecharge = 0; continue; }
        a.smokeRecharge += TICK_DT;
        if (a.smokeRecharge >= 10) { a.smokeRecharge = 0; a.load.smokes++; }
      }
    }
  }

  /**
   * Ability button: ready the smoke (gun away), press again to put it back.
   * While ready, a fire press throws it at what you're aiming at.
   */
  private stepAbility(a: Actor, c: InputCommand, pressed: number, blocked: boolean): boolean {
    // multiplayer client: the host readies and throws smokes; its updates say when the smoke is out
    if (this.net === 'client') return a.abilityOut || a.abilityBusy > 0;
    if (a.abilityBusy > 0) { a.abilityBusy -= TICK_DT; if (a.abilityBusy < 0) a.abilityBusy = 0; }
    if (pressed & BTN_ABILITY) {
      if (a.abilityOut) { a.abilityOut = false; this.abilityEv(a, false); }
      else if (a.load.smokes > 0 && a.abilityBusy === 0) {
        a.abilityOut = true; a.w.reloadT = 0; this.abilityEv(a, true);
      }
    }
    if ((pressed & BTN_SWAP) && a.abilityOut) { a.abilityOut = false; this.abilityEv(a, false); }
    if (!a.abilityOut) return a.abilityBusy > 0;
    if ((pressed & BTN_FIRE) && !blocked && a.load.smokes > 0) {
      const p = a.s;
      eyePos(p, smokeEye);
      const ox = smokeEye.x, oy = smokeEye.y - 0.15, oz = smokeEye.z;
      smokeTarget(this.world, ox, oy + 0.15, oz, c.yaw, c.pitch, this.smokes.def.range, smokeAt);
      const slot = this.smokes.cast(a.index, this.tick, ox, oy, oz, smokeAt.x, smokeAt.y, smokeAt.z);
      a.load.smokes--;
      a.abilityOut = false;
      a.abilityBusy = this.smokes.def.recoverMs / 1000;
      a.w.equipTotal = a.w.equipT = this.defs[a.w.current].equipMs / 1000;
      a.w.triggerPrev = true; // the throw's press doesn't also fire the gun
      const e = this.events.push(Ev.Cast, a.index); this.events.target[e] = slot;
    }
    return true;
  }

  private abilityEv(a: Actor, out: boolean): void {
    const e = this.events.push(Ev.Ability, a.index); if (out) this.events.flags[e] = 1;
  }

  private updateDummies(): void {
    const dm = this.map.dummies;
    for (let i = 0; i < dm.length; i++) {
      this.dummyPos[i * 2] = this.dummyX(i, this.tick);
      this.dummyPos[i * 2 + 1] = dm[i].z;
    }
  }
  /** Range dummy i's x at sim time t (ticks). */
  private dummyX(i: number, t: number): number {
    const d = this.map.dummies[i];
    return d.x + d.strafeAmp * Math.sin(t * TICK_DT * d.strafeHz * Math.PI * 2);
  }

  /** A gun's numbers, by gun id. */
  gunDef(gun: number): WeaponDef { return this.defs[gun]; }
  /** The numbers of the gun an actor has in a slot (default: in hand). */
  defOf(a: Actor, slot: Slot = a.w.slot): WeaponDef { return this.defs[a.w.gun[slot]]; }

  private stepWeapon(a: Actor, c: InputCommand, buying: boolean): void {
    const w = a.w, ev = this.events;
    const pressed = c.buttons & ~a.prevBtn;
    a.prevBtn = c.buttons;
    // the smoke in hand takes the fire button
    const busy = this.stepAbility(a, c, pressed, buying);
    if (a.s.sprinting) w.sprintBlock = (this.standard ? 120 : this.tuning.fire.sprintToFireMs) / 1000;
    if (pressed & BTN_SWAP) {
      const to = w.slot === Slot.Rifle ? Slot.Pistol : Slot.Rifle;
      if (w.startSwap(to, this.defs[w.gun[to]])) { const e = ev.push(Ev.Swap, a.index); ev.slot[e] = w.gun[to]; }
    }
    if (this.bottomless) {
      // spare ammo stays full: only the magazine ever needs reloading
      for (let s = 0; s < 2; s++) w.reserve[s] = this.defs[w.gun[s]].reserve;
    }
    // the gun in hand is completely empty: draw the other one rather than click on nothing
    {
      const s = w.slot, o = s === Slot.Rifle ? Slot.Pistol : Slot.Rifle;
      if (w.mag[s] <= 0 && w.reserve[s] <= 0 && w.reloadT <= 0 && w.equipT <= 0 && !a.abilityOut &&
        w.has(o) && w.mag[o] + w.reserve[o] > 0 && w.startSwap(o, this.defs[w.gun[o]])) {
        const e = ev.push(Ev.Swap, a.index); ev.slot[e] = w.gun[o];
        const e2 = ev.push(Ev.OutOfAmmo, a.index); ev.slot[e2] = w.gun[o];
      }
    }
    if (pressed & BTN_RELOAD || w.reloadDue) {
      if (w.startReload(this.defs[w.current])) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.current; }
    }
    const def = this.defs[w.current];
    // a press while sprinting still counts: the sprint-to-fire delay holds the shot back, and the tap is kept until it can go
    const trigger = (c.buttons & BTN_FIRE) !== 0 && !busy && !buying;
    const r = w.tick(def, TICK_DT, trigger);
    if (r === 2) {
      const e = ev.push(Ev.Dry, a.index); ev.slot[e] = w.current;
      if (w.startReload(def)) { const e2 = ev.push(Ev.Reload, a.index); ev.slot[e2] = w.current; }
    } else if (r === 1) {
      this.fireShot(a, c, def);
      if (w.mag[w.slot] === 0 && w.startReload(def)) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.current; }
    }
    const sp = a.s;
    // crouched shots are steadier
    w.spread = spreadFor(def, w.bloom, Math.hypot(sp.vel.x, sp.vel.z), sp.grounded, adsWeight(def, a.ads, a.adsTicks),
      this.move.accurateBelow, this.move.runSpeed) * (1 - 0.3 * sp.crouch);
  }

  private fireShot(a: Actor, c: InputCommand, def: WeaponDef): void {
    const w = a.w, p = a.s;
    a.lastShotTick = this.tick;
    const spread = spreadFor(def, w.bloom, Math.hypot(p.vel.x, p.vel.z), p.grounded, adsWeight(def, a.ads, a.adsTicks),
      this.move.accurateBelow, this.move.runSpeed) * (1 - 0.3 * p.crouch) * DEG;
    const pellets = def.pellets > 1 ? def.pellets : 1;
    for (let k = 0; k < pellets; k++) {
      // cone sample: a single bullet is weighted toward the centre, pellets fill the cone evenly
      const u = this.rng.next();
      const r = spread * (pellets > 1 ? Math.sqrt(u) : u), th = this.rng.next() * Math.PI * 2;
      let pitch = c.pitch + w.recoilP * DEG + r * Math.sin(th);
      const cpi = Math.cos(c.pitch);
      const yaw = c.yaw + w.recoilY * DEG + (r * Math.cos(th)) / (cpi > 0.2 ? cpi : 0.2);
      if (pitch > 1.55) pitch = 1.55; else if (pitch < -1.55) pitch = -1.55;
      const cp = Math.cos(pitch);
      sDir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      eyePos(p, sOrigin);
      // from where your screen showed you standing: the crosshair was on target from there
      if (this.at(a.index, a.selfAt)) sOrigin.set(past[0] + past[4], past[1] + eyeHeight(p), past[2] + past[5]);
      this.resolveShot(a, def, k > 0);
    }
    w.kick(def, a.ads);
  }

  /** Traces one bullet along sDir from sOrigin and applies its hit. */
  private resolveShot(a: Actor, def: WeaponDef, pellet: boolean): void {
    const w = a.w, ev = this.events;
    a.guardUntil = 0; // firing ends spawn protection
    let h = this.trace(sOrigin, sDir, a.index, a.squad, 250);
    // through cover: a bullet that hits a wall or crate thin enough for its gun carries on, weaker
    let through = 1;
    const depth = PEN_DEPTH[GUN_PEN[w.current] ?? 0];
    if (h.kind === 1 && depth > 0) {
      const entry = h.dist, exit = this.world.exitOfHit(sOrigin, sDir), thick = exit - entry;
      if (thick > 0.01 && thick <= depth) {
        penO.copy(sOrigin).addScaledVector(sDir, exit + 0.02);
        const h2 = this.trace(penO, sDir, a.index, a.squad, 250 - exit);
        if (h2.kind === 2 || h2.kind === 3) {
          through = 1 - (1 - PEN_KEEP) * (thick / depth);
          h2.dist += exit + 0.02;
          h = h2;
        } else {
          // nobody behind it: the shot still ends at the wall (and leaves its mark there)
          h = this.trace(sOrigin, sDir, a.index, a.squad, 250);
        }
      }
    }

    const e = ev.push(Ev.Shot, a.index);
    ev.slot[e] = w.current;
    if (pellet) ev.flags[e] |= EVF_PELLET;
    const v = ev.v, o = e * 9;
    v[o] = sOrigin.x; v[o + 1] = sOrigin.y; v[o + 2] = sOrigin.z;
    const end = h.kind ? h.dist : 250;
    v[o + 3] = sOrigin.x + sDir.x * end; v[o + 4] = sOrigin.y + sDir.y * end; v[o + 5] = sOrigin.z + sDir.z * end;
    v[o + 6] = h.normal.x; v[o + 7] = h.normal.y; v[o + 8] = h.normal.z;
    if (h.kind === 1) ev.flags[e] |= EVF_WORLD;
    // multiplayer client: draw your shot now; the host decides what it hit and says so
    if (this.net === 'client') return;
    if (h.kind === 2 || h.kind === 3) {
      ev.zone[e] = h.zone;
      const mult = h.zone === Zone.Head ? def.headMult : h.zone === Zone.Legs ? def.legMult : 1;
      const dmg = Math.round(def.damage * mult * falloff(def, h.dist) * through);
      ev.dmg[e] = dmg;
      if (h.zone === Zone.Head) ev.flags[e] |= EVF_HEAD;
      if (h.kind === 3) ev.target[e] = DUMMY_BASE + h.index;
      else {
        ev.target[e] = h.index;
        const t = this.actors[h.index];
        t.lastHitTick = this.tick; t.lastHitBy = a.index;
        // ("Can’t die in practice" is for the practice range: a match never asks)
        if (!t.godMode && !(!this.match && t === this.actors[0] && this.tuning.game.godMode)) {
          // shields soak up part of each hit until they run out
          let toHp = dmg;
          if (t.load.shield > 0) {
            const soak = Math.min(t.load.shield, Math.round(dmg * SHIELD_ABSORB));
            t.load.shield -= soak; toHp -= soak;
            ev.flags[e] |= EVF_SHIELD;
          }
          t.hp -= toHp;
        }
        if (t.hp <= 0) {
          ev.flags[e] |= EVF_KILL;
          this.kill(t, a, h.zone === Zone.Head);
        }
      }
    }
  }

  private kill(victim: Actor, killer: Actor, head: boolean): void {
    this.dropGun(victim);
    victim.hp = 0;
    victim.alive = false;
    victim.diedAt = this.tick;
    const secs = victim.team === Team.Attack ? this.tuning.game.respawnS : this.tuning.bots.respawnS;
    const mt = this.match;
    victim.respawnAt = !mt ? this.tick + Math.round(secs * TICK_RATE)
      : isRoundMode(mt.kind) ? 0x7fffffff : this.tick + Math.round(mt.rules.respawnS * TICK_RATE);
    victim.abilityOut = false;
    victim.deaths++;
    killer.kills++;
    if (head && killer !== victim) killer.heads++;
    if (mt && mt.phase === Phase.Live && this.foes(killer, victim)) {
      if (mt.kind === 'strike') killer.load.credits = Math.min(CREDIT_CAP, killer.load.credits + mt.rules.killCredits);
      else if (mt.kind === 'tdm') mt.score[killer.squad]++;
      else if (mt.kind === 'ladder') this.ladderKill(mt, killer);
      // deathmatch modes: a kill puts you back to full health for the next fight
      if (!isRoundMode(mt.kind) && killer.alive) killer.hp = 100;
    }
    victim.s.vel.set(0, 0, 0);
    const e = this.events.push(Ev.Kill, killer.index);
    this.events.target[e] = victim.index;
    if (head) this.events.flags[e] |= EVF_HEAD;
  }

  /**
   * Hitscan from o along unit d: nearest of living enemies (anyone outside `squad`,
   * not spawn-protected), your range dummies and the world. Results go in this.hit (reused).
   */
  trace(o: Vector3, d: Vector3, shooter: number, squad: number, far: number): TraceHit {
    const h = this.hit;
    h.kind = 0; h.index = -1; h.zone = Zone.None; h.dist = far;
    const actors = this.actors;
    // targets are hit where the shooter's screen showed them, not where they have moved to since
    const seen = actors[shooter]?.seenAt ?? NaN;
    for (let i = 0; i < actors.length; i++) {
      const t = actors[i];
      if (i === shooter || !t.alive || t.squad === squad || t.guardUntil > this.tick) continue;
      const ts = t.s, lo = ts.leanOff;
      const dist = this.at(i, seen) ? rayBody(o, d, past[0], past[1], past[2], zoneOut, past[3], past[4], past[5])
        : rayBody(o, d, ts.pos.x, ts.pos.y, ts.pos.z, zoneOut, ts.crouch, Math.cos(ts.yaw) * lo, -Math.sin(ts.yaw) * lo);
      if (dist < h.dist) { h.dist = dist; h.kind = 2; h.index = i; h.zone = zoneOut[0]; }
    }
    if (shooter === 0) {
      for (let i = 0; i < this.dummyCount; i++) {
        const dist = rayBody(o, d, seen === seen ? this.dummyX(i, seen) : this.dummyPos[i * 2], 0, this.dummyPos[i * 2 + 1], zoneOut);
        if (dist < h.dist) { h.dist = dist; h.kind = 3; h.index = i; h.zone = zoneOut[0]; }
      }
    }
    const tw = this.world.raycast(o, d, h.dist);
    if (tw < h.dist) {
      h.dist = tw; h.kind = 1; h.index = -1; h.zone = Zone.None;
      h.normal.copy(this.world.hitNormal);
    } else {
      h.normal.set(-d.x, -d.y, -d.z);
    }
    if (h.kind === 0) h.dist = Infinity;
    else h.point.copy(o).addScaledVector(d, h.dist);
    return h;
  }

  /** True if nothing in the world blocks the line between two points. */
  lineClear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    losD.set(bx - ax, by - ay, bz - az);
    const len = losD.length();
    if (len < 1e-4) return true;
    losD.multiplyScalar(1 / len);
    losO.set(ax, ay, az);
    if (this.smokes.blocks(this.tick, ax, ay, az, bx, by, bz)) return false;
    return this.world.raycast(losO, losD, len) >= len - 0.05;
  }

  /** The same, counting walls only: bullets go through smoke. */
  wallClear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    losD.set(bx - ax, by - ay, bz - az);
    const len = losD.length();
    if (len < 1e-4) return true;
    losD.multiplyScalar(1 / len);
    losO.set(ax, ay, az);
    return this.world.raycast(losO, losD, len) >= len - 0.05;
  }

  /** Deterministic digest of the world state, for replay tests. */
  hash(): number {
    let h = 2166136261 >>> 0;
    const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
    for (const a of this.actors) {
      mix(a.s.pos.x); mix(a.s.pos.y); mix(a.s.pos.z); mix(a.s.yaw); mix(a.hp); mix(a.kills); mix(a.deaths);
      mix(a.w.mag[0]); mix(a.w.mag[1]); mix(a.w.recoilP); mix(a.load.credits); mix(a.load.shield);
    }
    mix(this.events.written); mix(this.rng.state);
    return h;
  }
}

export { BODY };
