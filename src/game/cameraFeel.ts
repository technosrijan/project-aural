import type { Tuning } from '../config/tuning';

/**
 * Camera life that tells you how fast you're moving: a head bob locked to
 * footsteps, a dip when you land, and a slightly wider view while sprinting.
 * Purely visual: it offsets the render camera, never the sim, so aim and hit
 * detection are unaffected (shots trace from the un-bobbed eye).
 */
/**
 * per gun: view punch up (degrees, peak), zoom punch (degrees of FOV), roll punch (degrees).
 * This is the visual kick only: it springs back, while the aim's own climb (the recoil
 * pattern) stays until you pull it down or stop firing.
 */
const SHAKE: [number, number, number][] = [[0.95, 1.3, 0.9], [1.4, 1.7, 1.2], [0.65, 0.95, 0.7], [2.8, 3.4, 2.2], [3.4, 4.0, 1.6]];
/** view punch spring: stiffness and damping ratio (a touch under critical: one soft overshoot) */
const PUNCH_K = 620;
const PUNCH_ZETA = 0.72;

export class CameraFeel {
  /** camera offsets for this frame, metres / radians / degrees */
  offsetY = 0;
  offsetX = 0;
  roll = 0;
  fovAdd = 0;
  /** footstep phase, counted in steps; one step per whole number */
  stepPhase = 0;
  /** 0..1, how much bob is applied (eases in and out with speed) */
  bobWeight = 0;
  /** a step landed this frame: 0 none, else 0..1 loudness */
  stepThisFrame = 0;

  /** per-shot and per-hit camera shake (rad), visual only */
  shakeYaw = 0;
  shakePitch = 0;

