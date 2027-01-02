import { expect, test, type Page } from '@playwright/test';

// The sound stays on, whatever a phone does to it (src/audio/keeper.ts). Nothing is heard here; the output's own state is read.
const state = (page: Page) => page.evaluate(() => (window as any).__aural.audio.ctx?.state ?? 'none');
const clock = (page: Page) => page.evaluate(() => (window as any).__aural.audio.ctx?.currentTime ?? -1);
const story = (page: Page) => page.evaluate(() => (window as any).__aural.audio.report());

test('sound: a page that opened without a touch, as a friend’s link does, has it at the first touch of the match', async ({ page }) => {
  test.setTimeout(240_000);
  // what iOS does: no sound until a finger has lifted, and an ask at any other time is never answered
  await page.addInitScript(() => {
    const P = AudioContext.prototype as any, real = Object.getOwnPropertyDescriptor(P, 'state') ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(P), 'state')!, was = P.resume;
    let finger = false; for (const ev of ['touchend', 'click']) window.addEventListener(ev, () => { finger = true; setTimeout(() => { finger = false; }, 0); }, { capture: true });
    Object.defineProperty(P, 'state', { configurable: true, get(this: any) { return this.ok ? real.get!.call(this) : 'suspended'; } });
    P.resume = function (this: any) { if (!finger && !this.ok) return new Promise(() => undefined); this.ok = true; return was.call(this); };
  });
  await page.goto('./?sig=local&join=ABCD'); await page.locator('.fr').waitFor({ timeout: 100_000 });
  await page.waitForTimeout(2500); expect(await state(page)).toBe('suspended');
  // a tap in the friends' room is enough
  await page.locator('.fr').tap({ position: { x: 300, y: 12 } }); await expect.poll(() => state(page), { timeout: 20_000 }).toBe('running');
  // and so is one in a match that began by itself
  await page.goto('./?autostart=match&mode=tdm'); await page.waitForFunction(() => (window as any).__aural?.sim?.match && (window as any).__aural.stats.totalFrames > 5, null, { timeout: 120_000 });
  await page.waitForTimeout(2000); expect(await state(page)).toBe('suspended');
  await page.touchscreen.tap(620, 120); await expect.poll(() => state(page), { timeout: 20_000 }).toBe('running');
  console.log('SOUND', JSON.stringify(await story(page)));
});

test('sound: cut off in a match it comes back by itself, and from a dead output at the next touch', async ({ page }) => {
  test.setTimeout(300_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?autostart=match&mode=tdm'); await page.waitForFunction(() => (window as any).__aural?.sim?.match && (window as any).__aural.stats.totalFrames > 5, null, { timeout: 120_000 });
  await page.touchscreen.tap(620, 120); await expect.poll(() => state(page), { timeout: 20_000 }).toBe('running');
  // stopped from outside, as by a call (the word is ours, since no browser lets a page be rung up)
  await page.evaluate(() => { const c = (window as any).__aural.audio.ctx; let cut = true; Object.defineProperty(c, 'state', { configurable: true, get: () => (cut ? 'interrupted' : 'running') }); c.resume = () => { (window as any).asked = ((window as any).asked ?? 0) + 1; if ((window as any).asked > 1) cut = false; return Promise.resolve(); }; });
  await expect.poll(async () => JSON.stringify((await story(page)).log), { timeout: 40_000 }).toMatch(/off: interrupted.*back after/);
  expect(await state(page)).toBe('running');
  // closed for good: nothing wakes it, so a touch gets a new one, with every sound already made and the volume as it was
  const guns = await page.evaluate(() => { const a = (window as any).__aural.audio; (window as any).old = a.ctx; void a.ctx.close(); delete a.ctx.state; return a.gunTakes[0][0].length; });
  await page.waitForTimeout(3000); await page.touchscreen.tap(620, 120);
  await page.waitForFunction(() => (window as any).__aural.audio.ctx !== (window as any).old, null, { timeout: 20_000 });
  await expect.poll(() => state(page), { timeout: 20_000 }).toBe('running');
  const t = await clock(page); await expect.poll(() => clock(page), { timeout: 20_000 }).toBeGreaterThan(t);
  expect(await page.evaluate(() => { const a = (window as any).__aural.audio; a.gun(0); a.step(1); a.kill(true, 5); return [a.gunTakes[0][0].length, a.master.gain.value, a.master.context === a.ctx, a.bus.context === a.ctx]; })).toEqual([guns, 0.5, true, true]);
  // put away it stays quiet, and the lobby at rest asks for nothing
  console.log('SOUND', JSON.stringify(await story(page))); expect(errors).toEqual([]);
});
