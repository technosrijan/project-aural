import { test } from '@playwright/test';
const MAPS: [string, number, number, number, number, number][] = [['hanabi', 0, 0.1, 40, 0, 0.05], ['piazza', 0, 0.1, 18, 0, 0.03], ['taj', -4, 0.1, 27.5, -0.05, 0.14], ['jantar', 9, 0.1, 45, 0.25, 0.08]];
for (const [map, ...at] of MAPS) test(`fight ${map}`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 852, height: 393 });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(3000);
  const out = await page.evaluate(async ([x, y, z, yaw, pitch]) => {
    const a = (window as any).__aural, g = a.gfx, r = a.tuning.render, sm = a.sim.smokes, S = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1];
    a.sim.you.godMode = true; for (const b of a.sim.actors) b.godMode = true;
    const p = a.sim.player, put = (near: number) => { p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(yaw, pitch);
      a.sim.actors.forEach((b: any, i: number) => { if (!i) return; const d = near + i * 0.7, s = ((i % 5) - 2) * 1.1; b.s.pos.set(x - Math.sin(yaw) * d + Math.cos(yaw) * s, y, z - Math.cos(yaw) * d - Math.sin(yaw) * s); b.s.prevPos.copy(b.s.pos); }); };
    const smoke = (d: number[]) => { for (let i = 0; i < sm.cap; i++) sm.endTick[i] = -1; d.forEach((d, i) => { sm.x[i] = x - Math.sin(yaw) * d; sm.y[i] = y; sm.z[i] = z - Math.cos(yaw) * d; sm.castTick[i] = a.sim.tick - 200; sm.landTick[i] = a.sim.tick - 150; sm.endTick[i] = a.sim.tick + 100000; }); };
    const cost = () => { const t: any = { full: [], cut: [] }; for (let k = 0; k < 7; k++) for (const [n, s] of [['full', 1], ['cut', 0.85]] as const) { r.renderScale = s; a.gfx.look = r; a.stepFrames(1); g.timePicture(4); t[n].push(g.timePicture(20)); } return `${S(t.full).toFixed(2)} ms, at 85% ${S(t.cut).toFixed(2)}`; };
    const res: any = {};
    put(12); smoke([]); a.stepFrames(4); res['quiet street'] = cost();
    a.sim.match.phaseEnd = a.sim.tick + 1e6; a.controls.fireHeld = true; put(3); a.stepFrames(40); put(3); a.stepFrames(3); res['nine agents close, spraying'] = cost(); a.controls.fireHeld = false;
    put(3); smoke([7, 9]); a.stepFrames(30); put(3); res['two smokes in front'] = cost();
    put(3); smoke([1, 3, 5]); a.stepFrames(30); put(3); res['standing in three smokes'] = cost();
    a.stepFrames(0); return res;
  }, at);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
