import { Vector3 } from 'three';
import { CollisionWorld } from './collision';
import { MAP, type MapDef } from './map';
import type { Tuning } from '../config/tuning';
import {
  BTN_ABILITY, BTN_ADS, BTN_FIRE, BTN_RELOAD, BTN_SWAP, EYE_HEIGHT, PlayerState, TICK_DT, TICK_RATE,
  CommandRing, makeCommand, moveActor, type InputCommand,
} from './core';
import { BODY, rayBody, Zone } from './body';
import { GUN_KEYS, Gun, Slot, WeaponState, falloff, spreadFor, type WeaponDef } from './weapons';
import { NavGraph } from './nav';
import { BotBrain, SKILLS, type Difficulty } from './bots';
import { Rng } from './rng';
import { SMOKE_DEFAULTS, Smokes, smokeTarget } from './smoke';
import {
  Loadout, Match, Phase, READY, RULES_DEFAULTS, SHIELD_ABSORB, applyBuy, botBuy,
  type MatchRules,
} from './match';

export * from './core';

const DEG = Math.PI / 180;

export const enum Team { Attack = 0, Defend = 1 }

/** One character in the world: the player (index 0) or a bot. */
export class Actor {
  readonly s = new PlayerState();
  readonly w = new WeaponState();
  /** the bot's own command for this tick (unused for the player) */
  readonly cmd: InputCommand = makeCommand();
  hp = 100;
  alive = true;
  respawnAt = 0;
  diedAt = -999;
  kills = 0;
  deaths = 0;
  godMode = false;
  ads = false;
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
  constructor(readonly index: number, readonly team: Team, readonly name: string) {}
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
}
export const EVF_KILL = 1, EVF_WORLD = 2, EVF_HEAD = 4, EVF_SHIELD = 8, EVF_SELL = 16;
/** a shotgun's second and later pellets: draw the tracer and hit, skip the sound and kick */
export const EVF_PELLET = 32;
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
const sOrigin = new Vector3();
const sDir = new Vector3();
const losO = new Vector3();
const losD = new Vector3();
const smokeAt = new Vector3();

