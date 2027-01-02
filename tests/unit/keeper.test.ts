import { describe, expect, it } from 'vitest';
import { Keeper } from '../../src/audio/keeper';

/** a phone's sound: what it lets the game do, and a clock that runs with it */
function phone() {
  const p = {
    t: 1000, line: { state: 'running', currentTime: 0 } as { state: string; currentTime: number } | null, hidden: false, refuses: false, needsTouch: false, standsStill: false, asks: 0, built: 0,
    /** seconds go by, looked at once a second */
    run(s: number) { for (let i = 0; i < s; i++) { p.t += 1000; if (p.line?.state === 'running' && !p.standsStill) p.line.currentTime += 1; k.check(false); } },
    touch() { p.t += 50; if (p.line?.state === 'running' && !p.standsStill) p.line.currentTime += 0.05; k.check(true); },
  };
  const k = new Keeper(() => p.t, () => p.line, () => p.hidden,
    (touch) => { p.asks++; if (!p.refuses && (touch || !p.needsTouch) && p.line && p.line.state !== 'closed') p.line.state = 'running'; },
    () => { p.built++; p.line = { state: p.refuses ? 'suspended' : 'running', currentTime: 0 }; p.standsStill = false; }, () => {});
  return { p, k };
}

describe('the sound is kept on', () => {
  it('asks for nothing while it runs', () => { const { p } = phone(); p.run(60); p.touch(); expect([p.asks, p.built]).toEqual([0, 0]); });
  it('a call that is over: back within seconds, without a touch', () => {
    const { p, k } = phone(); p.run(5); p.line!.state = 'interrupted'; p.refuses = true; p.run(20);
    expect(k.on).toBe(false); expect(p.asks).toBeLessThan(8); // (not every second: another app may be playing)
    p.refuses = false; p.run(10); expect(p.line!.state).toBe('running'); expect(k.on).toBe(true); expect(k.lines().join()).toMatch(/off: interrupted.*back after/);
  });
  it('a page that opened without a touch: on at the first touch', () => {
    const { p, k } = phone(); p.line!.state = 'suspended'; p.needsTouch = true; p.run(30); expect(k.on).toBe(false);
    p.touch(); expect(p.line!.state).toBe('running'); expect(p.built).toBe(0);
  });
  it('a tap counts even right after it asked on its own', () => {
    const { p } = phone(); p.line!.state = 'suspended'; p.needsTouch = true; p.run(1); expect(p.asks).toBe(1);
    p.touch(); expect(p.line!.state).toBe('running');
  });
  it('sounds of a silent minute aren’t saved up, however much is tapped', () => {
    const { p, k } = phone(); p.line!.state = 'suspended'; p.refuses = true; p.touch(); expect(k.on).toBe(true); // (just asked: it may be about to start)
    p.run(2); for (let i = 0; i < 20; i++) { p.touch(); expect(k.on).toBe(false); }
  });
  it('asking doesn’t help: a touch gets a new output, and not one at every touch', () => {
    const { p } = phone(); p.line!.state = 'suspended'; p.refuses = true;
    for (let i = 0; i < 60; i++) { p.run(1); p.touch(); } expect(p.built).toBeGreaterThan(1); expect(p.built).toBeLessThan(7);
    p.refuses = false; p.run(12); p.touch(); expect(p.line!.state).toBe('running');
  });
  it('closed, or running with a clock that stands still: a new output at the next touch, none without one', () => {
    for (const how of ['closed', 'still']) {
      const { p, k } = phone(); p.run(3); if (how === 'closed') p.line!.state = 'closed'; else p.standsStill = true;
      p.run(6); expect(k.on).toBe(false); expect(p.built).toBe(0);
      p.touch(); expect(p.built).toBe(1); p.run(3); expect(k.on).toBe(true); p.touch(); expect(p.built).toBe(1);
    }
  });
  it('a phone whose clock never moves isn’t given new outputs over and over', () => {
    const { p } = phone(); p.standsStill = true; const t = p; for (let i = 0; i < 120; i++) { t.run(1); t.touch(); t.standsStill = true; } expect(p.built).toBeLessThan(8);
  });
  it('asks for nothing while the app is put away, and at once when it is back', () => {
    const { p, k } = phone(); p.run(3); p.hidden = true; p.line!.state = 'interrupted'; p.run(100); k.check(true); expect(p.asks).toBe(0);
    p.hidden = false; k.fresh(); expect(p.asks).toBe(1); expect(p.line!.state).toBe('running');
  });
});
