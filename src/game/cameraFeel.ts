import type { Tuning } from '../config/tuning';

/**
 * Camera life that tells you how fast you're moving: a head bob locked to
 * footsteps, a dip when you land, and a slightly wider view while sprinting.
 * Purely visual: it offsets the render camera, never the sim, so aim and hit
 * detection are unaffected (shots trace from the un-bobbed eye).
 */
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

  private dip = 0;
  private dipVel = 0;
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

  update(dt: number, speedH: number, grounded: boolean, sprinting: boolean, ads: boolean): void {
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

    this.sprintW += ((sprinting ? 1 : 0) - this.sprintW) * (1 - Math.exp(-7 * dt));
    this.fovAdd = f.sprintFov * this.sprintW;
  }

  /** current landing dip (m, negative), for the gun */
  get landDip(): number { return this.dip; }

  /** 0..1 sprint blend, eased, for the gun pose */
  get sprintWeight(): number { return this.sprintW; }
}