export type Mode = 'practice' | 'match';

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
  mode: Mode = 'practice';
  match: Match | null = null;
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
    this.defs = GUN_KEYS.map((k) => tuning.weapons[k]);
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

  /** Puts the player back at attacker spawn, alive and reloaded. */
  respawn(): void { this.respawnActor(this.actors[0]); }

  /** Makes the bot roster match tuning.bots (count and difficulty). Only allocates when it changes. */
  syncBots(): void {
    if (this.match) return; // a match keeps the roster it started with
    const b = this.tuning.bots;
    this.roster(b.count, b.difficulty);
  }

  private roster(n: number, difficulty: Difficulty, force = false): void {
    const b = { difficulty };
    const count = Math.max(0, Math.min(5, Math.round(n)));
    if (!force && count === this.botCount && b.difficulty === this.botDifficulty) return;
    this.botCount = count; this.botDifficulty = b.difficulty;
    this.actors.length = 1;
    const posts = this.nav.posts.slice();
    // shuffle posts so each match sets up differently (deterministic from the seed)
    for (let i = posts.length - 1; i > 0; i--) { const j = this.rng.int(i + 1); const t = posts[i]; posts[i] = posts[j]; posts[j] = t; }
    for (let i = 0; i < count; i++) {
      const a = new Actor(i + 1, Team.Defend, `Bot ${i + 1}`);
      a.brain = new BotBrain(SKILLS[b.difficulty] ?? SKILLS.normal, posts[i % posts.length]);
      this.actors.push(a);
      this.respawnActor(a);
    }
  }

  respawnActor(a: Actor): void {
    const p = a.s;
    if (a.team === Team.Attack) {
      const sp = this.map.attackerSpawn;
      p.pos.set(sp.x, sp.y, sp.z);
      p.yaw = sp.yaw;
    } else {
      // defender spawn, spread along the back so bots don't stack
      const k = (a.index - 1) % 5;
      const ds = this.map.defenderSpawn;
      p.pos.set(ds.x0 + k * ds.dx + this.rng.range(-0.5, 0.5), 0.1, ds.z + this.rng.range(-1, 1));
      p.yaw = 0;
    }
    p.prevPos.copy(p.pos);
    p.prevYaw = p.yaw;
    p.vel.set(0, 0, 0);
    p.pitch = 0;
    p.grounded = false;
    p.sprinting = false;
    a.hp = 100;
    a.alive = true;
    a.w.refill(this.defs);
    a.prevBtn = 0;
    a.abilityOut = false; a.abilityBusy = 0;
    if (!this.match) { a.load.smokes = 2; a.load.shield = 0; }
    if (a.brain) a.brain.reset(this, a);
    this.events.push(Ev.Respawn, a.index);
  }

  /** Advances the world one fixed tick using the given player command. */
  step(cmd: InputCommand): void {
    this.dummyPrev.set(this.dummyPos);
    this.tick++;
    this.updateDummies();
    const actors = this.actors, m = this.tuning.movement, match = this.match;
    if (match) this.stepMatch(match, cmd);
    const buying = match !== null && match.phase === Phase.Buy;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a.alive) {
        a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw;
        if (!match && this.tick >= a.respawnAt) this.respawnActor(a);
        continue;
      }
      // the player plays the given command; a bot plays its own (a bot with no brain stands still)
      const c = i === 0 ? cmd : a.cmd;
      if (a.brain) {
        if (buying) { c.moveX = 0; c.moveY = 0; c.buttons = 0; c.yaw = a.s.yaw; c.pitch = 0; }
        else a.brain.think(this, a);
      }
      if (!moveActor(a.s, c, m, this.world, this.tick)) this.respawnActor(a);
      if (buying) this.keepInSpawn(a);
      a.ads = (c.buttons & BTN_ADS) !== 0;
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.alive) this.stepWeapon(a, i === 0 ? cmd : a.cmd, buying);
    }
    this.stepSmokes();
  }

  // ------------------------------------------------------------ match

  /** Starts a 5-round match against bots, from round 1 with starting money. */
  startMatch(bots: number, difficulty: Difficulty, rules: MatchRules = RULES_DEFAULTS): void {
    this.mode = 'match';
    this.match = new Match(rules);
    this.roster(bots, difficulty, true);
    for (const a of this.actors) {
      a.kills = 0; a.deaths = 0;
      a.load.credits = rules.startCredits; a.load.shield = 0; a.load.smokes = 0;
      a.w.owned = 2;
      a.alive = false; // everyone comes back at the buy phase with pistols
    }
    this.beginBuy();
  }

  /** Back to the practice range: respawns on, free smokes, the bots from tuning. */
  startPractice(): void {
    this.mode = 'practice';
    this.match = null;
    this.smokes.clear();
    this.roster(this.tuning.bots.count, this.tuning.bots.difficulty, true);
    for (const a of this.actors) { a.kills = 0; a.deaths = 0; a.w.owned = 3; a.w.gun[0] = Gun.Rifle; a.load.credits = 0; this.respawnActor(a); }
  }

  /** Refill the guns an actor carries and hold the best. */
  refillGuns(a: Actor): void { a.w.refill(this.defs, a.w.owned); }

  private beginBuy(): void {
    const mt = this.match!;
    mt.phase = Phase.Buy;
    mt.phaseEnd = this.tick + Math.round(mt.rules.buyS * TICK_RATE);
    this.smokes.clear();
    for (const a of this.actors) {
      const L = a.load;
      if (!a.alive) { a.w.owned = 2; L.shield = 0; } // died: back to a pistol, no shield
      L.bought.fill(0);
      L.shieldBefore = L.shield; L.ownedBefore = a.w.owned; L.gunBefore = a.w.gun[0];
      if (L.smokes < 1) L.smokes = 1; // one free smoke every round
      this.respawnActor(a);
    }
    for (const a of this.actors) if (a.brain) botBuy(this, a);
    const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Buy;
  }

  private stepMatch(mt: Match, cmd: InputCommand): void {
    const t = this.tick;
    if (mt.phase === Phase.Buy) {
      const you = this.actors[0];
      if (cmd.buy === READY) { if (mt.phaseEnd > t + 3 * TICK_RATE) mt.phaseEnd = t + 3 * TICK_RATE; }
      else if (cmd.buy && you.alive && applyBuy(this, you, cmd.buy)) {
        const e = this.events.push(Ev.Buy, 0); this.events.slot[e] = cmd.buy & 0x7f;
        if (cmd.buy & 0x80) this.events.flags[e] |= EVF_SELL;
      }
      if (t >= mt.phaseEnd) {
        mt.phase = Phase.Live;
        mt.phaseEnd = t + Math.round(mt.rules.roundS * TICK_RATE);
        for (const a of this.actors) a.load.bought.fill(0);
        const e = this.events.push(Ev.Phase, -1); this.events.zone[e] = Phase.Live;
      }
    } else if (mt.phase === Phase.Live) {
      let atk = 0, def = 0;
      for (const a of this.actors) if (a.alive) { if (a.team === Team.Attack) atk++; else def++; }
      if (def === 0 && this.actors.length > 1) this.endRound(mt, Team.Attack, 0);
      else if (atk === 0) this.endRound(mt, Team.Defend, 0);
      else if (t >= mt.phaseEnd) this.endRound(mt, Team.Defend, 1);
    } else if (mt.phase === Phase.End) {
      if (t >= mt.phaseEnd) { mt.round++; this.beginBuy(); }
    }
  }

  private endRound(mt: Match, winner: Team, reason: number): void {
    const r = mt.rules;
    mt.score[winner]++;
    mt.lastWinner = winner; mt.lastReason = reason;
    const loser = 1 - winner;
    mt.lossStreak[winner] = 0;
    const bonus = Math.min(2, mt.lossStreak[loser]) * r.lossBonus;
    mt.lossStreak[loser]++;
    for (const a of this.actors) {
      const L = a.load;
      L.credits = Math.min(9000, L.credits + (a.team === winner ? r.winCredits : r.lossCredits + bonus));
    }
    if (mt.score[winner] >= r.winRounds) { mt.phase = Phase.Over; mt.winner = winner; }
    else { mt.phase = Phase.End; mt.phaseEnd = this.tick + Math.round(r.endS * TICK_RATE); }
    const e = this.events.push(Ev.Phase, -1);
    this.events.zone[e] = mt.phase; this.events.target[e] = winner; this.events.slot[e] = reason;
  }

  /** Buy phase: you can walk around the spawn room but not out of it. */
  private keepInSpawn(a: Actor): void {
    if (a.team !== Team.Attack) return;
    const p = a.s.pos, v = a.s.vel, R = this.map.spawnRoom;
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
      const ox = p.pos.x, oy = p.pos.y + EYE_HEIGHT - 0.15, oz = p.pos.z;
      smokeTarget(this.world, ox, oy + 0.15, oz, c.yaw, c.pitch, this.smokes.def.range, smokeAt);
      const slot = this.smokes.cast(a.index, this.tick, ox, oy, oz, smokeAt.x, smokeAt.y, smokeAt.z);
      a.load.smokes--;
      a.abilityOut = false;
      a.abilityBusy = this.smokes.def.recoverMs / 1000;
      a.w.equipTotal = a.w.equipT = this.defs[a.w.slot].equipMs / 1000;
      a.w.triggerPrev = true; // the throw's press doesn't also fire the gun
      const e = this.events.push(Ev.Cast, a.index); this.events.target[e] = slot;
    }
    return true;
  }

  private abilityEv(a: Actor, out: boolean): void {
    const e = this.events.push(Ev.Ability, a.index); if (out) this.events.flags[e] = 1;
  }

  private updateDummies(): void {
    const t = this.tick * TICK_DT;
    const dm = this.map.dummies;
    for (let i = 0; i < dm.length; i++) {
      const d = dm[i];
      this.dummyPos[i * 2] = d.x + d.strafeAmp * Math.sin(t * d.strafeHz * Math.PI * 2);
      this.dummyPos[i * 2 + 1] = d.z;
    }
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
    if (a.s.sprinting) w.sprintBlock = this.tuning.fire.sprintToFireMs / 1000;
    if (pressed & BTN_SWAP) {
      const to = w.slot === Slot.Rifle ? Slot.Pistol : Slot.Rifle;
      if (w.startSwap(to, this.defs[w.gun[to]])) { const e = ev.push(Ev.Swap, a.index); ev.slot[e] = w.gun[to]; }
    }
    if (pressed & BTN_RELOAD) {
      if (w.startReload(this.defs[w.current])) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.current; }
    }
    const def = this.defs[w.current];
    const trigger = (c.buttons & BTN_FIRE) !== 0 && !a.s.sprinting && !busy && !buying;
    const r = w.tick(def, TICK_DT, trigger);
    if (r === 2) {
      const e = ev.push(Ev.Dry, a.index); ev.slot[e] = w.current;
      if (w.startReload(def)) { const e2 = ev.push(Ev.Reload, a.index); ev.slot[e2] = w.current; }
    } else if (r === 1) {
      this.fireShot(a, c, def);
      if (w.mag[w.slot] === 0 && w.startReload(def)) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.current; }
    }
    const sp = a.s;
    w.spread = spreadFor(def, w.bloom, Math.hypot(sp.vel.x, sp.vel.z), sp.grounded, a.ads,
      this.tuning.movement.accurateBelow, this.tuning.movement.runSpeed);
  }

  /** Current aim direction of an actor including recoil (no spread), into out. */
  aimDir(a: Actor, c: InputCommand, out: Vector3): Vector3 {
    const yaw = c.yaw + a.w.recoilY * DEG, pitch = c.pitch + a.w.recoilP * DEG;
    const cp = Math.cos(pitch);
    return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
  }

  private fireShot(a: Actor, c: InputCommand, def: WeaponDef): void {
    const w = a.w, p = a.s;
    a.lastShotTick = this.tick;
    const spread = spreadFor(def, w.bloom, Math.hypot(p.vel.x, p.vel.z), p.grounded, a.ads,
      this.tuning.movement.accurateBelow, this.tuning.movement.runSpeed) * DEG;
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
      sOrigin.set(p.pos.x, p.pos.y + EYE_HEIGHT, p.pos.z);
      this.resolveShot(a, def, k > 0);
    }
    w.kick(def, a.ads);
  }

  /** Traces one bullet along sDir from sOrigin and applies its hit. */
  private resolveShot(a: Actor, def: WeaponDef, pellet: boolean): void {
    const w = a.w, ev = this.events;
    const h = this.trace(sOrigin, sDir, a.index, a.team, 250);

    const e = ev.push(Ev.Shot, a.index);
    ev.slot[e] = w.current;
    if (pellet) ev.flags[e] |= EVF_PELLET;
    const v = ev.v, o = e * 9;
    v[o] = sOrigin.x; v[o + 1] = sOrigin.y; v[o + 2] = sOrigin.z;
    const end = h.kind ? h.dist : 250;
    v[o + 3] = sOrigin.x + sDir.x * end; v[o + 4] = sOrigin.y + sDir.y * end; v[o + 5] = sOrigin.z + sDir.z * end;
    v[o + 6] = h.normal.x; v[o + 7] = h.normal.y; v[o + 8] = h.normal.z;
    if (h.kind === 1) ev.flags[e] |= EVF_WORLD;
    if (h.kind === 2 || h.kind === 3) {
      ev.zone[e] = h.zone;
      const mult = h.zone === Zone.Head ? def.headMult : h.zone === Zone.Legs ? def.legMult : 1;
      const dmg = Math.round(def.damage * mult * falloff(def, h.dist));
      ev.dmg[e] = dmg;
      if (h.zone === Zone.Head) ev.flags[e] |= EVF_HEAD;
      if (h.kind === 3) ev.target[e] = DUMMY_BASE + h.index;
      else {
        ev.target[e] = h.index;
        const t = this.actors[h.index];
        t.lastHitTick = this.tick; t.lastHitBy = a.index;
        if (!t.godMode) {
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
    victim.hp = 0;
    victim.alive = false;
    victim.diedAt = this.tick;
    const secs = victim.team === Team.Attack ? this.tuning.game.respawnS : this.tuning.bots.respawnS;
    victim.respawnAt = this.match ? 0x7fffffff : this.tick + Math.round(secs * TICK_RATE);
    victim.abilityOut = false;
    victim.deaths++;
    killer.kills++;
    const mt = this.match;
    if (mt && mt.phase === Phase.Live && killer.team !== victim.team) {
      killer.load.credits = Math.min(9000, killer.load.credits + mt.rules.killCredits);
    }
    victim.s.vel.set(0, 0, 0);
    const e = this.events.push(Ev.Kill, killer.index);
    this.events.target[e] = victim.index;
    if (head) this.events.flags[e] |= EVF_HEAD;
  }

  /**
   * Hitscan from o along unit d: nearest of living enemies, range dummies and the
   * world. Results go in this.hit (reused).
   */
  trace(o: Vector3, d: Vector3, shooter: number, team: number, far: number): TraceHit {
    const h = this.hit;
    h.kind = 0; h.index = -1; h.zone = Zone.None; h.dist = far;
    const actors = this.actors;
    for (let i = 0; i < actors.length; i++) {
      const t = actors[i];
      if (i === shooter || !t.alive || t.team === team) continue;
      const dist = rayBody(o, d, t.s.pos.x, t.s.pos.y, t.s.pos.z, zoneOut);
      if (dist < h.dist) { h.dist = dist; h.kind = 2; h.index = i; h.zone = zoneOut[0]; }
    }
    if (team === Team.Attack) {
      for (let i = 0; i < this.dummyCount; i++) {
        const dist = rayBody(o, d, this.dummyPos[i * 2], 0, this.dummyPos[i * 2 + 1], zoneOut);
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
