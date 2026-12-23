/**
 * Decides how much game time each frame gets.
 *
 * The world advances in fixed 60-a-second ticks and frames are drawn between the last two
 * ticks. Feeding it raw frame times goes wrong in two ways: the timestamps wobble by a few
 * milliseconds although the screen refreshes evenly, and with ticks and refreshes at the same
 * rate the boundary drifts, so some frames get no tick and some get two, and what you see
 * trails the newest tick by anything up to 17 ms.
 *
 * When the refresh is a whole number of ticks (60 Hz, or 30 Hz in Low Power Mode) each frame
 * gets exactly its refreshes' worth of ticks and the leftover is steered to sit just short of
 * a full tick, so every frame shows nearly the newest state and steady movement moves by the
 * same amount every frame. Any other rate falls back to smoothed real time.
 */
export class Pacer {
  static readonly TICK_MS = 1000 / 60;
  /** where in a tick frames are drawn: near 1 shows the newest state, the rest is room for steering */
  static readonly PHASE = 0.9;
  private carry = 0;
  private debt = 0;
  locked = false;

  /**
   * How far this frame's callback ran behind the even beat of the screen (ms, negative when early). Frames are
   * shown evenly however unevenly their callbacks come, so whatever is read off for a moment in time (how far
   * the phone has turned, where a leg is in its step) is read for `now - behind`: read at the callback's own time,
   * a steady turn moves by 14 ms on one frame and 20 ms on the next, which shows as a fine shake.
   */
  get behind(): number { return this.locked ? this.carry : this.debt; }

  reset(): void { this.carry = 0; this.debt = 0; this.locked = false; }

  /**
   * dtMs: time since the last frame. intervalMs: median refresh interval, once `warm`.
   * accMs: game time already waiting for the next tick. Returns the game time to add (ms).
   */
  step(dtMs: number, intervalMs: number, warm: boolean, accMs: number): number {
    const T = Pacer.TICK_MS;
    if (!warm || dtMs > 100 || !(intervalMs > 4)) { this.reset(); return dtMs; }
    const ticks = Math.round(intervalMs / T);
    this.locked = ticks >= 1 && ticks <= 2 && Math.abs(intervalMs / T - ticks) < 0.07 * ticks;
    if (!this.locked) return this.smoothed(dtMs, intervalMs);
    const iv = ticks * T;
    // refreshes this frame covers. A late callback is followed by an early one, so what one frame
    // runs over is carried to the next; only a frame that is really most of a refresh late counts as two
    const due = (dtMs + this.carry) / iv;
    const n = Math.max(1, Math.floor(due + 0.3));
    this.carry = Math.max(-iv, Math.min(iv, dtMs + this.carry - n * iv)) * 0.9;
    const steer = (Pacer.PHASE * T - accMs) * 0.1;
    return n * iv + Math.max(-0.6, Math.min(0.6, steer));
  }

  /** Other refresh rates: whole refreshes, with real drift paid back a little each frame. */
  private smoothed(dtMs: number, iv: number): number {
    const n = Math.max(1, Math.round(dtMs / iv));
    let step = n * iv;
    if (Math.abs(dtMs - step) > iv * 0.3) { this.debt = 0; return dtMs; }
    this.debt += dtMs - step;
    const pay = this.debt * 0.1;
    step += pay; this.debt -= pay;
    return step;
  }
}
