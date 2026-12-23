import { BTN_ABILITY, BTN_ACT, BTN_CROUCH, BTN_FIRE, BTN_JUMP, BTN_RELOAD, BTN_WALK, EYE_HEIGHT, TICK_DT, TICK_RATE, eyeHeight } from './core';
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
}

/**
 * How much worse a bot aims and reacts at distance d (1 up close). A thumb on glass
 * can't hold a 1-pixel target, so bots shouldn't either: past ~12 m their wander,
 * first-sight error and reaction time all grow with range.
 */
export function rangeMul(d: number): number { return 1 + Math.max(0, d - 12) / 16; }

export const SKILLS: Record<Difficulty, BotSkill> = {
  easy: {
    reactionMs: 600, turnDegS: 200, aimErrDeg: 9, errTau: 0.8, headChance: 0.05, recoilComp: 0.25,
    burstMin: 2, burstMax: 3, pauseMs: 600, stopToShoot: 0.6, fovDeg: 95, pushChance: 0.2,
    holdMinS: 8, holdMaxS: 16, hearing: 20, wobbleDeg: 1.8, flinchDeg: 7, strafePush: 0.4, spotRange: 30,
    footsteps: 9, rotateChance: 0.2, coverChance: 0.3,
  },
  normal: {
    reactionMs: 430, turnDegS: 320, aimErrDeg: 6.5, errTau: 0.6, headChance: 0.12, recoilComp: 0.45,
    burstMin: 2, burstMax: 4, pauseMs: 450, stopToShoot: 0.85, fovDeg: 105, pushChance: 0.3,
    holdMinS: 6, holdMaxS: 14, hearing: 28, wobbleDeg: 1.1, flinchDeg: 5, strafePush: 0.45, spotRange: 40,
    footsteps: 13, rotateChance: 0.4, coverChance: 0.6,
  },
  hard: {
    reactionMs: 260, turnDegS: 520, aimErrDeg: 3.5, errTau: 0.35, headChance: 0.35, recoilComp: 0.8,
    burstMin: 3, burstMax: 5, pauseMs: 280, stopToShoot: 0.95, fovDeg: 120, pushChance: 0.5,
    holdMinS: 4, holdMaxS: 11, hearing: 40, wobbleDeg: 0.5, flinchDeg: 2.5, strafePush: 1, spotRange: 55,
    footsteps: 17, rotateChance: 0.6, coverChance: 0.85,
  },
};

