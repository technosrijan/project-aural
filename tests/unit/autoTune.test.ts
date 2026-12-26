import { describe, it, expect } from 'vitest';
import { LEVELS } from '../../src/game/graphics';
import { AutoTune, dueNow, guessLevel, RefreshMeter, ratesFor, snapHz, type Saved } from '../../src/game/autoTune';
import { ResolutionController } from '../../src/render/resolution';
import { Pacer } from '../../src/game/pacer';

/**
 * A made-up phone: a screen that refreshes evenly, and a GPU that takes `cost` ms a frame and may run up to a frame
 * and a half behind before the browser holds the next callback back. The loop below is the game's own, in short.
 */
interface Phone { hz: (s: number) => number; cost: (level: number, scale: number, s: number) => number; cpu?: number; calm?: (s: number) => boolean }
function play(auto: AutoTune, p: Phone, seconds: number, matchEvery = 300) {
  const drs = new ResolutionController(), pacer = new Pacer(), meter = new RefreshMeter();
  let now = 0, beat = 0, last = 0, gpu = 0, acc = 0, probing = 0, probeOf = 0, drew = false, nextMatch = matchEvery * 1000, game = 0;
  const log: { s: number; fps: number; level: number; calm: boolean }[] = [], shown: number[] = [];
  let was = `${auto.fps}/${auto.level}`, probes = 0;
  const probe = (n: number) => { probing = n + 2; probeOf = n; meter.clear(); probes++; };
  probe(12); auto.matchStart();
  while (now < seconds * 1000) {
    const s = now / 1000, r = 1000 / p.hz(s);
    now += r;
    while (gpu > now + 1.5 * Math.max(r, 1000 / 60)) now += r; // too far behind: the callback waits
    const hz = meter.tick(now, !drew, probing > 0 ? probeOf : 24, probing > 0);
    const news = auto.beat(now - beat); beat = now;
    if (hz) probing = 0;
    if ((hz && auto.setRefresh(hz)) || news) { pacer.reset(); drs.reset(1); }
    if (probing > 0) { drew = false; if (--probing > 0) continue; auto.probeDone(); }
    if (last && !dueNow(now, last, auto.every, auto.refresh)) { drew = false; continue; }
    drew = true;
    const dt = last ? now - last : 16.67; last = now;
    const step = pacer.step(dt, auto.targetMs, true, acc); acc = (acc + step) % (1000 / 60); game += step;
    if (now > nextMatch) { nextMatch += matchEvery * 1000; auto.matchStart(); }
    const calm = p.calm ? p.calm(s) : s % 30 < 6;
    drs.update(dt, auto.targetMs, auto.graphics.minScale, true, auto.lateMs);
    const did = auto.frame(dt, p.cpu ?? 2, drs.scale, auto.graphics.minScale, calm);
    if (did) pacer.reset();
    const is = `${auto.fps}/${auto.level}`;
    if (is !== was) { was = is; log.push({ s: Math.round(s), fps: auto.fps, level: auto.level, calm }); }
    if (auto.wantProbe && !probing) probe(3);
    gpu = Math.max(gpu, now) + p.cost(auto.level, drs.scale, s);
    shown.push(dt);
  }
  return { log, shown, probes, scale: drs.scale, speed: game / now };
}
const steady = (hz: number) => () => hz;
/** how many of the last frames came when they should */
const onTime = (dts: number[], want: number, n = 2000) => { const d = dts.slice(-n); return d.filter((x) => Math.abs(x - want) < want * 0.2).length / d.length; };

describe('what a screen can show', () => {
  it('offers whole fractions of the refresh rate, down to 30', () => {
    expect(ratesFor(60)).toEqual([60, 30]);
    expect(ratesFor(120)).toEqual([120, 60, 40, 30]);
    expect(ratesFor(90)).toEqual([90, 45, 30]);
    expect(ratesFor(144)).toEqual([144, 72, 48, 36]);
    expect(ratesFor(30)).toEqual([30]);
  });
  it('takes a measured rate to the screen it must be', () => {
    expect(snapHz(59.94)).toBe(60); expect(snapHz(119.3)).toBe(120); expect(snapHz(91)).toBe(90);
  });
  it('starts slower phones lighter, and leaves an iPhone as it was', () => {
    expect(guessLevel('Apple GPU')).toBe(0); expect(guessLevel('')).toBe(0);
    expect(guessLevel('ANGLE (Qualcomm, Adreno (TM) 650, OpenGL ES 3.2)')).toBe(1);
    expect(guessLevel('Adreno (TM) 740')).toBe(0); expect(guessLevel('Mali-G57 MC2')).toBeGreaterThan(1);
  });
});

