import { describe, expect, it } from 'vitest';
import { PlayLog } from '../../src/game/playLog';

const T = 1000 / 60;

describe('leaving the game in the middle of the record of play', () => {
  it('is said, and the moments around it are not counted as lost frames', () => {
    // his match of 30 Dec: 49 and 60 ms frames on the way out, 60 and more on the way back
    const p = new PlayLog(), f = (ms: number, age = 8) => p.frame(ms, T, 2, 0, 1, 1, age, 0, 0, 0, 1);
    for (let i = 0; i < 1000; i++) f(T);
    f(49); f(60); p.away(20_000); p.back(30_465); f(T, 10_465); f(60); f(45); for (let i = 0; i < 57; i++) f(T);
    for (let i = 0; i < 1000; i++) f(T);
    const s = p.summary() as any;
    expect(s.missedFrames).toBe(0); expect(s.leftTheGame).toBe('16.2s for 10s'); expect(s.gyro.stopped).toBe('');
    expect(s.frames).toBe(1000 + 2 - 30 + 1000);
    for (let i = 0; i < 4000; i++) f(T);
    expect((p.summary() as any).frames).toBe(3600); expect((p.summary() as any).leftTheGame).toBeUndefined();
  });
});
