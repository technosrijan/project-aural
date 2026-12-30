import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const guns = (process.env.GUNS ?? '0').split(',').map(Number);
const T = (process.env.TIMES ?? '.03,.07,.11,.15,.2,.24,.3,.45,.5,.55,.6,.64,.68,.72,.76,.8,.85,.9,.95').split(',').map(Number);
test('reload shots', async ({ page }) => {
  test.setTimeout(1500_000);
  mkdirSync('shots', { recursive: true });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text()); });
  page.on('pageerror', (e) => console.log('ERROR', e.message, e.stack));
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.vm.kit?.ready, null, { timeout: 60000 }).catch(() => console.log('no kit'));
  await page.addStyleTag({ content: '#hud, .m-hud, .c-crosshair { opacity: 0 !important }' });
  await page.evaluate(() => {
    const a = (window as any).__aural, vm = a.vm, up = vm.update.bind(vm), L = (window as any).L = { u: -1, seconds: 2, empty: true, need: 99, dry: false, steps: [] as number[], hold: false, n: 0, cut: false };
    vm.update = (...x: any[]) => { x[10] = L.u; x[13] = { seconds: L.seconds, empty: L.empty, need: L.need, cut: L.cut }; x[14] = L.dry; if (L.ads !== undefined) x[2] = L.ads; if (L.run) { x[3] = 1; x[6] = L.n * .35; x[7] = 1; } if (L.hold) x[1] = L.steps.shift() ?? 0; L.n++; up(...x); };
  });
  const frames = async (k: number) => { const n = await page.evaluate(() => (window as any).L.n); await page.waitForFunction((n) => (window as any).L.n >= n, n + k, { timeout: 60000 }); };
  for (const g of guns) {
    const key = await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you, L = (window as any).L;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
      L.seconds = a.sim.defs[g].reloadMs / 1000; L.u = -1; L.need = a.sim.defs[g].mag; L.hold = false;
      return a.sim.defs[g].name;
    }, g);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 60000 });
    await page.waitForTimeout(1200);
    for (const empty of [true, false]) {
      await page.evaluate((e) => { const L = (window as any).L; L.empty = e; L.dry = e; L.u = -1; if (!e && L.need > 4 && L.need < 9) L.need = 3; }, empty);
      for (const u of [-1, ...T]) {
        await page.evaluate((u) => { (window as any).L.u = u; }, u);
        // the knock of a beat dies down, then the picture stands still
        await page.waitForTimeout(260); await frames(3);
        await page.screenshot({ path: `shots/${String(g).padStart(2, '0')}-${key}-${empty ? 'empty' : 'part'}-${u < 0 ? '000' : String(Math.round(u * 1000)).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 });
      }
      // begun while aiming, and on the run
      for (const how of empty ? ['aim', 'run'] : []) {
        await page.evaluate((h) => { const L = (window as any).L; L.u = -1; L.ads = h === 'aim'; L.run = h === 'run'; }, how);
        await page.waitForTimeout(700);
        await page.evaluate(() => { const L = (window as any).L; L.ads = false; });
        for (const u of [.02, .05, .08, .12, .4, .6, .75, .95]) {
          await page.evaluate((u) => { (window as any).L.u = u; }, u); await frames(1);
          await page.screenshot({ path: `shots/${String(g).padStart(2, '0')}-${key}-${how}-${String(Math.round(u * 1000)).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 });
        }
        await page.evaluate(() => { const L = (window as any).L; L.ads = undefined; L.run = false; L.u = -1; });
      }
      // cut short in the middle: every frame until the hands are back
      for (const cut of empty ? [0.3, 0.55] : []) {
        await page.evaluate((u) => { const L = (window as any).L; L.hold = false; L.u = u; }, cut);
        await page.waitForTimeout(300);
        await page.evaluate(() => { const L = (window as any).L; L.hold = true; L.u = -1; L.steps = [0.016]; L.dry = false; });
        for (let i = 0; i < 6; i++) {
          await frames(2);
          await page.screenshot({ path: `shots/${String(g).padStart(2, '0')}-${key}-cut${Math.round(cut * 100)}-${i}.jpg`, type: 'jpeg', quality: 88 });
          await page.evaluate(() => (window as any).L.steps.push(0.033));
        }
        await page.evaluate(() => { (window as any).L.hold = false; (window as any).L.dry = true; });
      }
    }
    if (process.env.CUT) {
      // the trigger in the middle of a shell: it skips to the pump
      const [from, to] = process.env.CUT.split(',').map(Number);
      await page.evaluate((u) => { const L = (window as any).L; L.empty = true; L.dry = false; L.need = 6; L.hold = false; L.u = -1; }, 0); await page.waitForTimeout(400);
      await page.evaluate((u) => { (window as any).L.u = u; }, from); await page.waitForTimeout(300);
      await page.evaluate((u) => { const L = (window as any).L; L.hold = true; L.cut = true; L.u = u; L.steps = [.016]; }, to);
      for (let i = 0; i < 16; i++) {
        await frames(2);
        await page.screenshot({ path: `shots/${String(g).padStart(2, '0')}-${key}-cut99-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 88 });
        await page.evaluate((d) => { const L = (window as any).L; L.u = L.u + d; if (L.u > .94) { L.u = -1; L.cut = false; } L.steps.push(.033); }, .033 / 3.69);
      }
    }
  }
});