describe('a lock each phone can hold', () => {
  it('an iPhone 15 stays exactly as it was: 60, High, nothing ever changes', () => {
    const a = new AutoTune('Apple GPU'), r = play(a, { hz: steady(60), cost: (_, k) => 9 + 6 * k * k }, 1800);
    expect(r.log).toEqual([]); expect([a.fps, a.level, a.every]).toEqual([60, 0, 1]);
    expect(r.probes).toBe(1);
    expect(onTime(r.shown, 16.67)).toBe(1);
  });
  it('and a smoke filling its view for a few seconds changes nothing but the resolution', () => {
    const a = new AutoTune('Apple GPU'), r = play(a, { hz: steady(60), cost: (_, k, s) => (9 + 6 * k * k) * (s % 40 > 34 ? 1.18 : 1) }, 1200);
    expect(r.log).toEqual([]);
  });
  it('a Samsung S20 FE that needs 21 ms a frame whatever is drawn: 40, evenly, and it stays there', () => {
    // its own figures: 46 a second at 100%, 50 at 70%
    const a = new AutoTune('Adreno (TM) 650'), r = play(a, { hz: steady(120), cost: (_, k) => 17.6 + 4.1 * k * k }, 1800);
    expect(a.refresh).toBe(120); expect(a.fps).toBe(40);
    expect(onTime(r.shown, 25)).toBeGreaterThan(0.97);
    // settled inside the first minute, and the odd try at something better is taken back
    expect(r.log.filter((x) => x.s > 60).length).toBeLessThanOrEqual(8);
    expect(r.log.filter((x) => x.s > 1200).length).toBeLessThanOrEqual(2);
    expect(Math.abs(r.speed - 1)).toBeLessThan(0.006);
  });
  it('the same phone where lighter graphics are enough: 60', () => {
    const a = new AutoTune('Adreno (TM) 650'), r = play(a, { hz: steady(120), cost: (l, k) => [19, 17.5, 13, 10][l] + 3 * k * k }, 1800);
    expect(a.fps).toBe(60); expect(a.level).toBe(2);
    expect(onTime(r.shown, 16.67)).toBeGreaterThan(0.97);
  });
  it('a 60 Hz phone too slow for it goes to 30 rather than judder at 45', () => {
    const a = new AutoTune('Mali-G57'), r = play(a, { hz: steady(60), cost: () => 21 }, 900);
    expect(a.fps).toBe(30); expect(onTime(r.shown, 33.33)).toBeGreaterThan(0.97);
  });
  it('a phone that gets warm steps down once or twice, and does not go up and down', () => {
    const a = new AutoTune('Adreno (TM) 650'), warm = (s: number) => Math.min(1.5, 1 + s / 1200);
    const r = play(a, { hz: steady(120), cost: (l, k, s) => ([12, 11, 9, 7][l] + 3 * k * k) * warm(s) }, 2400);
    const last = r.log.filter((x) => x.s > 600);
    expect(last.length, JSON.stringify(r.log)).toBeLessThanOrEqual(6);
    expect(onTime(r.shown, 1000 / a.fps)).toBeGreaterThan(0.95);
  });
  it('steps up only at a calm moment, and at most once a match', () => {
    const a = new AutoTune('Adreno (TM) 740', '', { v: 2, gpu: 'Adreno (TM) 740', build: '', level: 1, fps: 60, top: 120, low: 0, fails: {} }), r = play(a, { hz: steady(120), cost: () => 5 }, 1500, 300);
    const ups = r.log;
    expect(ups.every((x) => x.calm), JSON.stringify(ups)).toBe(true);
    for (let m = 0; m < 5; m++) expect(ups.filter((x) => x.s >= m * 300 && x.s < (m + 1) * 300).length).toBeLessThanOrEqual(1);
    expect(a.fps).toBe(120); expect(a.level).toBe(0);
  });
  it('does not try for more than 60 on a phone that is no flagship, unless the player picks it', () => {
    const a = new AutoTune('Adreno (TM) 650'); play(a, { hz: steady(120), cost: () => 9 }, 1500);
    expect(a.fps).toBe(60); expect(a.level).toBe(0);
    a.choose({ adjust: true, level: 0, fps: 120 }); expect(a.fps).toBe(120);
  });
  it('Low Power Mode halves the screen: 30 without blaming the graphics, and 60 again after it', () => {
    const a = new AutoTune('Apple GPU'), r = play(a, { hz: (s) => (s > 200 && s < 500 ? 30 : 60), cost: (_, k) => 9 + 6 * k * k }, 900);
    expect(r.log.map((x) => x.fps)).toEqual([30, 60]);
    expect(r.log.every((x) => x.level === 0)).toBe(true);
    expect(r.log[0].s).toBeLessThan(203); expect(r.log[1].s).toBeLessThanOrEqual(501);
  });
});

