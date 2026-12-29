import { BTN_ABILITY, BTN_ACT, BTN_ADS, BTN_CROUCH, BTN_FIRE, BTN_JUMP, BTN_RELOAD, BTN_SPRINT, BTN_WALK, EYE_HEIGHT, TICK_DT, TICK_RATE, eyeHeight } from './core';
import { aimPoint } from './body';
import { Vector3 } from 'three';
const aimAt = new Vector3(), seeH = new Vector3(), seeC = new Vector3();
import { BODY } from './body';
import type { Actor, Sim } from './sim';

/**
 * Bot brains. A bot only ever writes an input command (stick, view angles,
 * buttons), exactly like a player's, and the sim moves and shoots for it with
 * the same code as yours. So bots can't move faster, turn instantly or shoot
 * more accurately than a person could with the same settings.
 *
 * Behaviour: walk to an assigned post and hold its angle; now and then peek a
 * nearby spot or push toward the attackers; on sight, wait out a reaction time,
 * then aim with an error that shrinks over time and shoot in bursts, stopping to
 * shoot or strafing depending on skill; when sight is lost, pre-aim the last seen
 * spot, then go and check it. A hit from behind makes it turn to the shooter;
 * gunfire nearby is heard, and so are running footsteps (walk to stay silent).
 * Bots work as a team: a sighting is called out to the squad, who turn to it and
 * may rotate to help; with an empty gun or low health a bot falls back behind
 * cover, reloads, and peeks again.
 *
 * Objectives (Strike, Retake): the match gives each bot a duty four times a second (sim.ts botObjectives).
 * A bot on a pressing duty (defuse, cover the defuse, stop a defuse, get out of the blast, carry the
 * charge) still shoots whoever it sees, but a noise only turns its head: it doesn't wander off to look.
 */

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface BotSkill {
  reactionMs: number;
  /** max turn speed, degrees per second */
  turnDegS: number;
  /** aim error when a target first appears, degrees */
  aimErrDeg: number;
  /** seconds for that error to shrink to a third */
  errTau: number;
  /** chance to aim for the head on each new sighting */
  headChance: number;
  /** fraction of recoil the bot pulls against */
  recoilComp: number;
  burstMin: number;
  burstMax: number;
  pauseMs: number;
  /** chance to stand still while shooting (counter-strafe) instead of moving */
  stopToShoot: number;
  /** horizontal field of view, degrees */
  fovDeg: number;
  /** chance, when a hold ends, to push toward the attackers */
  pushChance: number;
  holdMinS: number;
  holdMaxS: number;
  /** metres at which gunfire is heard */
  hearing: number;
  /** aim never settles closer than this: a slow wander, degrees */
  wobbleDeg: number;
  /** aim thrown off by this much when the bot takes a hit, degrees */
  flinchDeg: number;
  /** stick push while strafing in a fight: under 0.5 walks, 1 runs */
  strafePush: number;
  /** metres within which the bot spots you on sight (it still reacts to being shot from further) */
  spotRange: number;
  /** metres at which running footsteps are heard (walking is silent) */
  footsteps: number;
  /** chance to go and help when a teammate calls out an enemy */
  rotateChance: number;
  /** chance to fall back to cover to reload or when hurt, instead of standing in the open */
  coverChance: number;
  /** aim trails a moving target by this long, seconds: keep moving and you are harder to hit */
  trackLag: number;
  /** a target that slipped out of sight for a moment and is back: share of the usual reaction time */
  reacquire: number;
  /** ticks between taps of a gun that fires once per pull */
  tapTicks: number;
  /** seconds of a defuse it takes a guard to notice the sound and act on it */
  defuseHearS: number;
  /** chance (rolled once a round) to use its smoke to cover a defuse */
  smokeChance: number;
}

/**
 * How much worse a bot aims and reacts at distance d (1 up close). A thumb on glass
 * can't hold a 1-pixel target, so bots shouldn't either: past ~12 m their wander,
 * first-sight error and reaction time all grow with range.
 */
export function rangeMul(d: number): number { return 1 + Math.max(0, d - 12) / 16; }

export const SKILLS: Record<Difficulty, BotSkill> = {
  easy: {
    reactionMs: 650, turnDegS: 200, aimErrDeg: 9.6, errTau: 0.8, headChance: 0.05, recoilComp: 0.25,
    burstMin: 2, burstMax: 3, pauseMs: 650, stopToShoot: 0.6, fovDeg: 95, pushChance: 0.2,
    holdMinS: 8, holdMaxS: 16, hearing: 20, wobbleDeg: 1.95, flinchDeg: 7, strafePush: 0.4, spotRange: 30,
    footsteps: 9, rotateChance: 0.2, coverChance: 0.3,
    trackLag: 0.06, reacquire: 0.8, tapTicks: 20, defuseHearS: 2.2, smokeChance: 0.1,
  },
  normal: {
    reactionMs: 450, turnDegS: 320, aimErrDeg: 6.8, errTau: 0.6, headChance: 0.1, recoilComp: 0.45,
    burstMin: 2, burstMax: 4, pauseMs: 470, stopToShoot: 0.85, fovDeg: 105, pushChance: 0.3,
    holdMinS: 6, holdMaxS: 14, hearing: 28, wobbleDeg: 1.2, flinchDeg: 5, strafePush: 0.45, spotRange: 40,
    footsteps: 13, rotateChance: 0.4, coverChance: 0.6,
    trackLag: 0.04, reacquire: 0.6, tapTicks: 14, defuseHearS: 1.2, smokeChance: 0.4,
  },
  hard: {
    reactionMs: 310, turnDegS: 440, aimErrDeg: 4.2, errTau: 0.42, headChance: 0.25, recoilComp: 0.7,
    burstMin: 3, burstMax: 5, pauseMs: 320, stopToShoot: 0.95, fovDeg: 120, pushChance: 0.5,
    holdMinS: 4, holdMaxS: 11, hearing: 40, wobbleDeg: 0.65, flinchDeg: 3, strafePush: 1, spotRange: 55,
    footsteps: 17, rotateChance: 0.6, coverChance: 0.85,
    trackLag: 0.025, reacquire: 0.45, tapTicks: 10, defuseHearS: 0.5, smokeChance: 0.7,
  },
};

const enum Mode { Travel = 0, Hold = 1, Engage = 2, PreAim = 3 }
/** why the bot is travelling, decides what it does on arrival */
const enum Goal { Post = 0, Peek = 1, PeekBack = 2, Push = 3, Search = 4 }

/** What the objective asks of a bot (Strike, Retake). Everything past Guard is pressing: noises don't distract from it. */
export const enum Duty {
  None = 0,
  /** hold a spot by the planted charge (attackers) */
  Guard = 1,
  /** go to the charge and defuse it */
  Defuse = 2,
  /** hold a spot by the charge while a teammate defuses */
  Cover = 3,
  /** somebody is defusing: get eyes on the charge */
  Stop = 4,
  /** nothing left to do here but get out of the blast */
  Leave = 5,
  /** carrying the charge to the site, or fetching it */
  Carry = 6,
}

