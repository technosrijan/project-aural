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
  /** the last frame came nearly two refreshes after the one before: the next one tells what it was */
  private unsure = false;
  /** what such frames turned out to be lately: above 0 callbacks that were only late, below refreshes that were lost */
  private onlyLate = 0;
  locked = false;

  /**
   * How far this frame's callback ran behind the even beat of the screen (ms, negative when early). Frames are
   * shown evenly however unevenly their callbacks come, so whatever is read off for a moment in time (how far
   * the phone has turned, where a leg is in its step) is read for `now - behind`: read at the callback's own time,
   * a steady turn moves by 14 ms on one frame and 20 ms on the next, which shows as a fine shake.
   */
  get behind(): number { return this.locked ? this.carry : this.debt; }

  reset(): void { this.carry = 0; this.debt = 0; this.locked = this.unsure = false; }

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
    // refreshes this frame covers. A callback is often late on its own, by up to 13 ms, and the next one early by as
    // much: 25 times a minute on an iPhone 15, whatever the graphics, and no refresh was lost. Counted as two, the
    // world and the view leapt two steps on it and then dragged for a dozen frames. When a refresh really is
    // lost, the callbacks mostly slide late over a few frames, and counting that as two on whichever frame it added
    // up on made the same leap. So a late one counts as one, and what it runs over by is paid back over the next ones, too
    // little to see. Two (or more) only when it came nearly two refreshes after the last.
    // On a 120 Hz screen a slow phone's frames come a refresh and a half of ours apart (25 ms), one after another. That
    // isn't a late callback, so once half a refresh is owed what is owed counts too: counting each of those on its own ran
    // the clock ahead without end, up to seconds, and threw it back when the rate changed: agents died standing up and
    // their limbs came apart.
    // Nearly two can still be one that is only late (31 ms, seven times in a minute of WebGPU, with no refresh lost). The
    // frame after tells: it follows at once, or a whole refresh later. What such frames were lately decides for the next one.
    if (this.unsure) this.onlyLate = Math.max(-2, Math.min(3, this.onlyLate + (dtMs < iv * 0.72 ? 1 : -1)));
    const far = dtMs >= iv * 1.85; this.unsure = far && dtMs < iv * 2.2;
    const two = (far && !(this.unsure && this.onlyLate > 0)) || (dtMs >= iv * 1.49 && this.carry >= iv * 0.5);
    const n = two ? Math.max(1, Math.round((dtMs + this.carry) / iv)) : 1;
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