/** An iPhone 15's own cost of a frame, step by step. There is no rule for it anywhere: these results are the rule for every phone. */
const iphone = (l: number, k: number) => [9, 8, 7, 6][l] + 6 * k * k;
const reopen = (a: AutoTune, gpu: string) => new AutoTune(gpu, 'x', JSON.parse(JSON.stringify(a.save())) as Saved);

describe('saving power is not being slow', () => {
  for (const slow of [1, 1.6, 2.5]) {
    it(`Low Power Mode as a match starts, with a GPU ${slow}x slower: still High, and 60 at once when it ends in the match`, () => {
      const a = new AutoTune('Apple GPU', 'x'), r = play(a, { hz: (s) => (s < 0.4 || s > 120 ? 60 : 30), cost: (l, k, s) => iphone(l, k) * (s > 120 ? 1 : slow) }, 240);
      expect(r.log.map((x) => [x.fps, x.level])).toEqual([[30, 0], [60, 0]]);
      expect(r.log[0].s).toBeLessThanOrEqual(6); expect(r.log[1].s).toBeLessThanOrEqual(121);
    });
    it(`the same, with the app closed in Low Power Mode and opened again without it (GPU ${slow}x slower)`, () => {
      const a = new AutoTune('Apple GPU', 'x'); play(a, { hz: (s) => (s < 0.4 ? 60 : 30), cost: (l, k) => iphone(l, k) * slow }, 300, 60);
      const b = reopen(a, 'Apple GPU'), r = play(b, { hz: steady(60), cost: iphone }, 600);
      expect([b.fps, b.level]).toEqual([60, 0]); expect(r.log).toEqual([]);
    });
  }
  it('a first start in Low Power Mode, and it is still High at 60 afterwards', () => {
    const a = new AutoTune('Apple GPU', 'x'); play(a, { hz: steady(30), cost: (l, k) => iphone(l, k) * 1.6 }, 300);
    expect([a.fps, a.level, a.saving]).toEqual([30, 0, true]); expect(a.say()).toContain('saving power');
    const b = reopen(a, 'Apple GPU'); play(b, { hz: steady(60), cost: iphone }, 60);
    expect([b.fps, b.level, b.saving]).toEqual([60, 0, false]);
  });
  it('a choice saved by the first Auto, made in Low Power Mode, is dropped', () => {
    const old = { v: 1, gpu: 'Apple GPU', build: 'x', level: 3, fps: 30, refresh: 30, fails: {} } as unknown as Saved;
    const a = new AutoTune('Apple GPU', 'x', old); expect([a.fps, a.level, a.refresh]).toEqual([60, 0, 60]);
  });
  it('a phone with a 120 Hz screen in its battery saver goes back to just what it had', () => {
    const p: Phone = { hz: (s) => (s > 600 && s < 900 ? 60 : 120), cost: (l, k, s) => ([19, 17.5, 13, 10][l] + 3 * k * k) * (s > 600 && s < 900 ? 2 : 1) };
    const a = new AutoTune('Adreno (TM) 650', 'x'), r = play(a, p, 1200);
    const before = r.log.filter((x) => x.s < 600).pop()!, after = r.log.filter((x) => x.s >= 600);
    expect(after.every((x) => x.level === before.level && x.fps === before.fps), JSON.stringify(r.log)).toBe(true);
    // and closed while it saves power
    const b = new AutoTune('Adreno (TM) 650', 'x'); play(b, { ...p, hz: (s) => (s > 600 ? 60 : 120) }, 890);
    const c = reopen(b, 'Adreno (TM) 650'); expect([c.fps, c.level, c.refresh]).toEqual([before.fps, before.level, 120]);
  });
  it('a phone too slow to prove it by its frames alone is timed again at the next match', () => {
    const a = new AutoTune('Mali-G57', 'x'); play(a, { hz: (s) => (s < 0.4 ? 60 : 30), cost: () => 21 }, 100);
    expect(a.saving).toBe(true);
    play(a, { hz: steady(60), cost: () => 21 }, 400); expect([a.saving, a.fps]).toEqual([false, 30]);
  });
  it('a screen the player set to 60 for good is taken as it is from the third start', () => {
    let a = new AutoTune('Adreno (TM) 740', 'x'); play(a, { hz: steady(120), cost: () => 6 }, 60);
    for (let k = 0; k < 3; k++) { a = reopen(a, 'Adreno (TM) 740'); play(a, { hz: steady(60), cost: () => 6 }, 60); expect(a.saving).toBe(k < 2); }
  });
});

