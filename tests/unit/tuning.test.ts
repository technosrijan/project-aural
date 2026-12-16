import { describe, expect, it } from 'vitest';
import { defaultTuning, mergeKnown } from '../../src/config/tuning';

describe('tuning JSON', () => {
  it('round-trips through JSON', () => {
    const a = defaultTuning();
    a.look.sensitivity = 33; a.gyro.mode = 'ads'; a.hud.fire.x = 0.5;
    const b = defaultTuning();
    mergeKnown(b, JSON.parse(JSON.stringify(a)));
    expect(b).toEqual(a);
  });
  it('ignores unknown keys and wrong types', () => {
    const t = defaultTuning();
    mergeKnown(t, { look: { sensitivity: 'fast', bogus: 1 }, nope: {}, hud: { fire: { size: 2 }, ghost: { x: 1 } } });
    expect(t.look.sensitivity).toBe(defaultTuning().look.sensitivity);
    expect((t.look as any).bogus).toBeUndefined();
    expect(t.hud.fire.size).toBe(2);
    expect((t.hud as any).ghost).toBeUndefined();
  });
});
