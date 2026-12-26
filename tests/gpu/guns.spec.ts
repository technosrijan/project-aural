import { chromium, test } from '@playwright/test';
test('memory while going through every gun', async () => {
  test.setTimeout(400_000);
  const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2 }), c = await p.context().newCDPSession(p);
  await p.goto('http://localhost:4173/project-aural/?autostart&map=piazza');
  await p.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await p.waitForTimeout(3000);
  const n = await p.evaluate(() => (window as any).__aural.sim.defs.length);
  for (let r = 0; r < 5; r++) {
    for (let g = 0; g < n; g++) {
      await p.evaluate((g) => { const a = (window as any).__aural, q = a.sim.you; a.sim.you.godMode = true; q.w.owned |= 1; q.w.gun[0] = g; q.w.slot = 0; a.sim.refillGuns(q); q.w.equipT = 0; q.w.reloadT = 0; }, g);
      await p.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
      await p.evaluate(async () => { const a = (window as any).__aural; a.controls.fireHeld = true; a.stepFrames(20); a.controls.fireHeld = false; a.controls.ads = true; a.stepFrames(30); a.controls.ads = false; a.controls.onAction('reload'); a.stepFrames(60); a.stepFrames(0); await new Promise((r) => setTimeout(r, 30)); });
    }
    await c.send('HeapProfiler.collectGarbage'); await p.waitForTimeout(200); await c.send('HeapProfiler.collectGarbage');
    const h = await c.send('Runtime.getHeapUsage'), d = await c.send('Memory.getDOMCounters'), i = await p.evaluate(() => { const r = (window as any).__aural.gfx.renderer; return `${r.info.memory.geometries} geometries, ${r.info.memory.textures} textures, ${r.info.programs.length} programs`; });
    console.log(`PAINT round ${r + 1}: heap ${(h.usedSize / 1048576).toFixed(1)} MB, array buffers ${(((h as any).backingStorageSize ?? 0) / 1048576).toFixed(1)} MB, ${d.nodes} nodes, ${i}`);
  }
  await b.close();
});
