/** The ways of drawing the scene, and the rule, set before any phone ran it, that says what the figures mean. */
export type WayId = 'gl4' | 'gl0' | 'gpu4' | 'gpu4Stored' | 'gpu0';
export const WAYS: { id: WayId; what: string }[] = [
  { id: 'gl4', what: 'WebGL, four samples (the game today)' },
  { id: 'gl0', what: 'WebGL, no anti-aliasing' },
  { id: 'gpu4', what: 'WebGPU, four samples, thrown away on the chip' },
  { id: 'gpu4Stored', what: 'WebGPU, four samples, stored in memory' },
  { id: 'gpu0', what: 'WebGPU, no anti-aliasing' },
];
/** frames lost a minute by every way, in the scene as heavy as the game and in the heavier one */
export type Lost = Record<WayId, number>;

export const RULE = [
  'Worth planning a rewrite: WebGPU with four samples loses at most a quarter of the frames that WebGL with four samples loses, and at most half of them in the heavier scene.',
  'Anything less: we drop it.',
  'No answer: WebGL with four samples loses fewer than 40 frames a minute here or more than 200 (your game lost 64 to 91), or turning its samples off doesn’t at least halve that.',
];

export function judge(game: Lost, heavy: Lost): { answer: 'worth it' | 'drop it' | 'no answer'; why: string } {
  if (game.gl4 < 40) return { answer: 'no answer', why: `WebGL with four samples lost only ${Math.round(game.gl4)} frames a minute, far fewer than the game does.` };
  if (game.gl4 > 200) return { answer: 'no answer', why: `WebGL with four samples lost ${Math.round(game.gl4)} frames a minute, far more than the game does.` };
  if (game.gl0 > game.gl4 / 2) return { answer: 'no answer', why: 'WebGL lost about as many frames without its samples, so they were not what cost them this time.' };
  const say = `WebGPU with four samples lost ${Math.round(game.gpu4)} frames a minute where WebGL lost ${Math.round(game.gl4)}, and ${Math.round(heavy.gpu4)} against ${Math.round(heavy.gl4)} in the heavier scene.`;
  if (game.gpu4 > game.gl4 / 4 || heavy.gpu4 > heavy.gl4 / 2) return { answer: 'drop it', why: say };
  return { answer: 'worth it', why: `${say} ${game.gpu4Stored > game.gpu4 * 2 + 5 && heavy.gpu4Stored > heavy.gpu4 * 2 + 5 ? 'Storing the samples loses frames again in both, so throwing them away on the chip is what helps.' : 'It did about as well with the samples stored, so it is the whole of WebGPU that helps, not throwing the samples away.'}` };
}

/**
 * The check for delay. A page only sees its own turns to draw. Safari holds WebGL's next turn back until the chip has
 * finished the last picture, and WebGPU's not, so WebGPU could keep every turn and still bring its pictures late.
 */
export interface Pace {
  /** turns to draw that never came, and refreshes for which the chip finished no new picture, a minute */
  turnsLost: number; picturesLost: number;
  /** from the moment the view was read to its picture finished on the chip (ms): the middle one, and 95 of 100 within */
  age: number; ageP95: number;
}
export const DELAY_RULE = [
  'WebGPU’s win is real: the chip finishes its pictures on time as well, missing at most half as many refreshes as WebGL, and no more than 4 ms later after your finger than WebGL.',
  'Anything else: the lost frames only moved to where a page can’t see them, or became delay, and we drop it.',
  'And your eyes have the last word.',
];
export function judgeDelay(gl4: Pace, gpu4: Pace, early: Pace): { answer: 'real' | 'not real' | 'no answer'; why: string; cheap: string } {
  const r = Math.round, later = gpu4.ageP95 - gl4.ageP95;
  const cheap = early.picturesLost <= gl4.picturesLost / 2 && early.turnsLost <= gl4.turnsLost / 2
    ? `WebGL drawn a turn early lost ${r(early.picturesLost)} instead of ${r(gl4.picturesLost)}, for ${r(early.age - gl4.age)} ms more delay.` : `WebGL drawn a turn early didn’t help enough: ${r(early.picturesLost)} lost against ${r(gl4.picturesLost)}.`;
  if (gl4.turnsLost < 40) return { answer: 'no answer', why: `WebGL lost only ${r(gl4.turnsLost)} frames a minute this time, far fewer than the game does.`, cheap };
  const say = `The chip missed ${r(gpu4.picturesLost)} refreshes a minute with WebGPU and ${r(gl4.picturesLost)} with WebGL, and WebGPU’s pictures were done ${later > 0.5 ? `${r(later)} ms later` : later < -0.5 ? `${r(-later)} ms sooner` : 'just as soon'}.`;
  return { answer: gpu4.picturesLost <= gl4.picturesLost / 2 && later <= 4 && gpu4.age - gl4.age <= 4 ? 'real' : 'not real', why: say, cheap };
}