describe('a rough patch is not a slow phone', () => {
  it('sixteen bad seconds, now and then, change nothing for an iPhone 15', () => {
    const a = new AutoTune('Apple GPU'), r = play(a, { hz: steady(60), cost: (l, k, s) => iphone(l, k) * (s % 120 > 104 ? 2.4 : 1) }, 1200);
    expect(r.log).toEqual([]);
  });
  it('a phone that is slow all the time still gets there within a minute and a half', () => {
    const a = new AutoTune('Mali-G57'), r = play(a, { hz: steady(60), cost: () => 24 }, 300);
    expect(a.fps).toBe(30); expect(r.log.find((x) => x.fps === 30)!.s).toBeLessThan(90);
  });
});

describe('the player decides', () => {
  it('auto-adjust off, as the game comes: nothing ever moves, however slow the phone', () => {
    const a = new AutoTune('Adreno (TM) 650'); a.choose({ adjust: false, level: 0, fps: 60 });
    const r = play(a, { hz: steady(120), cost: () => 40 }, 600);
    expect(r.log).toEqual([]); expect([a.fps, a.level]).toEqual([60, 0]); expect(a.say()).toBe('');
  });
  it('auto-adjust on: the picture gives way first, all of it, and only then the frame rate', () => {
    const a = new AutoTune('Adreno (TM) 650'); a.choose({ adjust: true, level: 0, fps: 60 });
    const r = play(a, { hz: steady(120), cost: (_, k) => 17.6 + 4.1 * k * k }, 600), first = r.log.findIndex((x) => x.fps < 60);
    expect(r.log[first - 1].level).toBe(LEVELS.length - 1); expect(a.fps).toBe(40); expect(a.say()).toContain('Auto-adjust');
  });
  it('and goes back up when there is room, never above the pick', () => {
    const a = new AutoTune('Apple GPU'); a.choose({ adjust: true, level: 2, fps: 60 });
    const r = play(a, { hz: steady(60), cost: (_l, _k, s) => (s < 120 ? 24 : 5) }, 2400);
    expect(Math.max(...r.log.map((x) => x.level))).toBe(3); expect(Math.min(...r.log.map((x) => x.level))).toBe(2);
    expect([a.fps, a.level, a.say()]).toEqual([60, 2, '']);
    // 30 picked on a fast phone stays 30
    const b = new AutoTune('Apple GPU'); b.choose({ adjust: true, level: 0, fps: 30 }); play(b, { hz: steady(60), cost: () => 5 }, 1200); expect(b.fps).toBe(30);
  });
  it('Ultra is one step above High, and is come back to', () => {
    const a = new AutoTune('Apple GPU'); a.choose({ adjust: true, level: -1, fps: 60 });
    const r = play(a, { hz: steady(60), cost: (l, _k, s) => (l < 0 && s < 120 ? 24 : 8) }, 1500);
    expect(r.log.map((x) => x.level)).toEqual([0, -1]);
  });
  it('switched off, the pick is back at once; another pick starts from itself', () => {
    const a = new AutoTune('Adreno (TM) 650', 'x'); a.choose({ adjust: true, level: 0, fps: 60 }); play(a, { hz: steady(120), cost: () => 21 }, 300);
    expect(a.fps).toBe(40);
    // closed and opened again: still where it was
    const b = new AutoTune('Adreno (TM) 650', 'x', JSON.parse(JSON.stringify(a.save())) as Saved); b.choose({ adjust: true, level: 0, fps: 60 }); expect([b.fps, b.level]).toEqual([a.fps, a.level]);
    a.choose({ adjust: false, level: 0, fps: 60 }); expect([a.fps, a.level]).toEqual([60, 0]);
    b.choose({ adjust: true, level: 2, fps: 60 }); expect([b.fps, b.level]).toEqual([60, 2]);
  });
  it('remembers what it found, and starts there next time', () => {
    const a = new AutoTune('Adreno (TM) 650', 'x'); play(a, { hz: steady(120), cost: (_, k) => 17.6 + 4.1 * k * k }, 300);
    const s = JSON.parse(JSON.stringify(a.save())) as Saved, b = new AutoTune('Adreno (TM) 650', 'x', s);
    expect([b.fps, b.level, b.refresh]).toEqual([a.fps, a.level, 120]);
    expect(b.known).toBe(false);
    expect(b.first).toEqual({ level: 1, fps: 60 });
    // another phone's findings (a restored save, a new phone) count for nothing
    expect(new AutoTune('Apple GPU', 'x', s).fps).toBe(60);
  });
});
