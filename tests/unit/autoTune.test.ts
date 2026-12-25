import { describe, it, expect } from 'vitest';
import { AutoTune, dueNow, guessLevel, LEVELS, RefreshMeter, ratesFor, snapHz, type Saved } from '../../src/game/autoTune';
import { ResolutionController } from '../../src/render/resolution';
import { Pacer } from '../../src/game/pacer';

/**
 * A made-up phone: a screen that refreshes evenly, and a GPU that takes `cost` ms a frame and may run up to a frame
 * and a half behind before the browser holds the next callback back. The loop below is the game's own, in short.
 */
interface Phone { hz: (s: number) => number; cost: (level: number, scale: number, s: number) => number; cpu?: number; calm?: (s: number) => boolean }
function play(auto: AutoTune, p: Phone, seconds: number, matchEvery = 300) {
  const drs = new ResolutionController(), pacer = new Pacer(), meter = new RefreshMeter();
  let now = 0, last = 0, gpu = 0, acc = 0, probing = 0, probeOf = 0, drew = false, nextMatch = matchEvery * 1000, game = 0;
  const log: { s: number; fps: number; level: number; calm: boolean }[] = [], shown: number[] = [];
  let was = `${auto.fps}/${auto.level}`, probes = 0;
  const probe = (n: number) => { probing = n + 2; probeOf = n; meter.clear(); probes++; };
  probe(12);
  while (now < seconds * 1000) {
    const s = now / 1000, r = 1000 / p.hz(s);
    now += r;
    while (gpu > now + 1.5 * Math.max(r, 1000 / 60)) now += r; // too far behind: the callback waits
    const hz = meter.tick(now, !drew, probing > 0 ? probeOf : 24, probing > 0);
    if (hz) { probing = 0; if (auto.setRefresh(hz)) pacer.reset(); }
    if (probing > 0) { drew = false; if (--probing > 0) continue; auto.wantProbe = false; }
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
    const a = new AutoTune('Adreno (TM) 740', '', { v: 1, gpu: 'Adreno (TM) 740', build: '', level: 1, fps: 60, refresh: 120, fails: {} }), r = play(a, { hz: steady(120), cost: () => 5 }, 1500, 300);
    const ups = r.log;
    expect(ups.every((x) => x.calm), JSON.stringify(ups)).toBe(true);
    for (let m = 0; m < 5; m++) expect(ups.filter((x) => x.s >= m * 300 && x.s < (m + 1) * 300).length).toBeLessThanOrEqual(1);
    expect(a.fps).toBe(120); expect(a.level).toBe(0);
  });
  it('does not try for more than 60 on a phone that is no flagship, unless the player picks it', () => {
    const a = new AutoTune('Adreno (TM) 650'); play(a, { hz: steady(120), cost: () => 9 }, 1500);
    expect(a.fps).toBe(60); expect(a.level).toBe(0);
    a.choose({ graphics: true, fps: 120 }); expect(a.fps).toBe(120);
  });
  it('Low Power Mode halves the screen: 30 without blaming the graphics, and 60 again after it', () => {
    const a = new AutoTune('Apple GPU'), r = play(a, { hz: (s) => (s > 200 && s < 500 ? 30 : 60), cost: (_, k) => 9 + 6 * k * k }, 900);
    expect(r.log.map((x) => x.fps)).toEqual([30, 60]);
    expect(r.log.every((x) => x.level === 0)).toBe(true);
    expect(r.log[0].s).toBeLessThan(212); expect(r.log[1].s).toBeLessThan(512);
  });
});

describe('the player decides', () => {
  it('a picked frame rate is never changed; Auto graphics may still get lighter to hold it', () => {
    const a = new AutoTune('Adreno (TM) 650'); a.choose({ graphics: true, fps: 60 });
    const r = play(a, { hz: steady(120), cost: (_, k) => 17.6 + 4.1 * k * k }, 600);
    expect(a.fps).toBe(60); expect(r.log.every((x) => x.fps === 60)).toBe(true); expect(a.level).toBe(LEVELS.length - 1);
  });
  it('picked graphics are never changed; Auto frame rate finds what they can hold', () => {
    const a = new AutoTune('Adreno (TM) 650'); a.choose({ graphics: false, fps: 0 });
    const r = play(a, { hz: steady(120), cost: () => 21 }, 600);
    expect(a.fps).toBe(40); expect(new Set(r.log.map((x) => x.level)).size).toBe(1);
  });
  it('both picked: nothing moves', () => {
    const a = new AutoTune('Adreno (TM) 650'); a.choose({ graphics: false, fps: 40 });
    play(a, { hz: steady(120), cost: () => 40 }, 300);
    expect(a.fps).toBe(40);
  });
  it('remembers what it found, and starts there next time', () => {
    const a = new AutoTune('Adreno (TM) 650', 'x'); play(a, { hz: steady(120), cost: (_, k) => 17.6 + 4.1 * k * k }, 300);
    const s = JSON.parse(JSON.stringify(a.save())) as Saved, b = new AutoTune('Adreno (TM) 650', 'x', s);
    expect([b.fps, b.level, b.refresh]).toEqual([a.fps, a.level, 120]);
    expect(b.say()).toContain('40 fps');
    // another phone's findings (a restored save, a new phone) count for nothing
    expect(new AutoTune('Apple GPU', 'x', s).fps).toBe(60);
  });
});