const enum Mode { Travel = 0, Hold = 1, Engage = 2, PreAim = 3 }
/** why the bot is travelling, decides what it does on arrival */
const enum Goal { Post = 0, Peek = 1, PeekBack = 2, Push = 3, Search = 4 }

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

  /** The match moved this bot's post: head there unless it's in a fight. */
  retarget(sim: Sim, a: Actor, node: number): void {
    if (node < 0 || node === this.post) return;
    this.post = node;
    if (this.mode !== Mode.Engage && !this.seen) this.travelTo(sim, a, node, Goal.Post);
  }

  reset(sim: Sim, a: Actor): void {
    this.target = -1; this.seen = false; this.hasLastKnown = false; this.lastSeenTick = -9999;
    this.aimYaw = a.s.yaw; this.aimPitch = 0; this.burstLeft = 0; this.mvX = 0; this.mvZ = 0;
    this.smokePhase = 0; this.coverUntil = -1; this.yieldUntil = -1;
    this.travelTo(sim, a, this.post, Goal.Post);
  }

  private travelTo(sim: Sim, a: Actor, goal: number, why: Goal): void {
    const nav = sim.nav, p = a.s.pos;
    const start = nav.nearest(p.x, p.y, p.z);
    this.pathLen = nav.path(start, goal, this.path);
    this.pathI = 0;
    if (this.pathLen === 0) { this.path[0] = goal; this.pathLen = 1; }
    // skip the first node if we're already past it toward the second
    if (this.pathLen > 1) {
      const n0 = this.path[0], n1 = this.path[1];
      const d0 = Math.hypot(nav.x[n0] - p.x, nav.z[n0] - p.z);
      if (d0 < 1.5 || Math.hypot(nav.x[n1] - p.x, nav.z[n1] - p.z) < nav.dist(n0, n1)) this.pathI = 1;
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
      const rm = rangeMul(Math.hypot(tgt.s.pos.x - ex, tgt.s.pos.z - ez));
      if (this.mode !== Mode.Engage) {
        // holding an angle pays: whoever was standing still, already looking there, is quicker and closer on
        // target than someone who walks into view mid-stride (true for a person holding against bots too)
        const off0 = Math.abs(wrap(Math.atan2(-(tgt.s.pos.x - ex), -(tgt.s.pos.z - ez)) - this.aimYaw));
        const ready = this.mode !== Mode.Travel && off0 < 25 * DEG, walking = this.mode === Mode.Travel;
        this.mode = Mode.Engage;
        // slower to react and further off at range
        const react = s.reactionMs * (1 + (rm - 1) * 0.5) * (ready ? 0.75 : walking ? 1.15 : 1);
        this.canFireAt = t + Math.round(react / 1000 * TICK_RATE * sim.rng.range(0.8, 1.25));
        const err = s.aimErrDeg * rm * DEG * (ready ? 0.65 : walking ? 1.1 : 1);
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
      wantYaw = exactYaw + this.errYaw + wob * Math.sin(ph * 1.7);
      wantPitch = exactPitch + this.errPitch + wob * 0.6 * Math.sin(ph * 2.3 + 1);
      // shoot once reacted and roughly on target
      const tol = Math.atan((this.aimHead ? BODY.headRadius * 2.2 : BODY.radius * 1.6) / Math.max(dist, 1)) + 0.4 * DEG;
      const off = Math.hypot(wrap(this.aimYaw - exactYaw), this.aimPitch - exactPitch);
      const longRange = dist > 28;
      if (t >= this.canFireAt && t >= this.pauseUntil) {
        if (this.burstLeft <= 0 && off < tol * 1.6) {
          const shots = longRange ? 1 + sim.rng.int(2) : s.burstMin + sim.rng.int(s.burstMax - s.burstMin + 1);
          this.burstLeft = Math.round(shots * 6.2);
          this.standStill = sim.rng.next() < s.stopToShoot;
        }
        // a bot that stops to shoot waits until it has actually stopped (counter-strafe)
        const speed = Math.hypot(p.vel.x, p.vel.z);
        const settled = !this.standStill || speed <= sim.move.accurateBelow + 0.2;
        if (this.burstLeft > 0 && settled) {
          firing = true;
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
      if (firing) c.buttons |= BTN_FIRE;
      // movement, like a person on a phone: a short side step between bursts, then plant and
      // shoot. A step keeps its direction for a moment and usually swaps next time.
      if (t >= this.strafeUntil) {
        const swap = sim.rng.next() < 0.65;
        this.strafe = this.strafe === 0 ? (sim.rng.next() < 0.5 ? -1 : 1) : swap ? -this.strafe : this.strafe;
        if (sim.rng.next() < 0.15) this.strafe = 0; // sometimes just hold the angle
        this.strafeUntil = t + Math.round(sim.rng.range(0.35, 0.75) * TICK_RATE);
      }
      const shooting = this.burstLeft > 0 && this.standStill;
      // some fights a bot drops into a crouch while it plants and shoots (more often the better it is)
      if (this.crouchFight && shooting && this.coverUntil < t) c.buttons |= BTN_CROUCH;
      if (this.coverUntil >= t) {
        // run for the cover point, gun still on the enemy
        const cx = this.coverX - p.pos.x, cz = this.coverZ - p.pos.z, cd = Math.hypot(cx, cz);
        if (cd < 0.6) this.coverUntil = -1;
        else { mx = cx / cd; mz = cz / cd; moveSpeed = 1; }
      } else if (!shooting && this.strafe !== 0) {
        mx = Math.cos(exactYaw) * this.strafe; mz = -Math.sin(exactYaw) * this.strafe; moveSpeed = s.strafePush;
        if (firing) c.buttons |= BTN_WALK;
      }
    } else {
      // ---------------- no target in sight
      if (this.mode === Mode.Engage) {
        // just lost it: pre-aim where it was
        this.mode = Mode.PreAim;
        this.holdUntil = t + Math.round(sim.rng.range(1.0, 2.2) * TICK_RATE);
      }
      if (this.mode === Mode.PreAim) {
        if (this.hasLastKnown) {
          const dx = this.lastKnownX - p.pos.x, dz = this.lastKnownZ - p.pos.z;
          wantYaw = Math.atan2(-dx, -dz);
          wantPitch = Math.atan2(this.lastKnownY + BODY.chestY - (p.pos.y + EYE_HEIGHT), Math.hypot(dx, dz));
        }
        if (t >= this.holdUntil) {
          if (this.hasLastKnown) {
            this.travelTo(sim, a, sim.nav.nearest(this.lastKnownX, this.lastKnownY, this.lastKnownZ), Goal.Search);
          } else this.travelTo(sim, a, this.post, Goal.Post);
        }
      } else if (this.mode === Mode.Hold) {
        const scan = Math.sin((t + a.index * 97) * 0.013) * 18 * DEG;
        wantYaw = this.holdYaw + scan;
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
            moveSpeed = this.goal === Goal.Peek || this.goal === Goal.Search ? 0.45 : 1;
            // ease off when coming up to the last node instead of stopping dead on it
            if (this.pathI === this.pathLen - 1) moveSpeed *= Math.min(1, 0.35 + tdn / 2.2);
            wantYaw = Math.atan2(-mx, -mz);
            if (this.hasLastKnown && this.goal === Goal.Search && t - this.lastSeenTick < 6 * TICK_RATE) {
              const lx = this.lastKnownX - p.pos.x, lz = this.lastKnownZ - p.pos.z;
              wantYaw = Math.atan2(-lx, -lz); // walk in, gun on the last seen spot
            }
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

    // attackers smoke off the site on the way in: get the smoke out, aim past the post toward
    // where defenders hold, lob it, and carry on (once a round)
    if (this.attacking && !this.seen && this.mode === Mode.Travel && this.goal === Goal.Post && a.load.smokes > 0) {
      const nav = sim.nav, px = nav.x[this.post], pz = nav.z[this.post];
      const dpost = Math.hypot(px - p.pos.x, pz - p.pos.z);
      if (this.smokePhase === 0 && dpost < 24 && dpost > 9 && !a.abilityOut && sim.rng.next() < 0.04) {
        this.smokePhase = 1; this.smokeTick = t; c.buttons |= BTN_ABILITY;
      } else if (this.smokePhase === 1) {
        const ds = sim.map.defenderSpawn;
        const fx = px + (ds.x0 + 2 * ds.dx - px) * 0.25, fz = pz + (ds.z - pz) * 0.25;
        wantYaw = Math.atan2(-(fx - p.pos.x), -(fz - p.pos.z));
        wantPitch = 0.16;
        mx = 0; mz = 0; moveSpeed = 0;
        if (t - this.smokeTick > 0.5 * TICK_RATE && Math.abs(wrap(this.aimYaw - wantYaw)) < 0.08) { c.buttons |= BTN_FIRE; this.smokePhase = 2; }
        else if (t - this.smokeTick > 2.5 * TICK_RATE) { c.buttons |= BTN_ABILITY; this.smokePhase = 2; } // give up, put it away
      }
    }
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

  private arrive(sim: Sim, a: Actor): void {
    const nav = sim.nav, n = this.node;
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
    if (this.roam) { this.travelTo(sim, a, sim.roamNode(a), Goal.Post); return; }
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
    if (this.stuck === 4) { const g = this.node, why = this.goal; this.travelTo(sim, a, g, why); this.stuck = 4; }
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
        if (loud) this.heard(sim, e);
        continue;
      }
      // a peeking head or shoulder round a corner is seen
      const hp = aimPoint(e.s, true, seeH), cp = aimPoint(e.s, false, seeC);
      if (sim.lineClear(ex, ey, ez, hp.x, hp.y, hp.z) || sim.lineClear(ex, ey, ez, cp.x, cp.y, cp.z)) {
        this.crowd++;
        if (d < bestD) { bestD = d; best = i; }
      } else if (hitByThem || loud) this.heard(sim, e);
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
   * (rotate), unless this bot is busy fighting or its role keeps it on site.
   */
  hearCallout(sim: Sim, a: Actor, e: Actor, x: number, y: number, z: number): void {
    if (this.seen || this.mode === Mode.Engage) return;
    const d = Math.hypot(x - a.s.pos.x, z - a.s.pos.z);
    if (d > 70) return;
    this.target = e.index;
    this.lastKnownX = x + sim.rng.range(-2.5, 2.5); this.lastKnownY = y; this.lastKnownZ = z + sim.rng.range(-2.5, 2.5);
    this.hasLastKnown = true;
    this.lastSeenTick = sim.tick - TICK_RATE;
    const help = this.roam || (!this.attacking && d > 10 && d < 60 && sim.rng.next() < this.skill.rotateChance * (sim.siteAt(x, z) >= 0 ? 2 : 1));
    if (help) this.travelTo(sim, a, sim.nav.nearest(this.lastKnownX, this.lastKnownY, this.lastKnownZ), Goal.Search);
    else if (d < 30 && this.mode !== Mode.Travel) {
      // watch the direction it came from for a moment
      this.mode = Mode.PreAim;
      this.holdUntil = sim.tick + Math.round(sim.rng.range(1.2, 2.6) * TICK_RATE);
    }
  }

  /** Knows roughly where an unseen enemy is: turn to it and go have a look. */
  private heard(sim: Sim, e: Actor): void {
    const fresh = !this.hasLastKnown || sim.tick - this.lastSeenTick > 90;
    this.target = e.index;
    this.lastKnownX = e.s.pos.x + sim.rng.range(-2, 2);
    this.lastKnownY = e.s.pos.y;
    this.lastKnownZ = e.s.pos.z + sim.rng.range(-2, 2);
    this.hasLastKnown = true;
    this.lastSeenTick = sim.tick;
    if (fresh && this.mode !== Mode.Engage) {
      this.mode = Mode.PreAim;
      this.holdUntil = sim.tick + Math.round(sim.rng.range(0.8, 1.8) * TICK_RATE);
    }
  }
}

/** Nobody from its squad within 15 m. */
function alone(sim: Sim, a: Actor): boolean {
  for (const b of sim.actors) if (b !== a && b.alive && b.squad === a.squad && Math.hypot(b.s.pos.x - a.s.pos.x, b.s.pos.z - a.s.pos.z) < 15) return false;
  return true;
}

/** Passes a sighting to every living bot in the spotter's squad. */
function callout(sim: Sim, from: Actor, e: Actor): void {
  for (const b of sim.actors) {
    if (b === from || !b.alive || !b.brain || b.squad !== from.squad) continue;
    b.brain.hearCallout(sim, b, e, e.s.pos.x, e.s.pos.y, e.s.pos.z);
  }
}
