import { describe, it, expect } from 'vitest';
import { gyroToLook } from '../../src/input/gyroMap';

const o = { yaw: 0, pitch: 0 };
describe('gyro axes', () => {
  it('landscape top-left: spin about the short edge turns, tilt about the long edge pitches', () => {
    gyroToLook(90, 30, 0, o); expect(o.yaw).toBe(30); expect(o.pitch).toBe(-0);
    gyroToLook(90, 0, -20, o); expect(o.pitch).toBe(20); expect(o.yaw).toBe(0);
  });
  it('landscape top-right flips both', () => {
    gyroToLook(270, 30, -20, o); expect(o.yaw).toBe(-30); expect(o.pitch).toBe(-20);
  });
  it('twisting the phone (gamma) is never used', () => {
    // gamma is not even an input; yaw/pitch depend only on alpha and beta
    gyroToLook(90, 0, 0, o); expect(o.yaw).toBe(0); expect(o.pitch).toBe(-0);
  });
});
