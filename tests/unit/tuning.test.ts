import { describe, expect, it } from 'vitest';
import { carryAmmo, carryFire, defaultTuning, forSaving, mergeKnown } from '../../src/config/tuning';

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
  it('a phone with settings from before 29 Dec gets the new magazines, and keeps one set by hand', () => {
    const old = { rev: 6, weapons: { rifle: { mag: 25, reserve: 75, damage: 44 }, saber: { mag: 40, reserve: 75 }, warden: { mag: 6, reserve: 24 } } };
    const t = defaultTuning(), came = defaultTuning().weapons as any, w = t.weapons as any;
    carryAmmo(old); mergeKnown(t, old);
    expect([w.rifle.mag, w.rifle.reserve]).toEqual([came.rifle.mag, came.rifle.reserve]);
    expect(w.rifle.damage).toBe(44);
    expect(w.saber.mag).toBe(40);
    expect(w.warden.mag).toBe(came.warden.mag);
    // from this version on, every number saved is meant
    const now = { rev: 7, weapons: { rifle: { mag: 25 } } };
    carryAmmo(now); mergeKnown(t, now);
    expect(w.rifle.mag).toBe(25);
  });
  it('snipers scope in from the fire button as the game comes, on phones with older settings too, and the other guns keep what was picked', () => {
    const load = (fire: any) => { const t = defaultTuning(), o = { rev: 8, fire }; carryFire(o); mergeKnown(t, o); return [t.fire.aims, t.fire.scopes]; };
    expect(load(undefined)).toEqual(['off', 'both']);
    expect(load({ dragMult: 1, aims: 'off' })).toEqual(['off', 'both']);
    expect(load({ aims: 'both' })).toEqual(['both', 'both']);
    // picked for every gun, snipers too: that button stays the one
    expect(load({ aims: 'right' })).toEqual(['right', 'right']);
    expect(load({ aims: 'left' })).toEqual(['left', 'left']);
    // once both are saved, each is its own
    expect(load({ aims: 'right', scopes: 'off' })).toEqual(['right', 'off']);
    expect(load({ aims: 'off', scopes: 'left' })).toEqual(['off', 'left']);
  });
  it('saves of the guns and of movement only what was changed, so new numbers reach everyone who left them alone', () => {
    const t = defaultTuning(); t.weapons.rifle.damage = 44; t.movement.runSpeed = 5; t.look.sensitivity = 33;
    const kept = JSON.parse(JSON.stringify(forSaving(t)));
    expect(kept.weapons).toEqual({ rifle: { damage: 44 } }); expect(kept.movement).toEqual({ runSpeed: 5 });
    const back = defaultTuning(); mergeKnown(back, kept); expect(back).toEqual(t);
  });
});
