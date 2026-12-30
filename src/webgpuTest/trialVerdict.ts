/** What the Hanabi trial's figures mean, set before any phone ran it. */
export interface Trial {
  /** frames lost a minute in each round; the two sides' rounds stand next to each other */
  gl: number[]; gpu: number[];
  /** the page's own work for one picture, the middle one (ms) */
  glCode: number; gpuCode: number;
  /** from a turn to draw until the chip is done with it, 95 of 100 within (ms) */
  glDone: number; gpuDone: number;
  /** the same, the middle one */
  glMid: number; gpuMid: number;
  /** the two sides drew the same picture */
  same: boolean;
}
export const TRIAL_RULE = [
  'WebGPU wins if in a typical round it loses at most a quarter of the frames WebGL loses, loses fewer in 3 of every 4 rounds where the two differ, loses at most half as many in all, takes no more than 1.5 ms more of the phone’s own time, and brings its pictures no more than 4 ms later (8 for the slowest).',
  'Anything less: we drop it, and High stays as it is.',
  'No answer: WebGL loses fewer than 25 frames a minute in a typical round. The game lost about 45.',
];
export const middle = (a: number[]): number => { const s = [...a].sort((x, y) => x - y), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2; };
const total = (a: number[]) => a.reduce((x, y) => x + y, 0);

export function judgeTrial(t: Trial): { answer: 'WebGPU wins' | 'drop it' | 'no answer'; why: string } {
  const gl = middle(t.gl), gpu = middle(t.gpu), r = Math.round, better = t.gl.filter((x, i) => t.gpu[i] < x).length, worse = t.gl.filter((x, i) => t.gpu[i] > x).length;
  if (gl > 600) return { answer: 'no answer', why: 'The screen ran at half speed. Turn off Low Power Mode and run it again.' };
  if (gl < 25) return { answer: 'no answer', why: `WebGL lost only ${r(gl)} frames a minute in a typical round this time, too few to compare.` };
  if (!t.same) return { answer: 'no answer', why: 'The two sides didn’t draw the same picture, so their figures can’t be compared yet.' };
  const say = `In a typical round WebGPU lost ${r(gpu)} frames a minute and WebGL ${r(gl)}, and WebGPU lost fewer in ${better} of ${t.gl.length} rounds and more in ${worse}.`, no: string[] = [];
  if (gpu > gl / 4) no.push('That isn’t few enough.');
  if (better < 3 * worse) no.push('It has to be better in 3 of every 4 rounds where the two differ.');
  if (total(t.gpu) > total(t.gl) / 2) no.push('Over all rounds together it lost more than half of what WebGL lost.');
  if (t.gpuCode - t.glCode > 1.5) no.push(`It took ${(t.gpuCode - t.glCode).toFixed(1)} ms more of the phone’s own time for each picture.`);
  if (t.gpuMid - t.glMid > 4) no.push(`Its pictures came ${r(t.gpuMid - t.glMid)} ms later.`); else if (t.gpuDone - t.glDone > 8) no.push(`Its slowest pictures came ${r(t.gpuDone - t.glDone)} ms later.`);
  return no.length ? { answer: 'drop it', why: `${say} ${no.join(' ')}` } : { answer: 'WebGPU wins', why: say };
}
