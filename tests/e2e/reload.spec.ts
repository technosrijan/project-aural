import { test, expect } from '@playwright/test';

/** Reloads as they are played: hands and parts on screen, a sound with each movement, and nothing left behind when one is cut short. */
test('reloads: every gun plays its own, and a swap leaves nothing in the air', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.vm.kit.ready, null, { timeout: 30000 });
  const count = await page.evaluate(() => {
    const a = (window as any).__aural, vm = a.vm, w = (window as any).seen = { beats: [] as string[], ms: 0, n: 0, idle: 0, m: 0 };
    const beat = vm.onBeat, up = vm.update.bind(vm);
    vm.onBeat = (b: any) => { w.beats.push(b.sfx); beat(b); };
    vm.update = (...x: any[]) => { const t = performance.now(); up(...x); const d = performance.now() - t; if (x[10] >= 0) { w.ms += d; w.n++; } else { w.idle += d; w.m++; } };
    return a.sim.defs.length;
  });
  const give = (g: number) => page.evaluate((g) => {
    const p = (window as any).__aural.sim.you, a = (window as any).__aural;
    p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = p.w.reloadT = 0; (window as any).seen.beats.length = 0;
  }, g);
  for (let g = 0; g < count; g++) {
    await give(g);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    // stepped through its second half a picture at a time, however slow the machine is
    await page.evaluate(async () => {
      const a = (window as any).__aural, w = a.sim.you.w; w.mag[0] = 0; w.reloadTotal = 3;
      for (let u = 0.5; u < 1; u += 0.04) {
        w.reloadT = 3 * (1 - u); const f = a.stats.totalFrames;
        while (a.stats.totalFrames < f + 1) await new Promise((r) => setTimeout(r, 5));
      }
      w.reloadT = 0.01;
    });
    await page.waitForFunction(() => { const a = (window as any).__aural; return a.sim.you.w.reloadT === 0 && a.vm.relU < 0; }, null, { timeout: 30000 });
    const r = await page.evaluate(() => { const vm = (window as any).__aural.vm; return { beats: (window as any).seen.beats, left: vm.relU, loose: vm.kit.root.children.filter((c: any) => c.visible).length }; });
    expect(r.beats.some((b: string) => b === 'magIn' || b === 'shellIn'), `gun ${g}: ${r.beats}`).toBe(true);
    expect(r.loose, `gun ${g}`).toBe(0);
  }
  // a swap in the middle: the other gun comes up with both hands on it, and the rest of the sounds never play
  await give(0);
  await page.evaluate(() => { const w = (window as any).__aural.sim.you.w; w.mag[0] = 5; w.reloadTotal = 3; w.reloadT = 2; });
  await page.waitForTimeout(400);
  await page.evaluate(() => (window as any).__aural.controls.onAction('swap'));
  await page.waitForFunction(() => { const w = (window as any).__aural.sim.you.w; return w.slot === 1 && w.equipT <= 0; }, null, { timeout: 20000 });
  const s = await page.evaluate(() => { const vm = (window as any).__aural.vm; return { u: vm.relU, go: vm.letGo, loose: vm.kit.root.children.filter((c: any) => c.visible).length, beats: (window as any).seen.beats }; });
  expect(s).toMatchObject({ u: -1, go: 0, loose: 0 });
  expect(s.beats).not.toContain('magIn');
  const t = await page.evaluate(() => (window as any).seen);
  console.log(`a frame of the gun: ${(t.idle / t.m).toFixed(3)} ms, in a reload ${(t.ms / t.n).toFixed(3)} ms`);
  expect(errors).toEqual([]);
});
