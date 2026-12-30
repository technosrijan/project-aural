import { describe, expect, it } from 'vitest';
import { judgeTrial, middle } from '../../src/webgpuTest/trialVerdict';

describe('the Hanabi trial’s rule', () => {
  const t = (gl: number[], gpu: number[], more = {}) => judgeTrial({ gl, gpu, glCode: 2, gpuCode: 2.5, glDone: 17, gpuDone: 18, glMid: 15, gpuMid: 16, same: true, ...more });
  const GL = [0, 60, 50, 40, 280, 45, 50, 40];
  it('one bad round decides nothing', () => {
    expect(middle([3, 1, 2])).toBe(2); expect(middle([4, 1, 2, 3])).toBe(2.5);
    expect(t(GL, [0, 0, 0, 10, 0, 0, 20, 0]).answer).toBe('WebGPU wins'); expect(t(GL, [0, 0, 0, 0, 0, 0, 0, 200]).answer).toBe('WebGPU wins');
    expect(t([0, 0, 0, 0, 280, 0, 10, 0], [0, 0, 0, 0, 0, 0, 0, 0]).answer).toBe('no answer');
  });
  it('fewer isn’t enough: a quarter, most rounds, and no price elsewhere', () => {
    expect(t(GL, GL.map((x) => x / 2)).answer).toBe('drop it'); expect(t(GL, [0, 0, 0, 0, 0, 0, 0, 0], { gpuCode: 4 }).answer).toBe('drop it');
    expect(t(GL, [0, 0, 0, 0, 0, 0, 0, 0], { gpuDone: 33 }).answer).toBe('drop it'); expect(t(GL, [0, 0, 0, 0, 0, 0, 0, 0], { gpuMid: 20 }).answer).toBe('drop it');
    // rounds in which neither lost any count for nobody
    expect(t([49, 49, 0, 99, 0, 0, 246, 99], [0, 49, 0, 0, 0, 0, 0, 0]).answer).toBe('WebGPU wins'); expect(t(GL, [0, 0, 0, 0, 0, 0, 0, 0], { same: false }).answer).toBe('no answer'); expect(t([50, 50, 50, 50, 50, 50, 50, 50], [0, 0, 0, 0, 0, 60, 60, 60]).answer).toBe('drop it');
    expect(t(GL.map(() => 1700), GL).why).toContain('Low Power Mode');
  });
});
