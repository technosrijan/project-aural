import { test } from '@playwright/test';

/** Times the match picture on a real Apple graphics chip (GitHub's Mac), one way of painting against another. */
const SPOTS: Record<string, [string, number, number, number, number, number][]> = {
  hanabi: [['spawn', 0, 0.1, 40, 0, 0.05], ['lane', -3.5, 0.1, 38, 0, 0.03]],
  piazza: [['mid-street', 0, 0.1, 18, 0, 0.03], ['a-site', -19.5, 0.1, -33.5, 0.93, 0]],
  taj: [['forecourt', -4, 0.1, 27.5, -0.05, 0.14], ['west-bazaar', -36.5, 0.1, 6, -1.35, 0.08]],
  jantar: [['spawn', 9, 0.1, 45, 0.25, 0.08]],
};
const WAYS: [string, Record<string, number> | null, boolean][] = [
  ['now', null, false], ['split', {}, true], ['early', { X_EARLY: 1 }, false], ['split+early', { X_EARLY: 1 }, true], ['light', { LIGHT: 1 }, true],
  ['-shadow', { X_NOSHADOW: 1 }, false], ['oneshadow', { X_ONE: 1 }, false], ['-macro', { X_NOMACRO: 1 }, false], ['-under', { X_NOUNDER: 1 }, false], ['-grain', { X_NOGRAIN: 1 }, false], ['-edge', { X_NOEDGE: 1 }, false], ['flat', { X_FLAT: 1 }, false],
];
for (const [map, spots] of Object.entries(SPOTS)) test(`paint cost ${map}`, async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 852, height: 393 });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
  await page.goto(`./?autostart&map=${map}`);
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5 && (window as any).__aural.bakeMs() >= 0 && (window as any).__aural.texturesReady(), null, { timeout: 120_000 });
  await page.waitForTimeout(4000); // the sharp set
  const out = await page.evaluate(async ([spots]) => {
    const a = (window as any).__aural, g = a.gfx, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
    a.sim.you.godMode = true; a.lookAs(0); a.stepFrames(1);
    const world: any[] = [], kids = a.world.mesh.children as any[]; a.world.mesh.traverse((o: any) => { if (o.name === 'world') world.push(o); });
    const rest = g.scene.children.filter((o: any) => o !== a.world.mesh && !o.isLight), other = kids.filter((o) => o.name !== 'world');
    const gun = { scene: a.vm.scene, camera: a.vm.camera };
    const done = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const hide = (l: any[]) => { const was = l.map((o) => o.visible); l.forEach((o) => { o.visible = false; }); return () => l.forEach((o, k) => { o.visible = was[k]; }); };
    let overlay: any = gun;
    const ways: Record<string, () => Promise<() => void> | (() => void)> = {
      now: () => () => {}, tiny: () => { g.forceScale = 0.05; return () => { g.forceScale = 0; }; }, half: () => { g.forceScale = 0.7; return () => { g.forceScale = 0; }; },
      noWorld: () => hide(world), noFoliageEtc: () => hide(other), noRest: () => hide(rest), noGun: () => { overlay = null; return () => { overlay = gun; }; },
      nothing: () => { const u = hide(g.scene.children.filter((o: any) => !o.isLight)); overlay = null; return () => { overlay = gun; u(); }; },
      flat: async () => { await a.world.tryPaint({ X_FLAT: 1 }, false, (m: any) => g.ready(m)); return () => { void a.world.tryPaint(null, false, (m: any) => Promise.resolve()); }; },
      flatTiny: async () => { await a.world.tryPaint({ X_FLAT: 1 }, false, (m: any) => g.ready(m)); g.forceScale = 0.05; return () => { g.forceScale = 0; void a.world.tryPaint(null, false, (m: any) => Promise.resolve()); }; },
      noMsaa: () => { a.gfx.look = { ...a.gfx.look, msaa: false }; g.resize(); return () => { a.lookAs(0); }; },
    };
    const time = (n: number) => { done(); const t = performance.now(); for (let i = 0; i < n; i++) g.render(overlay); const sub = performance.now() - t; done(); return [(performance.now() - t) / n, sub / n]; };
    const res: any = { gpu: g.gpuName, size: `${g.width}x${g.height}`, samples: g.rt.samples, rest: rest.map((o: any) => o.name || o.type).join(',') };
    for (const [name, x, y, z, yaw, pitch] of spots as any) {
      const p = a.sim.player; p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(yaw, pitch); a.stepFrames(3); a.stepFrames(0);
      const t: Record<string, number[]> = {}, sub: Record<string, number[]> = {}, d: any = {};
      for (let round = 0; round < 7; round++) for (const w of Object.keys(ways)) {
        const undo = await ways[w](); await new Promise((ok) => setTimeout(ok, 30)); time(6); const [all, js] = time(40); (t[w] ??= []).push(all); (sub[w] ??= []).push(js); d[w] = [g.drawCalls, g.triangles]; undo();
      }
      const S = (l: number[]) => [...l].sort((p, q) => p - q);
      res[name] = Object.fromEntries(Object.keys(t).map((k) => [k, `${S(t[k])[0].toFixed(2)} ${S(t[k])[3].toFixed(2)} js ${S(sub[k])[3].toFixed(2)} ${d[k]}`]));
    }
    return res;
  }, [spots] as any);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
