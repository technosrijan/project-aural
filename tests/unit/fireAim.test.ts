import { describe, expect, it } from 'vitest';
import { FireAim, RAISE_MS, SETTLE_MS, type AimKind, type GunNow } from '../../src/input/fireAim';
import { SCOPE_SETTLE_TICKS } from '../../src/sim/weapons';

const F = 1000 / 60;
/** a hand on such a button: frames at 60 a second, and what the trigger and the sights did in each */
function hand(kind: AimKind) {
  const a = new FireAim(), p = { down: false, pressed: false, lifted: false }, g: GunNow = { gun: 0, kind, able: true, empty: false };
  let now = 1000, aimOn = false;
  const look = () => { now += F; const fire = a.step(now, p, g, aimOn); p.pressed = p.lifted = false; return fire; };
  return {
    a, g, press: () => { p.down = p.pressed = true; }, lift: () => { p.down = false; p.lifted = true; }, aim: (on: boolean) => { aimOn = on; },
    /** ms of frames; how many had the trigger pulled, and when the first one came */
    run: (ms: number) => { const t0 = now; let pulls = 0, first = -1; while (now - t0 < ms - 1) if (look()) { pulls++; if (first < 0) first = now - t0; } return { pulls, first, up: a.on }; },
  };
}

describe('a fire button that aims', () => {
  it('brings the sights up, fires once they are there, and lets them down the moment you let go', () => {
    const h = hand('aim');
    h.press();
    expect(h.run(F)).toEqual({ pulls: 0, first: -1, up: true });
    const r = h.run(400);
    expect(r.first).toBeGreaterThanOrEqual(RAISE_MS - F - 1);
    expect(r.first).toBeLessThan(RAISE_MS + 2 * F);
    expect(r.pulls).toBeGreaterThan(10);
    h.lift();
    expect(h.run(F)).toMatchObject({ pulls: 0, up: false });
  });
  it('a quick tap still gives its one shot, aimed, and the sights go with it', () => {
    for (const held of [0, 2 * F, 5 * F]) {
      const h = hand('aim');
      h.press(); if (held) expect(h.run(held)).toMatchObject({ pulls: 0, up: true });
      h.lift();
      expect(h.run(F)).toMatchObject({ pulls: 1, up: true });
      expect(h.run(F)).toMatchObject({ pulls: 0, up: false });
    }
  });
  it('a shot the gun is not ready for yet goes off aimed, and only that keeps the sights up', () => {
    const h = hand('aim');
    h.press(); h.run(F); h.lift(); h.run(F);
    h.g.due = true;
    expect(h.run(6 * F)).toMatchObject({ pulls: 0, up: true });
    h.g.due = false;
    expect(h.run(F)).toMatchObject({ pulls: 0, up: false });
  });
  it('pressed again while the sights are still going down, it waits only for the way back up', () => {
    const h = hand('aim');
    h.press(); h.run(400); h.lift(); h.run(3 * F);
    h.press();
    const r = h.run(300);
    expect(r.first).toBeLessThan(RAISE_MS - 2 * F);
    h.lift(); h.run(400); h.press();
    expect(h.run(300).first).toBeGreaterThanOrEqual(RAISE_MS - F - 1);
  });
  it('leaves the aim button\'s own aim alone, and fires at once with it', () => {
    const h = hand('aim');
    h.aim(true); h.press();
    expect(h.run(F).pulls).toBe(1);
  });
  it('a shotgun, or a smoke in hand, fires straight away without aiming', () => {
    const h = hand('hip');
    h.press();
    expect(h.run(F)).toMatchObject({ pulls: 1, up: false });
    h.g.kind = 'aim'; // the smoke has gone and the gun is back in the same press
    expect(h.run(200).up).toBe(false);
  });
  it('a sniper scopes in while held and fires when let go, once', () => {
    const h = hand('scope');
    h.press();
    expect(h.run(900)).toMatchObject({ pulls: 0, up: true });
    h.lift();
    expect(h.run(F)).toMatchObject({ pulls: 1, up: true });
    h.g.able = false; // working the bolt
    expect(h.run(600)).toMatchObject({ pulls: 0, up: false });
    h.press();
    expect(h.run(100)).toMatchObject({ pulls: 0, up: false });
    h.g.able = true; // the bolt is home and the finger is still there: back on the scope
    expect(h.run(100)).toMatchObject({ pulls: 0, up: true });
  });
  it('a sniper tapped quickly scopes in by itself and shoots once the scope has settled, once', () => {
    expect(SETTLE_MS).toBeGreaterThanOrEqual(SCOPE_SETTLE_TICKS * F - 1);
    for (const held of [0, F, 4 * F, 8 * F]) {
      const h = hand('scope');
      h.press(); if (held) expect(h.run(held)).toMatchObject({ pulls: 0, up: true });
      h.lift();
      const r = h.run(300);
      expect(r.pulls).toBe(1);
      expect(held + r.first).toBeGreaterThanOrEqual(SCOPE_SETTLE_TICKS * F - 1);
      expect(held + r.first).toBeLessThan(SETTLE_MS + 3 * F);
      h.a.drop(); // (what the shot itself does)
      expect(h.run(600)).toMatchObject({ pulls: 0, up: false });
    }
  });
  it('a tapped shot still on its way can be called off too', () => {
    for (const off of [(h: ReturnType<typeof hand>) => { expect(h.a.cancel()).toBe(true); }, (h: ReturnType<typeof hand>) => { h.g.able = false; },
      (h: ReturnType<typeof hand>) => { h.g.gun = 3; h.g.kind = 'aim'; }, (h: ReturnType<typeof hand>) => { h.g.kind = 'hip'; }, (h: ReturnType<typeof hand>) => { h.a.reset(); }]) {
      const h = hand('scope');
      h.press(); h.run(3 * F); h.lift(); expect(h.run(2 * F)).toMatchObject({ pulls: 0, up: true });
      off(h);
      expect(h.run(600)).toMatchObject({ pulls: 0, up: false });
      h.g.able = true; h.g.gun = 0; h.g.kind = 'scope';
      expect(h.run(600)).toMatchObject({ pulls: 0, up: false });
      h.press(); h.run(300); h.lift(); expect(h.run(F).pulls).toBe(1); // and the next one is as ever
    }
  });
  it('a sniper\'s shot can be called off: the aim button, a reload, a swap, or the system taking the finger', () => {
    for (const off of [(h: ReturnType<typeof hand>) => { expect(h.a.cancel()).toBe(true); }, (h: ReturnType<typeof hand>) => { h.g.able = false; },
      (h: ReturnType<typeof hand>) => { h.g.gun = 3; h.g.kind = 'aim'; }, (h: ReturnType<typeof hand>) => { h.a.lost(); }]) {
      const h = hand('scope');
      h.press(); h.run(300); off(h);
      expect(h.run(300).pulls).toBe(0);
      h.lift();
      expect(h.run(400)).toMatchObject({ pulls: 0, up: false });
    }
  });
  it('scoped in by the aim button already, the press itself fires', () => {
    const h = hand('scope');
    h.aim(true); h.press();
    expect(h.run(F).pulls).toBe(1);
    expect(h.a.cancel()).toBe(false);
  });
  it('empty: the press goes to the gun, which reloads, and the sights are down while it does', () => {
    const h = hand('aim');
    h.press(); h.run(300);
    h.g.able = false; h.g.empty = true;
    expect(h.run(F)).toMatchObject({ pulls: 1, up: false });
    h.g.empty = false; expect(h.run(300).up).toBe(false);
    h.g.able = true;
    expect(h.run(F)).toMatchObject({ pulls: 1, up: true });
    const s = hand('scope');
    s.g.able = false; s.g.empty = true; s.press();
    expect(s.run(F)).toMatchObject({ pulls: 1, up: false });
  });
});
