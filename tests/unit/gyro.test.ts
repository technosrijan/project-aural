import { describe, it, expect } from 'vitest';
import { gyroToLook } from '../../src/input/gyroMap';
import { gyroCurve } from '../../src/input/gyroCurve';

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

describe('gyro noise filter', () => {
  it('passes real turns whole, however slow, and stills a resting hand', () => {
    for (const r of [1.5, 2, 5, 60, -3]) expect(gyroCurve(r, 1.5)).toBe(r);
    expect(Math.abs(gyroCurve(0.2, 1.5))).toBeLessThan(0.03);
    expect(gyroCurve(-0.75, 1.5)).toBeLessThan(0);
    expect(gyroCurve(0.4, 0)).toBe(0.4);
  });
  it('a slow turn out and a fast turn back end where they started', () => {
    let a = 0;
    for (let i = 0; i < 200; i++) a += gyroCurve(5, 1.5) / 100;
    for (let i = 0; i < 10; i++) a += gyroCurve(-100, 1.5) / 100;
    expect(a).toBeCloseTo(0, 6);
  });
});