const DEG = Math.PI / 180;

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export class BotBrain {
  mode = Mode.Travel;
  goal = Goal.Post;
  readonly path = new Int16Array(64);
  pathLen = 0;
  pathI = 0;
  /** node the bot is holding at, or travelling to */
  node = -1;
  holdUntil = 0;
  holdYaw = 0;
  // targeting
  target = -1;
  seen = false;
  lastSeenTick = -9999;
  lastKnownX = 0; lastKnownY = 0; lastKnownZ = 0;
  hasLastKnown = false;
  canFireAt = 0;
  /** crouches to shoot in this fight */
  crouchFight = false;
  errYaw = 0; errPitch = 0;
  aimHead = false;
  aimYaw = 0; aimPitch = 0;
  burstLeft = 0;
  pauseUntil = 0;
  strafe = 1;
  strafeUntil = 0;
  standStill = false;
  /** the stick the bot is actually pushing, world space: eased toward what it wants, never snapped */
  private mvX = 0; private mvZ = 0;
  // travel progress
  private checkTick = 0;
  private checkDist = Infinity;
  private stuck = 0;
  private pushTargets: number[] | null = null;
  /** times the bot got stuck badly enough to be put back on its path (tests watch this) */
  rescues = 0;
  /** sharp stick reversals while moving (tests watch this) */
  jerks = 0;
  private lastMx = 0; private lastMz = 0;

  /** team deathmatch / free-for-all: no post, keep moving toward the fight */
  roam = false;
  /** Strike attacker: takes the site rather than holding angles and pushing */
  attacking = false;
  /** hold the plant/defuse button when nothing is in sight (set by the match each quarter second) */
  act = false;
  /** the charge to pick up or defuse: walked right up to once near (NaN none). Nav points alone can stop short of it. */
  private goX = NaN; private goZ = NaN;
  goTo(x: number, z: number): void { this.goX = x; this.goZ = z; }
  /** falling back to cover: the point, and until when we try */
  private coverX = 0; private coverZ = 0; private coverUntil = -1;
  /** what the objective asks of it now (Strike, Retake), and where the charge is */
  duty = Duty.None;
  private chX = 0; private chY = 0; private chZ = 0;
  /** turns its head to a noise until this tick, without stopping what it's doing */
  private glanceUntil = -1;
  /** who the current (or last) fight is with, when they slipped out of sight, and how far the aim trails them */
  private engaged = -1; private lostAt = -9999; private lagYaw = 0;
  /** rolled each round: will it use its smoke to cover a defuse */
  private smokes = false;
  private smokeX = 0; private smokeY = 0; private smokeZ = 0;
  /** where it roamed lately (nav points), so it goes round the map instead of back and forth */
  readonly been = new Int16Array(4).fill(-1);
  private beenI = 0;
  /** how many enemies it can see right now */
  crowd = 0;
  /** last tick this bot called out a sighting (so it doesn't spam the squad) */
  private calledAt = -9999;
  /** attackers smoke the site on the way in: 0 not yet, 1 smoke out, 2 thrown (once a round) */
  smokePhase = 0;
  private smokeTick = 0;

  constructor(readonly skill: BotSkill, public post: number) {}

  /** letting a teammate through a tight spot until this tick */
  private yieldUntil = -1;
  private yieldX = 0; private yieldZ = 0;
  yielding(tick: number): boolean { return this.yieldUntil > tick; }

  /** A teammate standing on (or right by) this nav point: near enough counts as there. */
  private occupied(sim: Sim, a: Actor, nd: number): boolean {
    const nav = sim.nav;
    for (const o of sim.actors) {
      if (o === a || !o.alive || Math.abs(o.s.pos.y - nav.y[nd]) > 1.2) continue;
      if (Math.hypot(o.s.pos.x - nav.x[nd], o.s.pos.z - nav.z[nd]) < 0.95 && Math.hypot(o.s.vel.x, o.s.vel.z) < 1.2) return true;
    }
    return false;
  }

  /**
   * Walking near teammates like a person: hang back from the one ahead, go round one standing still, keep
   * right of one coming the other way, and drift out of someone's shoulder. Leaves the wanted move (unit
   * direction and stick) in steerX, steerZ, steerS.
   */
  private steer(sim: Sim, a: Actor, mx: number, mz: number, speed: number): void {
    const p = a.s, t = sim.tick, moving = speed > 0.05;
    let ox = 0, oz = 0, slow = 1;
    for (const o of sim.actors) {
      if (o === a || !o.alive || Math.abs(o.s.pos.y - p.pos.y) > 1.3 || sim.foes(a, o)) continue;
      const dx = o.s.pos.x - p.pos.x, dz = o.s.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.4 || d < 1e-3) continue;
      const nx = dx / d, nz = dz / d;
      // too close, whatever we're doing: ease away
      const near = Math.max(0, 1.25 - d) / 0.45;
      if (!moving) { if (d < 1.15) { ox -= nx * near; oz -= nz * near; } continue; }
      const ahead = nx * mx + nz * mz, side = nx * -mz + nz * mx; // side > 0: they're on our right
      const ov = o.s.vel.x * mx + o.s.vel.z * mz, os = Math.hypot(o.s.vel.x, o.s.vel.z);
      if (ahead > 0.25) {
        if (os > 1 && ov > 0.5 * os) {
          // same way: the one behind keeps a couple of steps
          if (d < 1.9) slow = Math.min(slow, Math.max(0.35, (d - 0.7) / 1.2));
          if (Math.abs(side) > 0.35) { ox -= -mz * Math.sign(side) * near * 0.5; oz -= mx * Math.sign(side) * near * 0.5; }
        } else {
          // standing in the way, or coming at us: round the free side (their left when dead ahead)
          const s = ov < -0.5 ? 1 : side > 0.12 ? -1 : side < -0.12 ? 1 : 1;
          const w = Math.min(1, (2.4 - d) / 1.2) * Math.min(1, (ahead - 0.25) * 2) * 1.1;
          ox += -mz * s * w; oz += mx * s * w;
          // tight and face to face: one of the two backs off and lets the other through
          if (d < 1.0 && ov < 0.3 && o.brain && a.index > o.index && !this.yielding(t) && Math.hypot(p.vel.x, p.vel.z) < 1.5 && os < 1.5 && o.brain.mode === Mode.Travel) {
            this.yieldUntil = t + Math.round(0.9 * TICK_RATE);
            this.yieldX = -nx; this.yieldZ = -nz;
          }
        }
      } else if (ahead > -0.5 && d < 1.25) {
        // shoulder to shoulder: drift apart
        ox -= -mz * Math.sign(side) * near * 0.6; oz -= mx * Math.sign(side) * near * 0.6;
      }
    }
    if (this.yielding(t)) { this.steerX = this.yieldX; this.steerZ = this.yieldZ; this.steerS = 0.8; this.checkTick = t; this.checkDist = Infinity; return; }
    if (!moving) {
      const l = Math.hypot(ox, oz);
      if (l > 0.08) { this.steerX = ox / l; this.steerZ = oz / l; this.steerS = Math.min(0.45, 0.2 + l * 0.3); } else { this.steerX = mx; this.steerZ = mz; this.steerS = speed; }
      return;
    }
    const x = mx + ox, z = mz + oz, l = Math.hypot(x, z);
    if (l < 0.15) { this.steerX = mx; this.steerZ = mz; this.steerS = speed * 0.3; return; }
    this.steerX = x / l; this.steerZ = z / l; this.steerS = speed * slow;
  }
  private steerX = 0; private steerZ = 0; private steerS = 0;

  /** On a duty that doesn't wait while it looks into noises. */
  get pressing(): boolean { return this.duty > Duty.Guard; }

  private chargeDist(sim: Sim, a: Actor): number {
    const ch = sim.match?.charge;
    return ch ? Math.hypot(ch.x - a.s.pos.x, ch.z - a.s.pos.z) : 0;
  }

  /**
   * The match gives this bot a duty and a place for it: head there unless it's in a fight. Said again every
   * quarter second, so whatever pulled the bot away (a chase, a push, a peek), it comes back to the job.
   */
  order(sim: Sim, a: Actor, duty: Duty, node: number): void {
    const changed = this.duty !== duty;
    this.duty = duty;
    const ch = sim.match?.charge;
    if (ch) { this.chX = ch.x; this.chY = ch.y; this.chZ = ch.z; }
    if (node < 0) return;
    const moved = node !== this.post;
    this.post = node;
    if (this.mode === Mode.Engage || this.seen) return;
    const strayed = this.mode === Mode.Hold ? this.node !== node : this.mode === Mode.Travel && this.goal !== Goal.Post;
    if (moved || (strayed && (this.pressing || changed))) this.travelTo(sim, a, node, Goal.Post);
  }

  /** Too little time to stand and trade shots (set by the match): keep moving to the post while fighting. */
  hurry = false;
  private stepX = 0; private stepZ = 0; private stepBest = Infinity; private stepNode = -1;
  /** Mid-fight: the direction of the next step on the way to the post. False when it's there. */
  private pathStep(sim: Sim, a: Actor): boolean {
    const nav = sim.nav, p = a.s.pos;
    if (Math.hypot(nav.x[this.post] - p.x, nav.z[this.post] - p.z) < 3) return false;
    // keep to the way it was going: working it out afresh all the time can flip between two ways round
    if (this.pathI < this.pathLen && this.path[this.pathI] !== this.stepNode) { this.stepNode = this.path[this.pathI]; this.stepBest = Infinity; }
    const lost = this.pathI < this.pathLen && Math.hypot(nav.x[this.path[this.pathI]] - p.x, nav.z[this.path[this.pathI]] - p.z) > this.stepBest + 3;
    if (lost || this.goal !== Goal.Post || this.node !== this.post || this.pathI >= this.pathLen) {
      this.stepBest = Infinity;
      if (!this.route(sim, a, this.post)) { this.path[0] = this.startNode(sim, a); this.pathLen = 1; }
      this.node = this.post; this.goal = Goal.Post;
    }
    const nd = this.path[this.pathI], dx = nav.x[nd] - p.x, dz = nav.z[nd] - p.z, d = Math.hypot(dx, dz);
    this.stepBest = Math.min(this.stepBest, d);
    if (this.pathI + 1 < this.pathLen) {
      const n2 = this.path[this.pathI + 1];
      if (d < 0.7 || (d < 3 && Math.hypot(nav.x[n2] - p.x, nav.z[n2] - p.z) < nav.dist(nd, n2) - 0.2 && Math.abs(nav.y[n2] - p.y) < 0.35 && walkable(sim, a, n2, 0.38))) { this.pathI++; this.stepBest = Infinity; }
    }
    if (d < 0.2) return false;
    this.stepX = dx / d; this.stepZ = dz / d;
    return true;
  }

  /** Lost sight of someone: go after them, or back to the job? */
  private chases(sim: Sim, a: Actor): boolean {
    if (this.pressing) return false;
    const d = Math.hypot(this.lastKnownX - a.s.pos.x, this.lastKnownZ - a.s.pos.z);
    // badly hurt: hold what you have rather than walk back into it
    if (!this.roam && a.hp < 35 && sim.rng.next() < this.skill.coverChance) return false;
    if (this.duty === Duty.Guard) return Math.hypot(this.lastKnownX - this.chX, this.lastKnownZ - this.chZ) < 14 && d < 12;
    return this.attacking ? d < 16 : true;
  }

  reset(sim: Sim, a: Actor): void {
    this.target = -1; this.seen = false; this.hasLastKnown = false; this.lastSeenTick = -9999;
    this.aimYaw = a.s.yaw; this.aimPitch = 0; this.burstLeft = 0; this.mvX = 0; this.mvZ = 0;
    this.smokePhase = 0; this.coverUntil = -1; this.yieldUntil = -1;
    this.duty = Duty.None; this.hurry = false; this.glanceUntil = -1; this.engaged = -1; this.lagYaw = 0; this.been.fill(-1);
    this.smokes = sim.rng.next() < this.skill.smokeChance;
    this.travelTo(sim, a, this.post, Goal.Post);
  }

  /** Where its route starts: the nearest nav point it can walk straight to. The very nearest can be behind a wall or a crate. */
  private startNode(sim: Sim, a: Actor): number {
    const nav = sim.nav, p = a.s.pos, near = nav.nearest(p.x, p.y, p.z);
    if (walkable(sim, a, near)) return near;
    let best = near, bd = 9;
    for (let i = 0; i < nav.n; i++) {
      const d = Math.hypot(nav.x[i] - p.x, nav.z[i] - p.z);
      if (d >= bd || Math.abs(nav.y[i] - p.y) > 0.8 || (nav.allowed && !nav.allowed[i]) || !walkable(sim, a, i)) continue;
      bd = d; best = i;
    }
    return best;
  }

  private routeTick = -9999;
  /** Works out the way to a nav point into path and pathI. False if there is none. */
  private route(sim: Sim, a: Actor, goal: number): boolean {
    const nav = sim.nav, p = a.s.pos;
    this.pathLen = nav.path(this.startNode(sim, a), goal, this.path);
    this.pathI = 0; this.routeTick = sim.tick;
    // skip the first nodes if we're already past them toward the next, or standing on the first
    if (this.pathLen > 1 && Math.hypot(nav.x[this.path[0]] - p.x, nav.z[this.path[0]] - p.z) < 1.5) this.pathI = 1;
    for (let i = Math.min(4, this.pathLen - 1); i > this.pathI; i--) {
      const nd = this.path[i], d = Math.hypot(nav.x[nd] - p.x, nav.z[nd] - p.z);
      if (d < nav.dist(this.path[i - 1], nd) && Math.abs(nav.y[nd] - p.y) < 0.35 && walkable(sim, a, nd, 0.38)) { this.pathI = i; break; }
    }
    return this.pathLen > 0;
  }

  private travelTo(sim: Sim, a: Actor, goal: number, why: Goal): void {
    const nav = sim.nav, p = a.s.pos;
    // on its way there already (it only stopped to look or to shoot): carry on along the same route
    const kept = goal === this.node && why === Goal.Post && this.goal === why && this.pathI < this.pathLen && sim.tick - this.routeTick < 5 * TICK_RATE &&
      Math.hypot(nav.x[this.path[this.pathI]] - p.x, nav.z[this.path[this.pathI]] - p.z) < 5;
    if (!kept && !this.route(sim, a, goal)) {
      // no way there (a place cut off by a duel's fence): stay put a moment, then think again
      this.goal = why; this.hold(sim, this.startNode(sim, a), this.aimYaw, 0.5);
      return;
    }
    this.node = goal;
    this.goal = why;
    this.mode = Mode.Travel;
    this.checkTick = sim.tick; this.checkDist = Infinity; this.stuck = 0;
  }

  private hold(sim: Sim, node: number, yaw: number, seconds: number): void {
    this.mode = Mode.Hold;
    this.node = node;
    this.holdYaw = yaw;
    this.holdUntil = sim.tick + Math.round(seconds * TICK_RATE);
  }

  think(sim: Sim, a: Actor): void {
    const s = this.skill, t = sim.tick, c = a.cmd, p = a.s;
    c.tick = t; c.buttons = 0; c.moveX = 0; c.moveY = 0;
    if ((t + a.index) % 3 === 0) this.perceive(sim, a);

    let wantYaw = this.aimYaw, wantPitch = 0, firing = false;
    let mx = 0, mz = 0, moveSpeed = 0; // world-space move direction and 0..1 stick amount
    const tgt = this.target >= 0 ? sim.actors[this.target] : null;
    if (tgt && !tgt.alive) { this.seen = false; this.target = -1; this.hasLastKnown = false; if (this.mode === Mode.Engage || this.mode === Mode.PreAim) this.travelTo(sim, a, this.post, Goal.Post); }

    if (this.seen && tgt) {
      // ---------------- engage
      const ex = p.pos.x, ey = p.pos.y + eyeHeight(p), ez = p.pos.z;
      const rm = rangeMul(Math.hypot(tgt.s.pos.x - ex, tgt.s.pos.z - ez)), def = sim.defOf(a);
      const fresh = this.mode !== Mode.Engage, scoped = def.zoom > 2;
      if (fresh || this.engaged !== this.target) {
        // holding an angle pays: whoever was standing still, already looking there, is quicker and closer on
        // target than someone who walks into view mid-stride (true for a person holding against bots too)
        const off0 = Math.abs(wrap(Math.atan2(-(tgt.s.pos.x - ex), -(tgt.s.pos.z - ez)) - this.aimYaw));
        const ready = this.mode !== Mode.Travel && off0 < 25 * DEG, walking = this.mode === Mode.Travel;
        // the same person back in view a moment later is no surprise; turning from one enemy to the next takes a beat too
        const again = fresh && this.engaged === this.target && t - this.lostAt < 0.7 * TICK_RATE ? s.reacquire : fresh ? 1 : 0.6;
        this.mode = Mode.Engage;
        this.engaged = this.target;
        // slower to react and further off at range
        const react = s.reactionMs * (1 + (rm - 1) * 0.5) * (ready ? 0.75 : walking ? 1.15 : 1) * again * (scoped ? 1.4 : 1);
        this.canFireAt = t + Math.round(react / 1000 * TICK_RATE * sim.rng.range(0.8, 1.25));
        const err = s.aimErrDeg * rm * DEG * (ready ? 0.65 : walking ? 1.1 : 1) * (0.4 + 0.6 * again);
        this.errYaw = sim.rng.range(-1, 1) * err;
        this.errPitch = sim.rng.range(-0.6, 0.6) * err;
        // headshots get rarer with range
        this.aimHead = sim.rng.next() < s.headChance / rm;
        this.crouchFight = sim.rng.next() < Math.min(0.45, s.headChance * 2.5);
        this.burstLeft = 0; this.pauseUntil = 0;
      }
      // aim where the target really is: crouched lower, a peek's head out to the side
      aimPoint(tgt.s, this.aimHead, aimAt);
      const ty = aimAt.y;
      const dx = aimAt.x - ex, dy = ty - ey, dz = aimAt.z - ez;
      const hd = Math.hypot(dx, dz), dist = Math.hypot(hd, dy);
      const exactYaw = Math.atan2(-dx, -dz), exactPitch = Math.atan2(dy, hd);
      const k = Math.exp(-TICK_DT / s.errTau);
      this.errYaw *= k; this.errPitch *= k;
      // taking a hit throws the aim off (and restarts the settle), so the one who lands first has the edge
      if (a.lastHitTick === t - 1) {
        this.errYaw += sim.rng.range(-1, 1) * s.flinchDeg * DEG;
        this.errPitch += sim.rng.range(0.3, 1) * s.flinchDeg * DEG;
      }
      // a slow wander that never settles to zero, like a thumb on glass
      const wob = s.wobbleDeg * rm * DEG;
      const ph = t * 0.045 + a.index * 2.1;
      // the aim trails someone crossing in front of it, and swings past when they turn back
      const across = (tgt.s.vel.x * Math.cos(exactYaw) - tgt.s.vel.z * Math.sin(exactYaw)) / Math.max(hd, 2.5);
      this.lagYaw += (across * s.trackLag - this.lagYaw) * (1 - Math.exp(-TICK_DT * 9));
      wantYaw = exactYaw + this.errYaw + this.lagYaw + wob * Math.sin(ph * 1.7);
      wantPitch = exactPitch + this.errPitch + wob * 0.6 * Math.sin(ph * 2.3 + 1);
      // shoot once reacted and roughly on target
      const tol = Math.atan((this.aimHead ? BODY.headRadius * 2.2 : BODY.radius * 1.6) / Math.max(dist, 1)) + 0.4 * DEG;
      const off = Math.hypot(wrap(this.aimYaw - exactYaw), this.aimPitch - exactPitch);
      const longRange = dist > 28;
      // a shotgun is no use far off: close in instead of firing at nothing
      const tooFar = def.pellets > 1 && dist > 20;
      // guns that fire once per pull are tapped, no faster than this skill's finger (or the gun) goes
      const single = !def.auto, gap = single ? Math.max(3600 / def.rpm + 1, s.tapTicks, def.burst ? (def.burstGapMs ?? 250) * 0.06 + 3 : 0) : 6.2;
      // a scope has to come up and settle first; up close it stays down
      const aimed = scoped && dist > 6;
      if (aimed) c.buttons |= BTN_ADS;
      if (t >= this.canFireAt && t >= this.pauseUntil && !tooFar) {
        if (this.burstLeft <= 0 && off < tol * (scoped ? 0.9 : 1.6)) {
          let shots = longRange ? 1 + sim.rng.int(2) : s.burstMin + sim.rng.int(s.burstMax - s.burstMin + 1);
          if (def.rpm < 150) shots = 1; else if (def.burst) shots = Math.max(1, shots >> 1);
          this.burstLeft = Math.max(4, Math.round(shots * gap));
          this.standStill = scoped || sim.rng.next() < s.stopToShoot;
        }
        // a bot that stops to shoot waits until it has actually stopped (counter-strafe)
        const speed = Math.hypot(p.vel.x, p.vel.z);
        const settled = (!this.standStill || speed <= sim.move.accurateBelow + 0.2) && (!aimed || a.adsTicks > 14);
        if (this.burstLeft > 0 && settled) {
          firing = !single || (t - a.lastShotTick >= gap && (a.prevBtn & BTN_FIRE) === 0);
          this.burstLeft--;
          if (this.burstLeft === 0) this.pauseUntil = t + Math.round(s.pauseMs / 1000 * TICK_RATE * sim.rng.range(0.7, 1.4));
        }
      }
      // out of ammo, reloading, or badly hurt and losing: fall back behind cover instead of standing in the open
      const w0 = a.w;
      const dry = w0.mag[w0.slot] === 0 || w0.reloadT > 0;
      if (this.coverUntil < t && (dry || (a.hp < 35 && tgt.hp > a.hp) || (this.crowd >= 2 && !this.attacking && !this.roam && alone(sim, a))) && sim.rng.next() < s.coverChance * 0.06) this.findCover(sim, a, tgt);
      if (this.coverUntil >= t) {
        if (dry) c.buttons |= BTN_RELOAD;
        firing = firing && !dry;
      }
      // a gun loaded shell by shell fires as soon as the trigger is pulled: not before half of it is in, unless they are on top of you
      if (w0.reloadT > 0 && w0.shellsOf > 0 && w0.mag[w0.slot] * 2 < def.mag && dist > 6) firing = false;
      if (firing) c.buttons |= BTN_FIRE;
      // movement, like a person on a phone: a short side step between bursts, then plant and
      // shoot. A step keeps its direction for a moment and usually swaps next time.
      if (t >= this.strafeUntil) {
        const swap = sim.rng.next() < 0.65;
        this.strafe = this.strafe === 0 ? (sim.rng.next() < 0.5 ? -1 : 1) : swap ? -this.strafe : this.strafe;
        if (sim.rng.next() < 0.15) this.strafe = 0; // sometimes just hold the angle
        this.strafeUntil = t + Math.round(sim.rng.range(0.35, 0.75) * TICK_RATE);
      }
      const shooting = this.duty !== Duty.Leave && ((this.burstLeft > 0 && this.standStill) || (aimed && t >= this.canFireAt - 20 && t >= this.pauseUntil));
      // some fights a bot drops into a crouch while it plants and shoots (more often the better it is)
      if (this.crouchFight && shooting && this.coverUntil < t) c.buttons |= BTN_CROUCH;
      if (this.coverUntil >= t) {
        // run for the cover point, gun still on the enemy
        const cx = this.coverX - p.pos.x, cz = this.coverZ - p.pos.z, cd = Math.hypot(cx, cz);
        if (cd < 0.6) this.coverUntil = -1;
        else { mx = cx / cd; mz = cz / cd; moveSpeed = 1; }
      } else if (!shooting && this.hurry && this.pathStep(sim, a)) {
        // the clock is running: keep going between bursts, side to side, gun still on the enemy
        const w = this.duty === Duty.Leave ? 0 : this.strafe * 0.6, l = Math.hypot(1, w);
        mx = (this.stepX - this.stepZ * w) / l; mz = (this.stepZ + this.stepX * w) / l; moveSpeed = 1;
      } else if (def.pellets > 1 && dist > 12) {
        // weave in on them
        const w = this.strafe * 0.7, l = Math.hypot(1, w);
        mx = (-Math.sin(exactYaw) + Math.cos(exactYaw) * w) / l; mz = (-Math.cos(exactYaw) - Math.sin(exactYaw) * w) / l; moveSpeed = 1;
      } else if (!shooting && this.strafe !== 0 && this.duty !== Duty.Stop) { // (whoever has eyes on a defuse keeps them there)
        mx = Math.cos(exactYaw) * this.strafe; mz = -Math.sin(exactYaw) * this.strafe; moveSpeed = s.strafePush;
        if (firing) c.buttons |= BTN_WALK;
      }
    } else {
      // ---------------- no target in sight
      if (this.mode === Mode.Engage) {
        // just lost it: pre-aim where it was
        this.mode = Mode.PreAim;
        this.lostAt = t; this.lagYaw = 0;
        this.holdUntil = t + Math.round((this.duty === Duty.Leave ? 0 : this.pressing ? sim.rng.range(0.4, 0.9) : sim.rng.range(1.0, 2.2)) * TICK_RATE);
      }
      if (this.mode === Mode.PreAim) {
        if (this.hasLastKnown) {
          const dx = this.lastKnownX - p.pos.x, dz = this.lastKnownZ - p.pos.z;
          wantYaw = Math.atan2(-dx, -dz);
          wantPitch = Math.atan2(this.lastKnownY + BODY.chestY - (p.pos.y + EYE_HEIGHT), Math.hypot(dx, dz));
        }
        // still on the way to cover when the enemy went out of sight: finish the run
        if (this.coverUntil >= t) {
          const cx = this.coverX - p.pos.x, cz = this.coverZ - p.pos.z, cd = Math.hypot(cx, cz);
          if (cd < 0.6) this.coverUntil = -1; else { mx = cx / cd; mz = cz / cd; moveSpeed = 1; }
        }
        // nobody goes looking for a fight with an empty gun
        if (t >= this.holdUntil && !a.w.reloading) {
          if (this.hasLastKnown && this.chases(sim, a)) {
            this.travelTo(sim, a, sim.nav.nearest(this.lastKnownX, this.lastKnownY, this.lastKnownZ), Goal.Search);
          } else this.travelTo(sim, a, this.post, Goal.Post);
        }
      } else if (this.mode === Mode.Hold) {
        const scan = Math.sin((t + a.index * 97) * 0.013) * 18 * DEG;
        wantYaw = this.holdYaw + scan;
        if (t < this.glanceUntil && this.hasLastKnown) wantYaw = Math.atan2(-(this.lastKnownX - p.pos.x), -(this.lastKnownZ - p.pos.z));
        if (t >= this.holdUntil) this.nextAfterHold(sim, a);
      } else {
        // travel along the path
        const nav = sim.nav;
        if (this.pathI >= this.pathLen) this.arrive(sim, a);
        else {
          const nd = this.path[this.pathI];
          const dx = nav.x[nd] - p.pos.x, dz = nav.z[nd] - p.pos.z;
          const d = Math.hypot(dx, dz);
          if ((d < 0.7 || (d < 1.6 && this.occupied(sim, a, nd))) && Math.abs(nav.y[nd] - p.pos.y) < 1.6) {
            this.pathI++;
            this.checkDist = Infinity;
            if (this.pathI >= this.pathLen) this.arrive(sim, a);
          } else {
            // smooth the path: if the node after this one is in plain view at waist
            // height on both shoulders, head straight for it instead of zig-zagging
            if ((t + a.index) % 6 === 0 && this.pathI + 1 < this.pathLen) {
              const n2 = this.path[this.pathI + 1];
              const x2 = nav.x[n2], y2 = nav.y[n2], z2 = nav.z[n2];
              if (Math.abs(y2 - p.pos.y) < 0.4 && Math.abs(nav.y[nd] - p.pos.y) < 0.4) {
                const ox = x2 - p.pos.x, oz = z2 - p.pos.z, ol = Math.hypot(ox, oz) || 1;
                const sx = -oz / ol * 0.42, sz = ox / ol * 0.42, wy = p.pos.y + 0.9;
                if (sim.lineClear(p.pos.x + sx, wy, p.pos.z + sz, x2 + sx, y2 + 0.9, z2 + sz) &&
                    sim.lineClear(p.pos.x - sx, wy, p.pos.z - sz, x2 - sx, y2 + 0.9, z2 - sz)) {
                  this.pathI++;
                  this.checkDist = Infinity;
                }
              }
            }
            const nd2 = this.path[this.pathI];
            let tx = nav.x[nd2] - p.pos.x, tz = nav.z[nd2] - p.pos.z;
            const tdn = Math.hypot(tx, tz);
            // round corners: close to a node, start bending toward the one after it
            if (tdn < 1.8 && this.pathI + 1 < this.pathLen) {
              const n3 = this.path[this.pathI + 1];
              const bx = nav.x[n3] - p.pos.x, bz = nav.z[n3] - p.pos.z, bl = Math.hypot(bx, bz) || 1;
              // already closer to the next node than this one is to it: count this one as passed
              if (bl < nav.dist(nd2, n3) - 0.2 && Math.abs(nav.y[nd2] - p.pos.y) < 1.6) { this.pathI++; this.checkDist = Infinity; }
              const w = 1 - tdn / 1.8;
              tx = tx / (tdn || 1) * (1 - w) + bx / bl * w; tz = tz / (tdn || 1) * (1 - w) + bz / bl * w;
            }
            const td = Math.hypot(tx, tz) || 1;
            mx = tx / td; mz = tz / td;
            // run to where the trouble is, creep the last stretch
            const near = this.hasLastKnown ? Math.hypot(this.lastKnownX - p.pos.x, this.lastKnownZ - p.pos.z) : 0;
            moveSpeed = this.goal === Goal.Peek || (this.goal === Goal.Search && near < (this.roam ? 8 : 14)) ? 0.45 : 1;
            // ease off when coming up to the last node instead of stopping dead on it
            if (this.pathI === this.pathLen - 1) moveSpeed *= Math.min(1, 0.35 + tdn / 2.2);
            wantYaw = Math.atan2(-mx, -mz);
            if (this.hasLastKnown && (t < this.glanceUntil || (this.goal === Goal.Search && near < 25 && t - this.lastSeenTick < 6 * TICK_RATE))) {
              const lx = this.lastKnownX - p.pos.x, lz = this.lastKnownZ - p.pos.z;
              wantYaw = Math.atan2(-lx, -lz); // walk in, gun on the last seen spot
            }
            // a long way to go to the charge and nobody about: sprint
            if (this.pressing && t >= this.glanceUntil && this.chargeDist(sim, a) > 24 && Math.abs(wrap(wantYaw - this.aimYaw)) < 0.5) c.buttons |= BTN_SPRINT;
            this.checkStuck(sim, a, d, c);
          }
        }
      }
    }

    // close to a dropped or planted charge it's after: the last few steps go straight to it
    if (!this.seen && this.goX === this.goX) {
      const gx = this.goX - p.pos.x, gz = this.goZ - p.pos.z, gd = Math.hypot(gx, gz);
      if (gd > 0.8 && gd < 6 && sim.lineClear(p.pos.x, p.pos.y + 0.9, p.pos.z, this.goX, p.pos.y + 0.9, this.goZ)) {
        mx = gx / gd; mz = gz / gd; moveSpeed = gd < 1.6 ? 0.45 : 1;
        if (this.mode !== Mode.PreAim) wantYaw = Math.atan2(-mx, -mz);
      }
    }

    // guards who hear a defuse look at the charge; if it's in smoke they shoot into the smoke
    if (this.duty === Duty.Stop && !this.seen && this.mode !== Mode.PreAim) {
      const dx = this.chX - p.pos.x, dz = this.chZ - p.pos.z, d = Math.hypot(dx, dz), ey = p.pos.y + eyeHeight(p);
      if (d < 22 && sim.wallClear(p.pos.x, ey, p.pos.z, this.chX, this.chY + 0.9, this.chZ)) {
        wantYaw = Math.atan2(-dx, -dz); wantPitch = Math.atan2(this.chY + 0.8 - ey, d);
        mx = 0; mz = 0; moveSpeed = 0;
        this.checkTick = t; this.checkDist = Infinity; this.stuck = 0;
        const smoky = !sim.lineClear(p.pos.x, ey, p.pos.z, this.chX, this.chY + 0.9, this.chZ);
        if (smoky && s.smokeChance > 0.2 && Math.abs(wrap(wantYaw - this.aimYaw)) < 0.12 && ((t + a.index * 31) % 70) < 22) {
          wantYaw += Math.sin(t * 0.31) * 0.5 / Math.max(d, 2);
          if (sim.defOf(a).auto || (a.prevBtn & BTN_FIRE) === 0) c.buttons |= BTN_FIRE;
        }
      }
    }

    // smokes, one a round: attackers put theirs between the site and the defenders on the way in,
    // defenders put theirs on the charge to defuse inside it
    if (a.load.smokes > 0 && !this.seen && this.mode === Mode.Travel && this.goal === Goal.Post) {
      if (this.smokePhase === 0 && !a.abilityOut && (t + a.index) % 15 === 0 && this.pickSmoke(sim, a)) {
        this.smokePhase = 1; this.smokeTick = t; c.buttons |= BTN_ABILITY;
      } else if (this.smokePhase === 1) {
        const dx = this.smokeX - p.pos.x, dz = this.smokeZ - p.pos.z;
        wantYaw = Math.atan2(-dx, -dz);
        wantPitch = Math.atan2(this.smokeY + 0.1 - (p.pos.y + eyeHeight(p)), Math.hypot(dx, dz));
        mx = 0; mz = 0; moveSpeed = 0;
        if (t - this.smokeTick > 0.5 * TICK_RATE && Math.abs(wrap(this.aimYaw - wantYaw)) < 0.04 && Math.abs(this.aimPitch - wantPitch) < 0.03) { c.buttons |= BTN_FIRE; this.smokePhase = 2; }
        else if (t - this.smokeTick > 2.5 * TICK_RATE) { c.buttons |= BTN_ABILITY; this.smokePhase = 2; } // give up, put it away
      }
    } else if (this.smokePhase === 1 && a.abilityOut && this.mode !== Mode.Travel) { c.buttons |= BTN_ABILITY; this.smokePhase = 2; }
    if (this.seen && this.smokePhase === 1 && a.abilityOut) { c.buttons |= BTN_ABILITY; this.smokePhase = 2; }

    // turn toward the wanted angles at the skill's turn speed
    const maxTurn = s.turnDegS * DEG * TICK_DT;
    let dyaw = wrap(wantYaw - this.aimYaw);
    // out of a fight, turns ease in and out like a person's, instead of a turret's constant rate
    if (this.mode !== Mode.Engage) dyaw *= 1 - Math.exp(-TICK_DT * 9);
    if (dyaw > maxTurn) dyaw = maxTurn; else if (dyaw < -maxTurn) dyaw = -maxTurn;
    this.aimYaw = wrap(this.aimYaw + dyaw);
    let dp = wantPitch - this.aimPitch;
    const maxP = maxTurn * 0.7;
    if (dp > maxP) dp = maxP; else if (dp < -maxP) dp = -maxP;
    this.aimPitch += dp;

    // pull against recoil as well as this skill can
    const w = a.w;
    c.yaw = this.aimYaw - w.recoilY * DEG * s.recoilComp;
    c.pitch = this.aimPitch - w.recoilP * DEG * s.recoilComp;

    // teammates keep out of each other's way
    if (!this.act || this.seen) { this.steer(sim, a, mx, mz, moveSpeed); mx = this.steerX; mz = this.steerZ; moveSpeed = this.steerS; }

    // the stick eases toward where the bot wants to go (about a tenth of a second), so turns
    // at corners and changes of strafe direction look like a thumb moving, not a switch flipping
    const ease = 1 - Math.exp(-TICK_DT * 11);
    this.mvX += (mx * moveSpeed - this.mvX) * ease;
    this.mvZ += (mz * moveSpeed - this.mvZ) * ease;
    const mlen = Math.hypot(this.mvX, this.mvZ), llen = Math.hypot(this.lastMx, this.lastMz);
    if (mlen > 0.2 && llen > 0.2 && (this.mvX * this.lastMx + this.mvZ * this.lastMz) / (mlen * llen) < 0.5) this.jerks++;
    this.lastMx = this.mvX; this.lastMz = this.mvZ;
    if (Math.abs(this.mvX) + Math.abs(this.mvZ) > 0.02) {
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      c.moveY = this.mvX * -sy + this.mvZ * -cy;
      c.moveX = this.mvX * cy + this.mvZ * -sy;
    }
    // top up between fights
    if (!this.seen && w.mag[w.slot] < sim.defOf(a).mag * 0.5 && !w.reloading) c.buttons |= BTN_RELOAD;
    // plant or defuse: stand still with a hand on the charge
    if (this.act && !this.seen) {
      c.moveX = 0; c.moveY = 0; this.mvX = 0; this.mvZ = 0; c.buttons = BTN_ACT;
      // standing still on purpose is not being stuck: the jump that frees a stuck bot used to cut every plant and defuse short
      this.checkTick = t; this.checkDist = Infinity; this.stuck = 0;
    }
  }

  /** Is there a good place for its smoke from here? Leaves the spot in smokeX, smokeY, smokeZ. */
  private pickSmoke(sim: Sim, a: Actor): boolean {
    const mt = sim.match, nav = sim.nav, p = a.s.pos, ey = p.y + eyeHeight(a.s);
    if (!mt) return false;
    const ch = mt.charge;
    if (this.attacking) {
      if (this.duty === Duty.Guard || this.pressing && this.duty !== Duty.Carry || sim.siteAt(nav.x[this.post], nav.z[this.post]) < 0) return false;
      const px = nav.x[this.post], pz = nav.z[this.post], dp = Math.hypot(px - p.x, pz - p.z);
      if (dp > 26 || dp < 9) return false;
      const ds = sim.map.defenderSpawn;
      const fx = px + (ds.x0 + 2 * ds.dx - px) * 0.25, fz = pz + (ds.z - pz) * 0.25;
      // the nearest open floor to that point that a throw from here reaches
      let best = -1, bd = 12;
      for (let i = 0; i < nav.n; i++) {
        const d = Math.hypot(nav.x[i] - fx, nav.z[i] - fz), own = Math.hypot(nav.x[i] - p.x, nav.z[i] - p.z);
        if (d >= bd || own < 9 || own > 30 || nav.y[i] > p.y + 1) continue;
        if (!sim.lineClear(p.x, ey, p.z, nav.x[i], nav.y[i] + 0.25, nav.z[i])) continue;
        bd = d; best = i;
      }
      if (best < 0) return false;
      this.smokeX = nav.x[best]; this.smokeY = nav.y[best]; this.smokeZ = nav.z[best];
      return true;
    }
    if (!this.smokes || !this.pressing || this.duty === Duty.Leave) return false;
    const d = Math.hypot(ch.x - p.x, ch.z - p.z);
    if (d < 7 || d > 26 || (ch.detonateAt - sim.tick) / TICK_RATE < mt.rules.defuseS + 3) return false;
    // one smoke on the charge is enough, and there must be somebody to hide from
    let foes = 0;
    for (const o of sim.actors) if (o.alive && sim.foes(a, o)) foes++;
    if (!foes || sim.smokes.near(sim.tick, ch.x, ch.z, 5)) return false;
    if (!sim.lineClear(p.x, ey, p.z, ch.x, ch.y + 0.25, ch.z)) return false;
    this.smokeX = ch.x; this.smokeY = ch.y; this.smokeZ = ch.z;
    return true;
  }

  /** Which way to face while guarding the charge, or covering whoever defuses it. */
  private dutyYaw(sim: Sim, a: Actor): number {
    const p = a.s.pos;
    if (this.hasLastKnown && sim.tick - this.lastSeenTick < 8 * TICK_RATE) return Math.atan2(-(this.lastKnownX - p.x), -(this.lastKnownZ - p.z));
    const toCharge = Math.atan2(-(this.chX - p.x), -(this.chZ - p.z));
    if (this.duty === Duty.Guard) {
      if (sim.rng.next() < 0.4) return toCharge;
      const ds = sim.map.defenderSpawn;
      return Math.atan2(-(ds.x0 + 2 * ds.dx - p.x), -(ds.z - p.z)) + sim.rng.range(-0.6, 0.6);
    }
    return toCharge + Math.PI + sim.rng.range(-0.8, 0.8);
  }

  private arrive(sim: Sim, a: Actor): void {
    const nav = sim.nav, n = this.node;
    if (this.duty !== Duty.None && this.goal === Goal.Post) { this.hold(sim, n, this.dutyYaw(sim, a), sim.rng.range(2, 4)); return; }
    const yaw = Number.isFinite(nav.holdYaw[n]) ? nav.holdYaw[n] : a.s.yaw;
    switch (this.goal) {
      case Goal.Post:
        if (this.roam) this.hold(sim, n, a.s.yaw, sim.rng.range(0.4, 1.4));
        else if (this.attacking) {
          // on the site: face where defenders come from
          const ds = sim.map.defenderSpawn;
          this.hold(sim, n, Math.atan2(-(ds.x0 + 2 * ds.dx - a.s.pos.x), -(ds.z - a.s.pos.z)) + sim.rng.range(-0.5, 0.5), sim.rng.range(4, 8));
        } else this.hold(sim, n, yaw, sim.rng.range(this.skill.holdMinS, this.skill.holdMaxS));
        break;
      case Goal.Peek: this.hold(sim, n, yaw, sim.rng.range(1.2, 2.5)); this.goal = Goal.PeekBack; break;
      case Goal.PeekBack: this.hold(sim, n, yaw, sim.rng.range(this.skill.holdMinS * 0.5, this.skill.holdMaxS * 0.6)); break;
      case Goal.Search: {
        let sy = yaw;
        if (this.hasLastKnown) sy = Math.atan2(-(this.lastKnownX - a.s.pos.x), -(this.lastKnownZ - a.s.pos.z));
        this.hasLastKnown = false;
        this.hold(sim, n, sy, sim.rng.range(2, 4));
        this.goal = Goal.PeekBack;
        break;
      }
      case Goal.Push: {
        // face the way we were going (toward the attackers)
        const prev = this.pathLen > 1 ? this.path[this.pathLen - 2] : n;
        const fy = prev !== n ? Math.atan2(-(nav.x[n] - nav.x[prev]), -(nav.z[n] - nav.z[prev])) : yaw;
        this.hold(sim, n, fy, sim.rng.range(3, 7));
        break;
      }
    }
  }

  private nextAfterHold(sim: Sim, a: Actor): void {
    const nav = sim.nav;
    if (this.roam) {
      const n = sim.roamNode(a);
      this.been[this.beenI = (this.beenI + 1) % this.been.length] = n;
      this.travelTo(sim, a, n, Goal.Post);
      return;
    }
    if (this.duty !== Duty.None) {
      // guards change places now and then: one that never moves is easy to find
      if (this.duty === Duty.Guard && this.node === this.post && sim.rng.next() < 0.3) this.post = sim.otherSpot(a);
      if (this.node !== this.post) this.travelTo(sim, a, this.post, Goal.Post);
      else this.hold(sim, this.node, this.dutyYaw(sim, a), sim.rng.range(2, 4));
      return;
    }
    if (this.attacking) {
      if (this.node !== this.post) this.travelTo(sim, a, this.post, Goal.Post);
      else this.hold(sim, this.node, this.holdYaw + sim.rng.range(-0.6, 0.6), sim.rng.range(3, 6));
      return;
    }
    if (this.goal === Goal.PeekBack) {
      // back to the post after a peek or a search
      if (this.node !== this.post) { this.travelTo(sim, a, this.post, Goal.Post); return; }
    }
    const r = sim.rng.next();
    if (r < this.skill.pushChance) {
      if (!this.pushTargets) this.pushTargets = sim.map.pushTargets.map((n) => nav.names.indexOf(n)).filter((i) => i >= 0);
      const dest = this.pushTargets[sim.rng.int(this.pushTargets.length)];
      this.travelTo(sim, a, dest, Goal.Push);
    } else if (r < this.skill.pushChance + 0.35 && this.node === this.post) {
      // peek: step to the neighbour nearest the spot this post watches
      const hy = nav.holdYaw[this.post];
      let best = -1, bestScore = -Infinity;
      for (let k = 0; ; k++) {
        const nb = nav.neighbour(this.post, k);
        if (nb < 0) break;
        const dx = nav.x[nb] - nav.x[this.post], dz = nav.z[nb] - nav.z[this.post];
        const score = Number.isFinite(hy) ? -Math.sin(hy) * dx - Math.cos(hy) * dz : 0;
        if (score > bestScore) { bestScore = score; best = nb; }
      }
      if (best >= 0) this.travelTo(sim, a, best, Goal.Peek);
      else this.hold(sim, this.node, this.holdYaw, 3);
    } else if (this.node !== this.post) {
      this.travelTo(sim, a, this.post, Goal.Post);
    } else {
      this.hold(sim, this.node, this.holdYaw, sim.rng.range(this.skill.holdMinS, this.skill.holdMaxS) * 0.6);
    }
  }

  /** Every half second: if the next node got no closer, jump; then re-path; last resort, step onto it. */
  private checkStuck(sim: Sim, a: Actor, d: number, c: { buttons: number }): void {
    if (sim.tick - this.checkTick < 30) return;
    this.checkTick = sim.tick;
    if (d > this.checkDist - 0.4) this.stuck++; else this.stuck = 0;
    this.checkDist = d;
    if (this.stuck === 1 || this.stuck === 3) c.buttons |= BTN_JUMP;
    if (this.stuck === 4) { const g = this.node, why = this.goal; this.routeTick = -9999; this.travelTo(sim, a, g, why); this.stuck = 4; this.checkDist = d; }
    if (this.stuck >= 8) {
      const nd = this.path[Math.min(this.pathI, this.pathLen - 1)];
      a.s.pos.set(sim.nav.x[nd], sim.nav.y[nd] + 0.05, sim.nav.z[nd]);
      sim.clearSpot(a);
      a.s.prevPos.copy(a.s.pos);
      this.stuck = 0;
      this.rescues++;
    }
  }

  private perceive(sim: Sim, a: Actor): void {
    const s = this.skill, p = a.s, t = sim.tick;
    const ex = p.pos.x, ey = p.pos.y + eyeHeight(p), ez = p.pos.z;
    const halfFov = s.fovDeg * 0.5 * DEG;
    let best = -1, bestD = Infinity;
    this.crowd = 0;
    for (let i = 0; i < sim.actors.length; i++) {
      const e = sim.actors[i];
      if (!e.alive || !sim.foes(a, e) || e.guardUntil > t) continue;
      const dx = e.s.pos.x - ex, dz = e.s.pos.z - ez;
      const d = Math.hypot(dx, dz);
      const hitByThem = a.lastHitBy === i && t - a.lastHitTick < 20;
      if (d > (hitByThem ? 90 : s.spotRange)) continue;
      const ang = Math.abs(wrap(Math.atan2(-dx, -dz) - this.aimYaw));
      // running footsteps carry; walking and crouching don't
      const running = e.s.grounded && Math.hypot(e.s.vel.x, e.s.vel.z) > sim.move.walkSpeed + 0.4;
      const loud = (t - e.lastShotTick < 12 && d < s.hearing) || (running && d < s.footsteps);
      if (ang > halfFov && d > 3 && !hitByThem) {
        // out of view: can still hear gunfire and footsteps
        if (loud) this.heard(sim, a, e);
        continue;
      }
      // a peeking head or shoulder round a corner is seen
      const hp = aimPoint(e.s, true, seeH), cp = aimPoint(e.s, false, seeC);
      if (sim.lineClear(ex, ey, ez, hp.x, hp.y, hp.z) || sim.lineClear(ex, ey, ez, cp.x, cp.y, cp.z) ||
          (d < 2 && sim.wallClear(ex, ey, ez, cp.x, cp.y, cp.z))) { // even in smoke you see who you bump into
        this.crowd++;
        if (d < bestD) { bestD = d; best = i; }
      } else if (hitByThem || loud) this.heard(sim, a, e);
    }
    if (best >= 0) {
      const e = sim.actors[best];
      // a fresh sighting is called out to the squad
      if ((!this.seen || this.target !== best) && t - this.calledAt > TICK_RATE * 2) { this.calledAt = t; callout(sim, a, e); }
      this.seen = true;
      this.target = best;
      this.lastSeenTick = t;
      this.lastKnownX = e.s.pos.x; this.lastKnownY = e.s.pos.y; this.lastKnownZ = e.s.pos.z;
      this.hasLastKnown = true;
    } else this.seen = false;
  }

  /** Picks the nearest nav point (within 14 m) that the enemy can't see, and runs for it. */
  private findCover(sim: Sim, a: Actor, e: Actor): void {
    const nav = sim.nav, p = a.s.pos;
    const ty = e.s.pos.y + BODY.chestY;
    let best = -1, bestD = 14;
    for (let i = 0; i < nav.n; i++) {
      const d = Math.hypot(nav.x[i] - p.x, nav.z[i] - p.z);
      if (d >= bestD || d < 1.5 || Math.abs(nav.y[i] - p.y) > 1.2) continue;
      // not toward the enemy
      if ((nav.x[i] - p.x) * (e.s.pos.x - p.x) + (nav.z[i] - p.z) * (e.s.pos.z - p.z) > 0) continue;
      if (sim.lineClear(nav.x[i], nav.y[i] + EYE_HEIGHT, nav.z[i], e.s.pos.x, ty, e.s.pos.z)) continue;
      // reachable in a straight run
      if (!sim.lineClear(p.x, p.y + 0.9, p.z, nav.x[i], nav.y[i] + 0.9, nav.z[i])) continue;
      best = i; bestD = d;
    }
    if (best < 0) return;
    this.coverX = nav.x[best]; this.coverZ = nav.z[best];
    this.coverUntil = sim.tick + Math.round(2.5 * TICK_RATE);
  }

  /**
   * A teammate saw an enemy at (x, y, z). Turn to it if near; maybe go and help
   * (rotate), unless this bot is busy fighting or its job keeps it where it is.
   * rank: how many teammates are nearer to it and free to go.
   */
  hearCallout(sim: Sim, a: Actor, e: Actor, x: number, y: number, z: number, rank = 0): void {
    if (this.seen || this.mode === Mode.Engage) return;
    const d = Math.hypot(x - a.s.pos.x, z - a.s.pos.z);
    if (d > 70) return;
    this.target = e.index;
    this.lastKnownX = x + sim.rng.range(-2.5, 2.5); this.lastKnownY = y; this.lastKnownZ = z + sim.rng.range(-2.5, 2.5);
    this.hasLastKnown = true;
    this.lastSeenTick = sim.tick - TICK_RATE;
    if (this.duty !== Duty.None) { if (d < 30) this.glance(sim); return; }
    // roaming squads send the two nearest; the rest keep covering the map. Defenders never leave a site empty.
    const help = this.roam ? rank < 2 && d < 45
      : !this.attacking && d > 10 && d < 60 && sim.rng.next() < this.skill.rotateChance * (sim.siteAt(x, z) >= 0 ? 1.5 : 0.8) && !sim.lastOnSite(a, x, z);
    if (help) this.travelTo(sim, a, sim.nav.nearest(this.lastKnownX, this.lastKnownY, this.lastKnownZ), Goal.Search);
    else if (d < 30 && this.mode !== Mode.Travel) {
      // watch the direction it came from for a moment
      this.mode = Mode.PreAim;
      this.holdUntil = sim.tick + Math.round(sim.rng.range(1.2, 2.6) * TICK_RATE);
    } else if (d < 30) this.glance(sim);
  }

  /** Free to answer a callout. */
  get free(): boolean { return !this.seen && this.mode !== Mode.Engage && this.duty === Duty.None; }

  /** Looks toward a noise for a moment and keeps going. */
  private glance(sim: Sim): void {
    if (sim.tick > this.glanceUntil + 45) this.glanceUntil = sim.tick + Math.round(sim.rng.range(0.5, 1) * TICK_RATE);
  }

  /** Knows roughly where an unseen enemy is: turn to it and go have a look. */
  private heard(sim: Sim, a: Actor, e: Actor): void {
    const fresh = !this.hasLastKnown || sim.tick - this.lastSeenTick > 90;
    // the further off, the vaguer
    const blur = 1.2 + Math.hypot(e.s.pos.x - a.s.pos.x, e.s.pos.z - a.s.pos.z) * 0.08;
    this.target = e.index;
    this.lastKnownX = e.s.pos.x + sim.rng.range(-blur, blur);
    this.lastKnownY = e.s.pos.y;
    this.lastKnownZ = e.s.pos.z + sim.rng.range(-blur, blur);
    this.hasLastKnown = true;
    this.lastSeenTick = sim.tick;
    if (this.mode === Mode.Engage) return;
    if (this.pressing) { this.glance(sim); return; }
    if (!fresh) return;
    this.mode = Mode.PreAim;
    this.holdUntil = sim.tick + Math.round(sim.rng.range(0.8, 1.8) * (this.roam ? 0.5 : 1) * TICK_RATE);
  }
}

