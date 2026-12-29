/**
 * How many frames never came, counted from time: a minute at 60 is 3600 frames, so 3546 of them in a minute means
 * 54 refreshes of the screen showed an old picture. Counting only the frames that came very late (half a refresh over)
 * finds few of those, because a phone usually slips by a few milliseconds a frame until a whole refresh is gone.
 */

/**
 * Screens don't run at exactly 60: an iPhone 15 comes out near 60.1, others a little under, which over a minute adds up
 * to several frames that were never lost, or hides as many that were. That builds up over hundreds of frames, and a
 * lost refresh over a few dozen at most, so what is owed leaks away at a little more than any screen drifts.
 */
const LEAK = 0.003;

export interface Shortfall {
  /** frames that should have come and didn't; and their share of all that should have (%) */
  missed: number; pct: number;
  /** when a whole frame had been lost (s from the first), and how many of those had the game's own code run long just before */
  atS: number[]; fromCode: number;
  /** the frames those moments fell on */
  at: number[];
}

/** ms: every frame's time; target: what it should have taken (it can change on the way); cpu: how long the game's own code took. */
export function shortfall(ms: ArrayLike<number>, target: ArrayLike<number>, cpu?: ArrayLike<number>): Shortfall {
  const n = ms.length, at: { i: number; s: number; code: boolean }[] = [];
  let due = 0, owed = 0, slow = false, t = 0;
  for (let i = 0; i < n; i++) {
    const x = ms[i] / target[i];
    due += x; t += ms[i];
    // (this frame came late because of what the one before it did)
    if (cpu && i && cpu[i - 1] > target[i - 1] * 0.6) slow = true;
    owed += x - 1;
    owed -= Math.sign(owed) * Math.min(LEAK, Math.abs(owed));
    if (owed >= 0.7) { const k = Math.round(owed); owed -= k; for (let j = 0; j < k; j++) at.push({ i, s: +(t / 1000).toFixed(1), code: slow }); slow = false; }
    else if (owed <= -0.7) { owed += 1; at.pop(); } // that one was only a late callback: the next made up for it
    else if (owed <= 0.05) slow = false;
  }
  // on a phone that falls short all the time the leak would hide a few, and there the clock is plain enough
  const byTime = Math.max(0, Math.round(due) - n), missed = byTime > n * 0.03 || Math.abs(byTime - at.length) > n * LEAK + 1 ? byTime : at.length;
  return { missed, pct: n ? +((100 * missed) / (n + missed)).toFixed(2) : 0, atS: at.map((a) => a.s), at: at.map((a) => a.i), fromCode: at.filter((a) => a.code).length };
}

/** The moments in one line, at most 80 of them; several at once are counted: '3.2 14.5x4'. */
export function moments(atS: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < atS.length && out.length < 80;) { let j = i; while (atS[j] === atS[i]) j++; out.push(j - i > 1 ? `${atS[i]}x${j - i}` : `${atS[i]}`); i = j; }
  return out.join(' ');
}

/** A run in one sentence. aim: the rate the game was after; best: what this phone's screen can do when it isn't saving power. */
export function verdict(r: { avgFps: number; aimFps: number; frames: number; missedFrames: number; missedPct: number; maxMs: number }, saving = false): string {
  const aim = Math.round(r.aimFps), of = `${r.missedFrames} of ${r.frames + r.missedFrames} frames never came`;
  const say = r.missedPct < 0.35 && r.maxMs < 100 ? `Held a steady ${aim} from start to finish.`
    : r.missedPct < 0.35 ? `A steady ${aim}, but for a hitch of ${Math.round(r.maxMs)} ms.`
    : r.missedPct < 5 ? `Close to ${aim}, not a steady ${aim}: ${of}.`
    : `Well under ${aim}: ${of}.`;
  return saving ? `${say} Your phone was saving power, so its screen ran slower than it can.` : say;
}
