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
 * gets its refreshes' worth of ticks, give or take the little that makes up for late frames, and
 * the leftover is steered to sit just short of a full tick, so nearly every frame shows nearly the
 * newest state and steady movement moves by the same amount every frame. Any other rate falls back
 * to smoothed real time.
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
    this.locked = ticks >= 1 && ticks <= 2 && Math.abs(intervalMs / T - ticks) < 0.12 * ticks;
    if (!this.locked) return this.smoothed(dtMs, intervalMs);
    const iv = ticks * T;
    // refreshes this frame covers. Only a callback that itself came most of a refresh late counts as two:
    // when the picture misses a refresh, the callbacks slide late over a few frames instead, and counting
    // that as two refreshes on whichever frame it added up on made the view leap (about 40 times a minute
    // on an iPhone 15). What a frame runs over by is paid back over the next ones, too little to see.
    // On a 120 Hz screen a slow phone's frames come a refresh and a half of ours apart (25 ms). Counting each of
    // those as two on its own ran the clock ahead without end, up to seconds, and threw it back when the rate
    // changed: agents died standing up and their limbs came apart. So what is already owed counts too.
    const n = dtMs >= iv * 1.49 ? Math.max(1, Math.round((dtMs + this.carry) / iv)) : 1;
    this.carry += dtMs - n * iv;
    let pay = Math.max(-2, Math.min(2, this.carry * 0.15));
    if (Math.abs(this.carry) > iv * 1.6) pay = this.carry - Math.sign(this.carry) * iv; // more than a refresh out is not a wobble
    this.carry -= pay;
    // the leftover is steered the short way to where it will be once everything is paid back
    let off = (Pacer.PHASE * T - accMs - pay - this.carry) / T;
    off = (off - Math.round(off)) * T;
    return n * iv + pay + Math.max(-0.6, Math.min(0.6, off * 0.1));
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
