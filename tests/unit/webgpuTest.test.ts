import { describe, expect, it } from 'vitest';
import { buildScene, frameAt, MOST, mul, rounds } from '../../src/webgpuTest/scene';
import { judge, judgeDelay, type Lost, type Pace } from '../../src/webgpuTest/verdict';

const lost = (gl4: number, gl0: number, gpu4: number, gpu4Stored: number, gpu0: number): Lost => ({ gl4, gl0, gpu4, gpu4Stored, gpu0 });

describe('the WebGPU test', () => {
  it('calls it worth planning only when the frames really come back, in both scenes', () => {
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 90, 280, 60))).toMatchObject({ answer: 'worth it' });
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 90, 280, 60)).why).toContain('Storing the samples loses');
    expect(judge(lost(80, 10, 30, 60, 10), lost(300, 60, 90, 280, 60)).answer).toBe('drop it');
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 200, 280, 60)).answer).toBe('drop it');
  });
  it('does not credit throwing the samples away for one hitch in one round (his iPhone, 30 Dec)', () => {
    const v = judge(lost(95.7, 38.8, 0, 12, 0), lost(519.5, 101.6, 0, 0, 0));
    expect(v.answer).toBe('worth it'); expect(v.why).toContain('about as well with the samples stored');
  });
  it('believes even turns only when the pictures are done on time too', () => {
    const p = (turnsLost: number, picturesLost: number, age: number, ageP95: number): Pace => ({ turnsLost, picturesLost, age, ageP95 });
    expect(judgeDelay(p(90, 90, 15, 19), p(0, 5, 14, 17), p(5, 5, 31, 34)).answer).toBe('real');
    expect(judgeDelay(p(90, 90, 15, 19), p(0, 5, 14, 17), p(5, 5, 31, 34)).cheap).toContain('16 ms more delay');
    expect(judgeDelay(p(90, 90, 15, 19), p(0, 80, 14, 17), p(80, 80, 31, 34)).answer).toBe('not real');
    expect(judgeDelay(p(90, 90, 15, 19), p(0, 0, 28, 33), p(80, 80, 31, 34)).answer).toBe('not real');
    expect(judgeDelay(p(10, 10, 15, 19), p(0, 0, 14, 17), p(5, 5, 31, 34)).answer).toBe('no answer');
  });
  it('gives no answer when WebGL did not lose what the game loses, or not because of its samples', () => {
    expect(judge(lost(20, 2, 0, 5, 0), lost(90, 5, 5, 60, 5)).answer).toBe('no answer');
    expect(judge(lost(500, 10, 5, 60, 5), lost(900, 250, 5, 280, 60)).answer).toBe('no answer');
    expect(judge(lost(80, 70, 5, 60, 5), lost(300, 250, 5, 280, 60)).answer).toBe('no answer');
  });
  it('adds as many rounds of sums as it is asked for, and they never run away', () => {
    const run = (load: number, v: number) => { let n = 0; for (const l of rounds('L').split('\n')) if (new Function('L', `return ${l.match(/if \((.+?)\) \{/)![1]}`)(load)) for (let k = l.split('3.9').length - 1; k > 0; k--) { v = v * (1 - v) * 3.9; n++; expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); } return n; };
    expect([0, 8, 40, 48, 56, 200, 240, 280, MOST].map((l) => run(l, 0.31))).toEqual([0, 8, 40, 48, 56, 200, 240, 280, MOST]);
    run(MOST, 0.05); run(MOST, 0.95);
  });
  it('draws a scene as heavy as the game, and the same view whichever way depth runs', () => {
    const s = buildScene();
    expect(s.triangles).toBeGreaterThan(200_000); expect(s.triangles).toBeLessThan(350_000);
    expect(s.parts.reduce((n, p) => n + p.count, 0)).toBe(s.indices.length);
    const a = frameAt(3, 100, s.movers, false), b = frameAt(3, 100, s.movers, true);
    expect(a.places).toHaveLength(s.movers);
    for (const i of [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15]) expect(b.view[i]).toBeCloseTo(a.view[i], 5);
    // a point in front of the eye: depth 0 to 1 is half of -1 to 1, moved up
    const p = [a.eye[0] + 2, 1, a.eye[2] + 2, 1], z = (m: Float32Array) => (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / (m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]);
    expect(z(b.view)).toBeCloseTo(z(a.view) * 0.5 + 0.5, 3);
    mul(a.places[0], a.places[0]).forEach((v, i) => expect(v).toBeCloseTo(a.places[0][i], 6));
  });
});
