import { describe, it, expect } from 'vitest';
import { GyroResampler } from '../../src/input/gyroResample';
import { Pacer } from '../../src/game/pacer';

/** The game locked to a lower frame rate: turning the phone must still turn the view exactly as far, and evenly, and the 60 ticks a second must all be played. */
describe('locked to a lower frame rate', () => {
  for (const [refresh, every] of [[120, 2], [120, 3], [120, 4], [60, 2], [90, 2]] as const) {
    const fps = Math.round(refresh / every), iv = (1000 / refresh) * every;
    it(`${fps} a second on a ${refresh} Hz screen: a steady turn stays steady, and nothing of it is lost`, () => {
      const g = new GyroResampler(), out = { yaw: 0, pitch: 0 }, steps: number[] = [];
      let sensor = 0, turned = 0;
      const rate = 90; // degrees a second
      for (let f = 1; f <= fps * 10; f++) {
        const now = f * iv;
        // samples 60 times a second, each a few ms late by a varying amount, as they arrive on a phone
        while (sensor + 3 + (Math.round(sensor * 7) % 5) <= now) { g.push(sensor, rate, 0); sensor += 1000 / 60; }
        g.take(now, out); turned += out.yaw;
        if (f > fps) steps.push(out.yaw);
      }
      expect(Math.abs(turned - rate * 10)).toBeLessThan(rate * 0.03);
      const even = rate * iv / 1000;
      expect(Math.max(...steps.map((s) => Math.abs(s - even)))).toBeLessThan(even * 0.12);
    });
    it(`${fps} a second on a ${refresh} Hz screen: 60 ticks are played a second, never more than it takes in one frame`, () => {
      const p = new Pacer(); let acc = 0, ticks = 0, most = 0;
      for (let f = 0; f < fps * 60; f++) {
        acc += p.step(iv + (f % 7 === 0 ? 1.5 : f % 7 === 1 ? -1.5 : 0), iv, true, acc);
        let n = 0; while (acc >= 1000 / 60 - 1e-6) { acc -= 1000 / 60; n++; }
        ticks += n; most = Math.max(most, n);
      }
      expect(Math.abs(ticks - 3600)).toBeLessThanOrEqual(12);
      expect(most).toBeLessThanOrEqual(Math.ceil(iv / (1000 / 60)) + 1);
    });
  }
});
