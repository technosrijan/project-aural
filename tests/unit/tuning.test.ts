import { describe, expect, it } from 'vitest';
import { defaultTuning, forSaving, mergeKnown, sameForAll } from '../../src/config/tuning';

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
  it('guns and movement come from the game, whatever a phone or a save says; only the view\'s climb is the player\'s', () => {
    const t = defaultTuning(), came = defaultTuning();
    const old = { rev: 8, weapons: { rifle: { rpm: 1200, damage: 150 }, saber: { mag: 60 }, viewKick: 0.4 }, movement: { runSpeed: 9, gravity: 5 }, fire: { sprintToFireMs: 0, leftDrag: true }, look: { sensitivity: 33 } };
    sameForAll(old); mergeKnown(t, old);
    expect({ ...t.weapons, viewKick: 1 }).toEqual(came.weapons); expect(t.movement).toEqual(came.movement); expect(t.fire.sprintToFireMs).toBe(came.fire.sprintToFireMs);
    expect([t.weapons.viewKick, t.fire.leftDrag, t.look.sensitivity]).toEqual([0.4, true, 33]);
    for (const odd of [null, 3, {}, { weapons: 'x', fire: null }]) expect(() => sameForAll(odd)).not.toThrow();
  });
  it('saves none of their numbers, and all of the player\'s own', () => {
    const t = defaultTuning(); t.look.sensitivity = 33; t.weapons.viewKick = 0.5; t.fire.aims = 'both';
    const kept = JSON.parse(JSON.stringify(forSaving(t)));
    expect(kept.weapons).toEqual({ viewKick: 0.5 }); expect(kept.movement).toBeUndefined(); expect(kept.fire.sprintToFireMs).toBeUndefined();
    const back = defaultTuning(); mergeKnown(back, kept); expect(back).toEqual(t);
  });
});
