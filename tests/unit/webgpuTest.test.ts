import { describe, expect, it } from 'vitest';
import { buildScene, frameAt, MOST, mul, rounds } from '../../src/webgpuTest/scene';
import { judge, type Lost } from '../../src/webgpuTest/verdict';

const lost = (gl4: number, gl0: number, gpu4: number, gpu4Stored: number, gpu0: number): Lost => ({ gl4, gl0, gpu4, gpu4Stored, gpu0 });

describe('the WebGPU test', () => {
  it('calls it worth planning only when the frames really come back, in both scenes', () => {
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 90, 280, 60))).toMatchObject({ answer: 'worth it' });
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 90, 280, 60)).why).toContain('on the chip is what helps');
    expect(judge(lost(80, 10, 30, 60, 10), lost(300, 60, 90, 280, 60)).answer).toBe('drop it');
    expect(judge(lost(80, 10, 12, 60, 10), lost(300, 60, 200, 280, 60)).answer).toBe('drop it');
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
