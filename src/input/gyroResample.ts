/**
 * Turns gyro samples, which arrive on the sensor's own clock, into an even per-frame rotation.
 *
 * The motion sensor and the display both run near 60 Hz but are not in step, so adding each
 * sample's rotation as it arrives gives some frames two samples and some none: steady turns
 * judder even when every frame is on time. Here the rotation is integrated exactly up to the
 * newest sample, then carried forward to the frame's time with the newest rate (capped, so a
 * stalled sensor stops the view rather than letting it run on). Each frame takes the change in
 * that estimate. Over time the sum equals the true integrated rotation, so nothing drifts and no
 * lag is added.
 */
export class GyroResampler {
  private accY = 0;
  private accP = 0;
  private rateY = 0;
  private rateP = 0;
  private lastT = -1;
  private outY = 0;
  private outP = 0;
  /** how far past the newest sample the estimate may be carried, ms */
  constructor(private readonly maxExtrapMs = 25) {}

  /** A sample at time t (ms) of view rotation rates in degrees per second. */
  push(t: number, rateY: number, rateP: number): void {
    if (this.lastT >= 0 && t > this.lastT) {
      const dt = Math.min(50, t - this.lastT) / 1000;
      // trapezoid between the previous rate and this one
      this.accY += (this.rateY + rateY) * 0.5 * dt;
      this.accP += (this.rateP + rateP) * 0.5 * dt;
    }
    if (this.lastT < 0 || t >= this.lastT) this.lastT = t;
    this.rateY = rateY;
    this.rateP = rateP;
  }

  /** Rotation in degrees since the previous take(), for a frame shown at time t (ms). */
  take(t: number, out: { yaw: number; pitch: number }): void {
    if (this.lastT < 0) { out.yaw = 0; out.pitch = 0; return; }
    let ahead = t - this.lastT;
    if (ahead < 0) ahead = 0; else if (ahead > this.maxExtrapMs) ahead = this.maxExtrapMs;
    const estY = this.accY + this.rateY * ahead / 1000;
    const estP = this.accP + this.rateP * ahead / 1000;
    out.yaw = estY - this.outY;
    out.pitch = estP - this.outP;
    // keep the numbers small: rebase everything on what has been handed out
    this.accY -= estY; this.accP -= estP;
    this.outY = 0; this.outP = 0;
  }

  /** Drops any rotation not yet taken (gyro switched off, view reset). */
  reset(): void {
    this.accY = this.accP = this.rateY = this.rateP = 0;
    this.outY = this.outP = 0;
    this.lastT = -1;
  }
}
