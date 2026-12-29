/**
 * Dynamic resolution driven by dropped frames. iOS gives no GPU timer, so a dropped
 * frame is the only load signal. Single hitches and vsync jitter (which happen at any
 * resolution) must not lower the scale, so it steps down only under sustained
 * pressure: DROP_WINDOW_COUNT drops inside DROP_WINDOW_MS. It steps back up after a
 * clean stretch; if a step up is followed by drops within a second, the wait doubles.
 */
export class ResolutionController {
  static readonly DROP_WINDOW_MS = 2000;
  static readonly DROP_WINDOW_COUNT = 5;
  scale = 1;
  private cleanMs = 0;
  private waitMs = 2000;
  private justRaised = false;
  private sinceRaiseMs = 0;
  private sinceStepMs = 1e9;
  // times (ms since start) of the most recent drops, a tiny ring
  private readonly dropAt = new Float64Array(8);
  private dropHead = 0;
  private clock = 0;
  /** how far the frames have slid behind the beat without any one of them being very late (ms) */
  private slid = 0;

  reset(scale: number): void {
    this.scale = scale; this.cleanMs = 0; this.waitMs = 2000; this.justRaised = false;
    this.dropAt.fill(-1e9); this.clock = 0; this.slid = 0; this.sinceStepMs = 1e9;
  }

  constructor() { this.dropAt.fill(-1e9); }

  /**
   * warm: the refresh rate is known; before that, frames are not judged. intervalMs: the time between frames aimed
   * at, not the one reached: judged against its own average, a phone stuck at 50 a second never looked late.
   */
  update(frameMs: number, intervalMs: number, minScale: number, warm = true, lateMs = intervalMs * 1.5): number {
    this.clock += frameMs;
    this.sinceStepMs += frameMs;
    if (!warm) return this.scale;
    let dropped = frameMs > lateMs && frameMs < 250; // ignore stalls from tab switches
    // a phone can also lose a refresh a few milliseconds at a time
    if (frameMs > lateMs) this.slid = 0;
    else if ((this.slid = Math.max(0, this.slid + frameMs - intervalMs)) >= intervalMs) { this.slid -= intervalMs; dropped = true; }
    if (this.justRaised) {
      this.sinceRaiseMs += frameMs;
      if (dropped && this.sinceRaiseMs < 1000) {
        // the step up caused it: go back and wait longer next time
        this.scale = Math.max(minScale, this.scale - 0.05);
        this.waitMs = Math.min(30000, this.waitMs * 2);
        this.justRaised = false;
        this.cleanMs = 0;
        this.sinceStepMs = 0;
        return this.scale;
      } else if (this.sinceRaiseMs >= 1000) {
        this.justRaised = false;
      }
    }
    if (dropped) {
      this.dropAt[this.dropHead] = this.clock;
      this.dropHead = (this.dropHead + 1) % this.dropAt.length;
      this.cleanMs = 0;
      let recent = 0;
      for (let i = 0; i < this.dropAt.length; i++) {
        if (this.clock - this.dropAt[i] <= ResolutionController.DROP_WINDOW_MS) recent++;
      }
      if (recent >= ResolutionController.DROP_WINDOW_COUNT && this.sinceStepMs > 500) {
        this.scale = Math.max(minScale, this.scale - 0.1);
        this.sinceStepMs = 0;
      }
    } else {
      this.cleanMs += frameMs;
      if (this.cleanMs >= this.waitMs && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.05);
        this.cleanMs = 0;
        this.justRaised = true;
        this.sinceRaiseMs = 0;
        this.sinceStepMs = 0;
      }
    }
    return this.scale;
  }
}