/** Nothing at shin height, a shoulder's width either side, between a bot and a nav point. */
function walkable(sim: Sim, a: Actor, node: number, half = 0.33): boolean {
  const p = a.s.pos, nav = sim.nav, x = nav.x[node], z = nav.z[node];
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < 0.6) return true;
  // up or down stairs and ramps the steps themselves are in the way at shin height: look over them
  const up = Math.abs(nav.y[node] - p.y) > 0.35 ? 1.3 : 0.55, y = nav.y[node] + up;
  const sx = -dz / d * half, sz = dx / d * half;
  return sim.wallClear(p.x + sx, p.y + up, p.z + sz, x + sx, y, z + sz) && sim.wallClear(p.x - sx, p.y + up, p.z - sz, x - sx, y, z - sz);
}

/** Nobody from its squad within 15 m. */
function alone(sim: Sim, a: Actor): boolean {
  for (const b of sim.actors) if (b !== a && b.alive && b.squad === a.squad && Math.hypot(b.s.pos.x - a.s.pos.x, b.s.pos.z - a.s.pos.z) < 15) return false;
  return true;
}

/** Passes a sighting to every living bot in the spotter's squad. */
function callout(sim: Sim, from: Actor, e: Actor): void {
  const x = e.s.pos.x, y = e.s.pos.y, z = e.s.pos.z;
  for (const b of sim.actors) {
    if (b === from || !b.alive || !b.brain || b.squad !== from.squad) continue;
    let rank = 0;
    const d = Math.hypot(b.s.pos.x - x, b.s.pos.z - z);
    for (const o of sim.actors) if (o !== b && o !== from && o.alive && o.brain && o.squad === b.squad && o.brain.free && Math.hypot(o.s.pos.x - x, o.s.pos.z - z) < d) rank++;
    b.brain.hearCallout(sim, b, e, x, y, z, rank);
  }
}
