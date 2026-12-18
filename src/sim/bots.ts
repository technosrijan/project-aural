import { BTN_ACT, BTN_FIRE, BTN_JUMP, BTN_RELOAD, BTN_WALK, EYE_HEIGHT, TICK_DT, TICK_RATE } from './core';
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
 * gunfire nearby is heard.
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
  },
  normal: {
    reactionMs: 430, turnDegS: 320, aimErrDeg: 6.5, errTau: 0.6, headChance: 0.12, recoilComp: 0.45,
    burstMin: 2, burstMax: 4, pauseMs: 450, stopToShoot: 0.85, fovDeg: 105, pushChance: 0.3,
    holdMinS: 6, holdMaxS: 14, hearing: 28, wobbleDeg: 1.1, flinchDeg: 5, strafePush: 0.45, spotRange: 40,
  },
  hard: {
    reactionMs: 260, turnDegS: 520, aimErrDeg: 3.5, errTau: 0.35, headChance: 0.35, recoilComp: 0.8,
    burstMin: 3, burstMax: 5, pauseMs: 280, stopToShoot: 0.95, fovDeg: 120, pushChance: 0.5,
    holdMinS: 4, holdMaxS: 11, hearing: 40, wobbleDeg: 0.5, flinchDeg: 2.5, strafePush: 1, spotRange: 55,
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

  constructor(readonly skill: BotSkill, public post: number) {}

  /** The match moved this bot's post: head there unless it's in a fight. */
  retarget(sim: Sim, a: Actor, node: number): void {
    if (node < 0 || node === this.post) return;
    this.post = node;
    if (this.mode !== Mode.Engage && !this.seen) this.travelTo(sim, a, node, Goal.Post);
  }

  reset(sim: Sim, a: Actor): void {
    this.target = -1; this.seen = false; this.hasLastKnown = false; this.lastSeenTick = -9999;
    this.aimYaw = a.s.yaw; this.aimPitch = 0; this.burstLeft = 0; this.mvX = 0; this.mvZ = 0;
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
      const ex = p.pos.x, ey = p.pos.y + EYE_HEIGHT, ez = p.pos.z;
      const rm = rangeMul(Math.hypot(tgt.s.pos.x - ex, tgt.s.pos.z - ez));
      if (this.mode !== Mode.Engage) {
        this.mode = Mode.Engage;
        // slower to react and further off at range
        const react = s.reactionMs * (1 + (rm - 1) * 0.5);
        this.canFireAt = t + Math.round(react / 1000 * TICK_RATE * sim.rng.range(0.8, 1.25));
        this.errYaw = sim.rng.range(-1, 1) * s.aimErrDeg * rm * DEG;
        this.errPitch = sim.rng.range(-0.6, 0.6) * s.aimErrDeg * rm * DEG;
        // headshots get rarer with range
        this.aimHead = sim.rng.next() < s.headChance / rm;
        this.burstLeft = 0; this.pauseUntil = 0;
      }
      const ty = tgt.s.pos.y + (this.aimHead ? BODY.headY : BODY.chestY);
      const dx = tgt.s.pos.x - ex, dy = ty - ey, dz = tgt.s.pos.z - ez;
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
        const settled = !this.standStill || speed <= sim.tuning.movement.accurateBelow + 0.2;
        if (this.burstLeft > 0 && settled) {
          firing = true;
          this.burstLeft--;
          if (this.burstLeft === 0) this.pauseUntil = t + Math.round(s.pauseMs / 1000 * TICK_RATE * sim.rng.range(0.7, 1.4));
        }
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
      if (!shooting && this.strafe !== 0) {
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
          if (d < 0.7 && Math.abs(nav.y[nd] - p.pos.y) < 1.6) {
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
    if (this.act && !this.seen) { c.moveX = 0; c.moveY = 0; this.mvX = 0; this.mvZ = 0; c.buttons = (c.buttons & ~BTN_RELOAD) | BTN_ACT; }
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
      a.s.prevPos.copy(a.s.pos);
      this.stuck = 0;
      this.rescues++;
    }
  }

  private perceive(sim: Sim, a: Actor): void {
    const s = this.skill, p = a.s, t = sim.tick;
    const ex = p.pos.x, ey = p.pos.y + EYE_HEIGHT, ez = p.pos.z;
    const halfFov = s.fovDeg * 0.5 * DEG;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < sim.actors.length; i++) {
      const e = sim.actors[i];
      if (!e.alive || !sim.foes(a, e) || e.guardUntil > t) continue;
      const dx = e.s.pos.x - ex, dz = e.s.pos.z - ez;
      const d = Math.hypot(dx, dz);
      const hitByThem = a.lastHitBy === i && t - a.lastHitTick < 20;
      if (d > (hitByThem ? 90 : s.spotRange)) continue;
      const ang = Math.abs(wrap(Math.atan2(-dx, -dz) - this.aimYaw));
      if (ang > halfFov && d > 3 && !hitByThem) {
        // out of view: can still hear gunfire
        if (t - e.lastShotTick < 12 && d < s.hearing) this.heard(sim, e);
        continue;
      }
      const head = e.s.pos.y + BODY.headY, chest = e.s.pos.y + BODY.chestY;
      if (sim.lineClear(ex, ey, ez, e.s.pos.x, head, e.s.pos.z) || sim.lineClear(ex, ey, ez, e.s.pos.x, chest, e.s.pos.z)) {
        if (d < bestD) { bestD = d; best = i; }
      } else if (hitByThem || (t - e.lastShotTick < 12 && d < s.hearing)) this.heard(sim, e);
    }
    if (best >= 0) {
      const e = sim.actors[best];
      this.seen = true;
      this.target = best;
      this.lastSeenTick = t;
      this.lastKnownX = e.s.pos.x; this.lastKnownY = e.s.pos.y; this.lastKnownZ = e.s.pos.z;
      this.hasLastKnown = true;
    } else this.seen = false;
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
