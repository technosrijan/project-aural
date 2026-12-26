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
  page.on('pageerror', (e) => console.log('ERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
  await page.goto(`./?autostart&map=${map}`);
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5 && (window as any).__aural.bakeMs() >= 0 && (window as any).__aural.texturesReady(), null, { timeout: 120_000 });
  await page.waitForTimeout(4000); // the sharp set
  const out = await page.evaluate(async ([spots, ways]) => {
    const a = (window as any).__aural, g = a.gfx, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
    a.sim.you.godMode = true; a.lookAs(0); a.stepFrames(1);
    let mat: any; a.world.mesh.traverse((o: any) => { if (o.name === 'world') mat = Array.isArray(o.material) ? o.material[0] : o.material; });
    const done = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const time = (n: number) => { done(); const t = performance.now(); for (let i = 0; i < n; i++) g.render({ scene: a.vm.scene, camera: a.vm.camera ?? g.camera }); done(); return (performance.now() - t) / n; };
    const res: any = { gpu: g.gpuName, size: `${g.width}x${g.height}`, dpr: devicePixelRatio, samples: g.rt.samples, hi: mat.uniforms.uHiOn.value };
    for (const [name, x, y, z, yaw, pitch] of spots as any) {
      const p = a.sim.player; p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(yaw, pitch); a.stepFrames(3); a.stepFrames(0);
      const t: Record<string, number[]> = {};
      for (let round = 0; round < 5; round++) for (const [w, defs, split] of ways as any) {
        await a.world.tryPaint(defs, split, (m: any) => g.ready(m)); time(4); (t[w] ??= []).push(time(24));
      }
      res[name] = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, +v.sort((p, q) => p - q)[2].toFixed(3)])); res[name + ' range'] = [Math.min(...t.now).toFixed(2), Math.max(...t.now).toFixed(2)]; res[name + ' draws'] = [g.drawCalls, g.triangles];
      await a.world.tryPaint(null, false, (m: any) => g.ready(m));
    }
    return res;
  }, [spots, WAYS] as any);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out));
});
