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
  return { answer: 'worth it', why: `${say} ${game.gpu4Stored > game.gpu4 * 2 + 5 ? 'Storing the samples loses frames again, so throwing them away on the chip is what helps.' : 'It did as well with the samples stored, so something else in WebGPU is what helps.'}` };
}
