/** What was going on in a frame, a bit each: which of it brings lost frames along is worked out from a minute of them. */
export const DOING = ['finger down', 'two or more fingers', 'finger landed or lifted', 'finger turning the view', 'gyro turning fast', 'you firing', 'any shot heard', 'hit or kill', 'three or more agents in view', 'aiming', 'reloading', 'moving', 'smoke out'] as const;

/** a lost refresh builds up over a few frames, so what went on in these last ones counts for it */
const BACK = 8;

/**
 * lost: frame numbers at which a whole frame had been lost; doing: what went on in each frame. For each thing: lost
 * frames per 1000 while it went on (or had just), and per 1000 otherwise, with how many frames it was going on for.
 * Things that hardly happened, or hardly ever stopped, say nothing and are left out.
 */
export function lossByDoing(lost: number[], doing: ArrayLike<number>): Record<string, string> {
  const n = doing.length, near = new Uint32Array(n), out: Record<string, string> = {};
  for (let i = 0; i < n; i++) for (let k = Math.max(0, i - BACK + 1); k <= i; k++) near[i] |= doing[k];
  DOING.forEach((name, b) => {
    let on = 0, hit = 0;
    for (let i = 0; i < n; i++) if ((near[i] >> b) & 1) on++;
    for (const i of lost) if ((near[Math.min(n - 1, i)] >> b) & 1) hit++;
    if (on < 120 || n - on < 120) return;
    out[name] = `${((1000 * hit) / on).toFixed(0)} with, ${((1000 * (lost.length - hit)) / (n - on)).toFixed(0)} without (${on} frames)`;
  });
  return out;
}

/** The average over the frames just before a loss against all others: what grows first? */
export function beforeLoss(lost: number[], v: ArrayLike<number>): [number, number] | null {
  const n = v.length, near = new Uint8Array(n), a: number[] = [], b: number[] = [];
  for (const i of lost) for (let k = Math.max(0, i - BACK); k < i && k < n; k++) near[k] = 1;
  for (let i = 0; i < n; i++) if (v[i] >= 0) (near[i] ? a : b).push(v[i]);
  const mean = (x: number[]) => +(x.reduce((s, y) => s + y, 0) / x.length).toFixed(1);
  return a.length > 5 && b.length > 5 ? [mean(a), mean(b)] : null;
}