  private dip = 0;
  private dipVel = 0;
  private shakeA = 0;
  private shakeT = 0;
  private punch = 0;
  /** view punch (rad): pitch and yaw springs, value and velocity */
  private vpP = 0; private vpPV = 0;
  private vpY = 0; private vpYV = 0;
  private vpR = 0; private vpRV = 0;
  private lean = 0;
  private seed = 1;

  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647 * 2 - 1; }

  /** Your own shot: a short shake and a small zoom punch. gun: gun id (0 rifle, 1 pistol, 2 SMG, 3 shotgun, 4 sniper). */
  shot(gun: number, ads: boolean): void {
    const k = this.tuning.feel.shake;
    if (k <= 0) return;
    const sh = SHAKE[gun] ?? SHAKE[0];
    // a directed punch: the view snaps up (and a little to one side) and springs back.
    // An impulse of v gives a peak of about v / (w e) on a near-critical spring.
    const w = Math.sqrt(PUNCH_K);
    // aimed in the punch stays strong: the sight has to visibly jump for a shot to feel like one
    const peak = sh[0] * k * (ads ? 0.85 : 1) * Math.PI / 180;
    this.vpPV += peak * w * Math.E;
    this.vpYV += peak * w * Math.E * 0.35 * this.rnd();
    this.vpRV += sh[2] * k * (ads ? 0.6 : 1) * Math.PI / 180 * w * Math.E * this.rnd();
    this.punch = Math.min(4.5, this.punch + sh[1] * k * (ads ? 0.6 : 1));
  }

  /**
   * You were hit: the head snaps back and turns away from the shot, with a jolt.
   * side: -1..1, where the shooter is (negative left, positive right); heavy: 0..1 by damage.
   */
  hurt(side = 0, heavy = 0.5): void {
    const k = this.tuning.feel.shake;
    if (k <= 0) return;
    const w = Math.sqrt(PUNCH_K) * Math.E * Math.PI / 180 * k;
    this.vpPV += (1.2 + 1.6 * heavy) * w;
    this.vpYV += side * (1.0 + 1.4 * heavy) * w;
    this.vpRV += (side * 2.2 + this.rnd() * 0.8) * (0.6 + heavy) * w;
    this.shakeA = Math.min(0.022, this.shakeA + (0.008 + 0.01 * heavy) * k);
    this.punch = Math.min(4.5, this.punch + 1.5 * heavy * k);
  }
  /** Your shot brought someone down: the view leans in for a tenth of a second. */
  kill(head: boolean): void { this.punch = Math.min(4.5, this.punch + (head ? 1.7 : 1.15) * this.tuning.feel.shake); }
  private sprintW = 0;
  private landSound = 0;

  constructor(private readonly tuning: Tuning) {}

  /** Call when the player lands, with the downward speed at impact (m/s). */
  land(speed: number): void {
    const k = this.tuning.feel.landingDip;
    if (speed < 2) return;
    this.landSound = Math.min(1, 0.4 + speed * 0.06);
    if (k <= 0) return;
    // a kick to a damped spring; bigger falls dip deeper, capped
    this.dipVel -= Math.min(1.6, (speed - 1.5) * 0.12) * k;
  }

  /** lateral: sideways speed in m/s, + to the right */
  update(dt: number, speedH: number, grounded: boolean, sprinting: boolean, ads: boolean, lateral = 0): void {
    const f = this.tuning.feel, m = this.tuning.movement;
    this.stepThisFrame = this.landSound;
    this.landSound = 0;

    // footsteps: stride grows with speed, so cadence goes from about 2 steps/s walking to 3 sprinting
    const moving = grounded && speedH > 0.4;
    if (moving) {
      const stride = 0.75 + 0.22 * speedH;
      const before = Math.floor(this.stepPhase);
      this.stepPhase += (speedH * dt) / stride;
      if (Math.floor(this.stepPhase) !== before) {
        const loud = speedH <= m.walkSpeed + 0.2 ? 0.25 : speedH > m.runSpeed + 0.2 ? 1 : 0.7;
        this.stepThisFrame = Math.max(this.stepThisFrame, loud);
      }
    }
    const targetW = moving ? Math.min(1, speedH / m.runSpeed) * (ads ? 0.35 : 1) : 0;
    this.bobWeight += (targetW - this.bobWeight) * (1 - Math.exp(-10 * dt));

    const amp = f.headBob * this.bobWeight;
    const ph = this.stepPhase * Math.PI;                   // half a cycle per step
    this.offsetY = -0.028 * amp * (1 - Math.cos(2 * ph)) * 0.5; // dips once per step
    this.offsetX = 0.016 * amp * Math.sin(ph);             // sways left/right over two steps
    this.roll = 0.0045 * amp * Math.sin(ph);

    // landing dip: critically damped-ish spring back to 0
    const kSpring = 170, damp = 22;
    this.dipVel += (-kSpring * this.dip - damp * this.dipVel) * dt;
    this.dip += this.dipVel * dt;
    if (this.dip < -0.18) { this.dip = -0.18; if (this.dipVel < 0) this.dipVel = 0; }
    this.offsetY += this.dip;

    // strafe lean: the head tips a little into the direction you move
    const leanTarget = grounded ? -0.011 * f.headBob * Math.max(-1, Math.min(1, lateral / m.runSpeed)) * (ads ? 0.3 : 1) : 0;
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-8 * dt));
    this.roll += this.lean;

    // shot shake: a fast jitter that dies in about a tenth of a second
    this.shakeT += dt;
    if (this.shakeA > 1e-5) {
      const ph = this.shakeT * 70;
      this.shakeYaw = this.shakeA * (Math.sin(ph) * 0.7 + this.rnd() * 0.3);
      this.shakePitch = this.shakeA * (Math.cos(ph * 1.3) * 0.7 + this.rnd() * 0.3);
      this.shakeA *= Math.exp(-24 * dt);
    } else { this.shakeYaw = 0; this.shakePitch = 0; this.shakeA = 0; }
    // view punch springs, in small substeps so a long frame stays stable
    const D = 2 * PUNCH_ZETA * Math.sqrt(PUNCH_K);
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.vpPV += (-PUNCH_K * this.vpP - D * this.vpPV) * h; this.vpP += this.vpPV * h;
      this.vpYV += (-PUNCH_K * this.vpY - D * this.vpYV) * h; this.vpY += this.vpYV * h;
      this.vpRV += (-PUNCH_K * this.vpR - D * this.vpRV) * h; this.vpR += this.vpRV * h;
    }
    this.shakePitch += this.vpP;
    this.shakeYaw += this.vpY;
    this.roll += this.vpR;
    this.punch *= Math.exp(-16 * dt);

    this.sprintW += ((sprinting ? 1 : 0) - this.sprintW) * (1 - Math.exp(-7 * dt));
    this.fovAdd = f.sprintFov * this.sprintW - this.punch;
  }

  /** current landing dip (m, negative), for the gun */
  get landDip(): number { return this.dip; }

  /** 0..1 sprint blend, eased, for the gun pose */
  get sprintWeight(): number { return this.sprintW; }
}
