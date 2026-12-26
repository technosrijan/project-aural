import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('smoothness test: both ways draw the same picture to the last bit, every agent, near and far, and one of them sends no poses', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/THREE\.WebGLProgram|shader error/i.test(m.text())) errors.push(m.text().slice(0, 600)); });
  await page.goto('./?autostart=match&mode=tdm&size=5&map=piazza');
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  const r = await page.evaluate(() => {
    const a = (window as any).__aural, g = a.gfx, gl = g.renderer.getContext(), w = g.width, h = g.height;
    const gun = { scene: a.vm.scene, camera: a.vm.camera }, skins = () => { const l: any[] = []; g.scene.traverseVisible((o: any) => { if (o.isSkinnedMesh) l.push(o); }); return l; };
    const shot = () => { const b = new Uint8Array(w * h * 4); g.render(gun); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    let sent = 0; const f = gl.texSubImage2D; gl.texSubImage2D = (...x: any[]) => { sent++; return f.apply(gl, x); };
    const on = a.way.swap ? 1 : 2, out: any[] = [], who = new Set<number>();
    a.sim.you.godMode = true;
    // the town out of the way, so that nobody stands behind a wall; then with it, as in a match
    const town: any[] = []; g.scene.traverse((o: any) => { if (o.name === 'world') town.push(o); });
    for (const bare of [true, false]) for (const [near, gap] of [[3, 1.1], [9, 1.6], [24, 2.4]]) {
      for (const o of town) o.visible = !bare;
      const p = a.sim.player; p.pos.set(0, 0.1, 18); p.prevPos.copy(p.pos); a.setView(0, 0.02);
      a.sim.actors.forEach((b: any, i: number) => { if (!i) return; b.s.pos.set((i - 5) * gap * 0.6, 0.1, 18 - near - (i % 3)); b.s.prevPos.copy(b.s.pos); });
      a.stepFrames(1); if (bare) for (const o of town) o.visible = false;
      const list = skins(); for (let i = 1; i < 10; i++) { const q = a.agentAt(i); if (q) who.add(q.agent); }
      a.useWay(3 - on); shot(); sent = 0; const A = shot(), sentA = sent, again = shot();
      a.useWay(on); shot(); sent = 0; const B = shot(), sentB = sent;
      let far = 0, noise = 0; for (let q = 0; q < A.length; q++) { far = Math.max(far, Math.abs(A[q] - B[q])); noise = Math.max(noise, Math.abs(A[q] - again[q])); }
      a.useWay(0);
      // how much of the picture the agents take up: without them these pixels are others
      for (const o of list) o.visible = false; const C = shot(); for (const o of list) o.visible = true;
      let seen = 0; for (let q = 0; q < A.length; q += 4) if (Math.abs(A[q] - C[q]) + Math.abs(A[q + 1] - C[q + 1]) + Math.abs(A[q + 2] - C[q + 2]) > 12) seen++;
      out.push({ bare, near, figures: list.length, sentA, sentB, far, noise, seen });
    }
    const most = Math.max(...skins().map((o: any) => o.skeleton.bones.length));
    delete gl.texSubImage2D;
    // the picture for review: the nearest row, the new way
    for (const o of town) o.visible = false; a.sim.actors.forEach((b: any, i: number) => { if (!i) return; b.s.pos.set((i - 5) * 0.9, 0.1, 18 - 4 - (i % 3)); b.s.prevPos.copy(b.s.pos); });
    a.stepFrames(1); for (const o of town) o.visible = false; a.useWay(on); g.render(gun); const pic = g.canvas.toDataURL('image/png'); a.useWay(0); for (const o of town) o.visible = true; a.stepFrames(0);
    return { out, who: who.size, most, pic };
  });
  console.log('WAY', JSON.stringify({ ...r, pic: 0 }));
  mkdirSync('test-results/screens', { recursive: true }); writeFileSync('test-results/screens/way-agents.png', Buffer.from(r.pic.split(',')[1], 'base64'));
  expect(r.who).toBe(8);
  expect(r.most).toBeLessThanOrEqual(72);
  for (const o of r.out) { expect(o.figures).toBeGreaterThanOrEqual(8); expect(o.sentA).toBeGreaterThanOrEqual(8); expect(o.sentB).toBe(0); expect(o.noise).toBe(0); expect(o.far).toBe(0); if (o.bare) expect(o.seen).toBeGreaterThan(o.near > 20 ? 1500 : 8000); }
  expect(errors).toEqual([]);
});

test('smoothness test in Settings: nothing changes until a pick, it switches at once, stays, and the figures name it and the map', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?autostart=match&mode=tdm&size=5&map=piazza');
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  const now = () => page.evaluate(() => { const a = (window as any).__aural; let n = 0, m = 0; a.gfx.scene.traverse((o: any) => { if (o.isSkinnedMesh) { n++; if (o.material.userData.pose) m++; } }); return { all: n, isNew: m, pick: a.way.pick, swap: a.way.swap }; });
  const first = await now(); expect(first.all).toBeGreaterThan(0); expect([first.pick, first.isNew]).toEqual([0, 0]);
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.you.godMode = true; a.controls.onAction('settings'); });
  await page.locator('.st-cat[data-cat=graphics]').click();
  const row = page.locator('.st-row[data-id=way]');
  await row.scrollIntoViewIfNeeded(); await expect(row).toContainText('Not picked yet');
  await page.screenshot({ path: 'test-results/screens/settings-way.png' });
  const fresh = first.swap ? '1' : '2', old = first.swap ? '2' : '1';
  await row.locator(`button[data-v="${fresh}"]`).click(); let s = await now(); expect(s.isNew).toBe(s.all);
  await row.locator(`button[data-v="${old}"]`).click(); expect((await now()).isNew).toBe(0);
  await row.locator(`button[data-v="${fresh}"]`).click(); await expect(row).not.toContainText('Not picked yet');
  await page.screenshot({ path: 'test-results/screens/settings-way-picked.png' });
  await page.evaluate(() => { const a = (window as any).__aural; a.gfx.forceScale = 0.15; a.stepFrames(330); a.stepFrames(0); a.gfx.forceScale = 0; });
  await page.locator('.st-cat[data-cat=performance]').click();
  await page.locator('.settings .st-row', { hasText: 'Your last minute of play' }).locator('button').click();
  const fig = JSON.parse(await page.locator('.bench-modal textarea').inputValue());
  expect([fig.map, fig.test]).toEqual(['piazza', fresh + 'm']); expect(fig.agentsDrawn).toBeGreaterThanOrEqual(0);
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 5 && (window as any).__aural.bots().agents, null, { timeout: 120_000 });
  s = await now(); expect(s.pick).toBe(+fresh); expect(s.isNew).toBe(s.all);
  expect(errors).toEqual([]);
});
