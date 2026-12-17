import { Vector3 } from 'three';
import { CollisionWorld } from './collision';
import { ATTACKER_SPAWN, DUMMIES, MAP_BOXES } from './map';
import type { Tuning } from '../config/tuning';
import {
  BTN_ADS, BTN_FIRE, BTN_RELOAD, BTN_SWAP, EYE_HEIGHT, PlayerState, TICK_DT, TICK_RATE,
  CommandRing, makeCommand, moveActor, type InputCommand,
} from './core';
import { BODY, rayBody, Zone } from './body';
import { Slot, WeaponState, spreadFor, type WeaponDef } from './weapons';
import { NavGraph } from './nav';
import { BotBrain, SKILLS, type Difficulty } from './bots';
import { Rng } from './rng';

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
  constructor(readonly index: number, readonly team: Team, readonly name: string) {}
}

export const enum Ev { Shot = 1, Reload = 2, Swap = 3, Dry = 4, Kill = 5, Respawn = 6 }
export const EVF_KILL = 1, EVF_WORLD = 2, EVF_HEAD = 4;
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

export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly nav: NavGraph;
  readonly actors: Actor[] = [];
  readonly player: PlayerState;
  readonly commands = new CommandRing();
  readonly events = new SimEvents();
  readonly rng: Rng;
  readonly dummyCount = DUMMIES.length;
  /** current and previous dummy x/z (y is 0); interpolated at render time */
  readonly dummyPos = new Float32Array(DUMMIES.length * 2);
  readonly dummyPrev = new Float32Array(DUMMIES.length * 2);
  readonly hit: TraceHit = { kind: 0, index: -1, zone: Zone.None, dist: Infinity, point: new Vector3(), normal: new Vector3() };
  readonly tuning: Tuning;
  private botCount = -1;
  private botDifficulty: Difficulty = 'normal';
  private defs: WeaponDef[];

  constructor(tuning: Tuning, world = new CollisionWorld(MAP_BOXES), seed = 1) {
    this.tuning = tuning;
    this.world = world;
    this.rng = new Rng(seed);
    this.nav = new NavGraph(world);
    this.defs = [tuning.weapons.rifle, tuning.weapons.pistol];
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
    const b = this.tuning.bots;
    const count = Math.max(0, Math.min(5, Math.round(b.count)));
    if (count === this.botCount && b.difficulty === this.botDifficulty) return;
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
      p.pos.set(ATTACKER_SPAWN.x, ATTACKER_SPAWN.y, ATTACKER_SPAWN.z);
      p.yaw = ATTACKER_SPAWN.yaw;
    } else {
      // defender spawn, spread along the back so bots don't stack
      const k = (a.index - 1) % 5;
      p.pos.set(-8 + k * 4 + this.rng.range(-0.5, 0.5), 0.1, -66 + this.rng.range(-1, 1));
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
    if (a.brain) a.brain.reset(this, a);
    this.events.push(Ev.Respawn, a.index);
  }

  /** Advances the world one fixed tick using the given player command. */
  step(cmd: InputCommand): void {
    this.dummyPrev.set(this.dummyPos);
    this.tick++;
    this.updateDummies();
    const actors = this.actors, m = this.tuning.movement;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a.alive) {
        a.s.prevPos.copy(a.s.pos); a.s.prevYaw = a.s.yaw;
        if (this.tick >= a.respawnAt) this.respawnActor(a);
        continue;
      }
      // the player plays the given command; a bot plays its own (a bot with no brain stands still)
      const c = i === 0 ? cmd : a.cmd;
      if (a.brain) a.brain.think(this, a);
      if (!moveActor(a.s, c, m, this.world, this.tick)) this.respawnActor(a);
      a.ads = (c.buttons & BTN_ADS) !== 0;
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.alive) this.stepWeapon(a, i === 0 ? cmd : a.cmd);
    }
  }

  private updateDummies(): void {
    const t = this.tick * TICK_DT;
    for (let i = 0; i < DUMMIES.length; i++) {
      const d = DUMMIES[i];
      this.dummyPos[i * 2] = d.x + d.strafeAmp * Math.sin(t * d.strafeHz * Math.PI * 2);
      this.dummyPos[i * 2 + 1] = d.z;
    }
  }

  def(slot: Slot): WeaponDef { return this.defs[slot]; }

  private stepWeapon(a: Actor, c: InputCommand): void {
    const w = a.w, ev = this.events;
    const pressed = c.buttons & ~a.prevBtn;
    a.prevBtn = c.buttons;
    if (a.s.sprinting) w.sprintBlock = this.tuning.fire.sprintToFireMs / 1000;
    if (pressed & BTN_SWAP) {
      const to = w.slot === Slot.Rifle ? Slot.Pistol : Slot.Rifle;
      if (w.startSwap(to, this.defs[to])) { const e = ev.push(Ev.Swap, a.index); ev.slot[e] = to; }
    }
    if (pressed & BTN_RELOAD) {
      if (w.startReload(this.defs[w.slot])) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.slot; }
    }
    const def = this.defs[w.slot];
    const trigger = (c.buttons & BTN_FIRE) !== 0 && !a.s.sprinting;
    const r = w.tick(def, TICK_DT, trigger);
    if (r === 2) {
      const e = ev.push(Ev.Dry, a.index); ev.slot[e] = w.slot;
      if (w.startReload(def)) { const e2 = ev.push(Ev.Reload, a.index); ev.slot[e2] = w.slot; }
    } else if (r === 1) {
      this.fireShot(a, c, def);
      if (w.mag[w.slot] === 0 && w.startReload(def)) { const e = ev.push(Ev.Reload, a.index); ev.slot[e] = w.slot; }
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
    const w = a.w, p = a.s, ev = this.events;
    a.lastShotTick = this.tick;
    const spread = spreadFor(def, w.bloom, Math.hypot(p.vel.x, p.vel.z), p.grounded, a.ads,
      this.tuning.movement.accurateBelow, this.tuning.movement.runSpeed) * DEG;
    // cone sample, weighted toward the centre
    const r = spread * this.rng.next(), th = this.rng.next() * Math.PI * 2;
    let pitch = c.pitch + w.recoilP * DEG + r * Math.sin(th);
    const cpi = Math.cos(c.pitch);
    const yaw = c.yaw + w.recoilY * DEG + (r * Math.cos(th)) / (cpi > 0.2 ? cpi : 0.2);
    if (pitch > 1.55) pitch = 1.55; else if (pitch < -1.55) pitch = -1.55;
    const cp = Math.cos(pitch);
    sDir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    sOrigin.set(p.pos.x, p.pos.y + EYE_HEIGHT, p.pos.z);
    const h = this.trace(sOrigin, sDir, a.index, a.team, 250);

    const e = ev.push(Ev.Shot, a.index);
    ev.slot[e] = w.slot;
    const v = ev.v, o = e * 9;
    v[o] = sOrigin.x; v[o + 1] = sOrigin.y; v[o + 2] = sOrigin.z;
    const end = h.kind ? h.dist : 250;
    v[o + 3] = sOrigin.x + sDir.x * end; v[o + 4] = sOrigin.y + sDir.y * end; v[o + 5] = sOrigin.z + sDir.z * end;
    v[o + 6] = h.normal.x; v[o + 7] = h.normal.y; v[o + 8] = h.normal.z;
    if (h.kind === 1) ev.flags[e] |= EVF_WORLD;
    if (h.kind === 2 || h.kind === 3) {
      ev.zone[e] = h.zone;
      const mult = h.zone === Zone.Head ? def.headMult : h.zone === Zone.Legs ? def.legMult : 1;
      const dmg = Math.round(def.damage * mult);
      ev.dmg[e] = dmg;
      if (h.zone === Zone.Head) ev.flags[e] |= EVF_HEAD;
      if (h.kind === 3) ev.target[e] = DUMMY_BASE + h.index;
      else {
        ev.target[e] = h.index;
        const t = this.actors[h.index];
        t.lastHitTick = this.tick; t.lastHitBy = a.index;
        if (!t.godMode) t.hp -= dmg;
        if (t.hp <= 0) {
          ev.flags[e] |= EVF_KILL;
          this.kill(t, a, h.zone === Zone.Head);
        }
      }
    }
    w.kick(def, a.ads);
  }

  private kill(victim: Actor, killer: Actor, head: boolean): void {
    victim.hp = 0;
    victim.alive = false;
    victim.diedAt = this.tick;
    const secs = victim.team === Team.Attack ? this.tuning.game.respawnS : this.tuning.bots.respawnS;
    victim.respawnAt = this.tick + Math.round(secs * TICK_RATE);
    victim.deaths++;
    killer.kills++;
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
    return this.world.raycast(losO, losD, len) >= len - 0.05;
  }

  /** Deterministic digest of the world state, for replay tests. */
  hash(): number {
    let h = 2166136261 >>> 0;
    const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
    for (const a of this.actors) {
      mix(a.s.pos.x); mix(a.s.pos.y); mix(a.s.pos.z); mix(a.s.yaw); mix(a.hp); mix(a.kills); mix(a.deaths);
      mix(a.w.mag[0]); mix(a.w.mag[1]); mix(a.w.recoilP);
    }
    mix(this.events.written); mix(this.rng.state);
    return h;
  }
}

export { BODY };
