import { test } from '@playwright/test';
const SPOTS: Record<string, [string, number, number, number, number, number][]> = {
  piazza: [['mid-street', 0, 0.1, 18, 0, 0.03], ['a-site', -19.5, 0.1, -33.5, 0.93, 0]], taj: [['forecourt', -4, 0.1, 27.5, -0.05, 0.14], ['west-bazaar', -36.5, 0.1, 6, -1.35, 0.08]],
  hanabi: [['spawn', 0, 0.1, 40, 0, 0.05]], bazaar: [['souk', 22, 0.1, -66, 2.09, 0.16]], relay: [['concourse', -12, 0.1, -1, -Math.PI / 2, 0.06]],
  kora: [['bell-court', -23, 0.1, -25.5, 0.9, 0.08]], cayo: [['square', 9, 0.1, 6, 1.2, 0.08]], jantar: [['spawn', 9, 0.1, 45, 0.25, 0.08]],
};
for (const [map, spots] of Object.entries(SPOTS)) test(`way ${map}`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 852, height: 393 });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`./?autostart=match&mode=tdm&size=5&map=${map}`);
  await page.waitForFunction(() => { const a = (window as any).__aural; return a?.stats.totalFrames > 5 && a.bakeMs() >= 0 && a.texturesReady() && a.bots().agents; }, null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  const out = await page.evaluate(async (spots) => {
    const a = (window as any).__aural, g = a.gfx, gl = g.renderer.getContext(), w = g.width, h = g.height, gun = { scene: a.vm.scene, camera: a.vm.camera }, res: any = {};
    const shot = () => { const b = new Uint8Array(w * h * 4); g.render(gun); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const apart = (A: Uint8Array, B: Uint8Array) => { let far = 0, n = 0; for (let q = 0; q < A.length; q++) { const d = Math.abs(A[q] - B[q]); if (d) n++; far = Math.max(far, d); } return `${far} (${n})`; };
    const fresh = 1, old = 0, useWay = (n: number) => { for (let i = 1; i < 16; i++) { const q = a.agentAt(i); if (q) { q.poses(!!n); q.mat.dispose(); } } }, S = (l: number[]) => [...l].sort((p, q) => p - q)[l.length >> 1].toFixed(2);
    a.sim.you.godMode = true; a.lookAs(0);
    for (const [name, x, y, z, yaw, pitch] of spots as any) {
      const p = a.sim.player, put = () => { p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(yaw, pitch);
        a.sim.actors.forEach((b: any, i: number) => { if (!i) return; const d = 4 + i * 2.2, s = ((i % 3) - 1) * d * 0.25; b.s.pos.set(x - Math.sin(yaw) * d + Math.cos(yaw) * s, y, z - Math.cos(yaw) * d - Math.sin(yaw) * s); b.s.prevPos.copy(b.s.pos); }); };
      put(); a.stepFrames(4);
      // (petals, fireworks and the sea run on the clock: it stands still while the two are compared)
      const clock = performance.now; const at = clock.call(performance); performance.now = () => at;
      shot(); const Z = shot(); useWay(old); shot(); const A = shot(), A2 = shot(); useWay(fresh); shot(); const B = shot();
      const list: any[] = [], town: any[] = []; g.scene.traverseVisible((o: any) => { if (o.isSkinnedMesh) list.push(o); if (o.name === 'world') town.push(o); });
      const seen = (P: Uint8Array) => { for (const o of list) o.visible = false; const C = shot(); for (const o of list) o.visible = true; let n = 0; for (let q = 0; q < P.length; q += 4) if (Math.abs(P[q] - C[q]) + Math.abs(P[q + 1] - C[q + 1]) + Math.abs(P[q + 2] - C[q + 2]) > 12) n++; return n; };
      const inTown = seen(B); for (const o of town) o.visible = false;
      useWay(old); shot(); const D = shot(); useWay(fresh); shot(); const E = shot(); const bare = seen(E); for (const o of town) o.visible = true; performance.now = clock;
      // moving: a second of the match, every tenth frame drawn both ways
      let moving = 0, movingSeen = 0; for (let f = 0; f < 6; f++) { a.stepFrames(10); const at2 = clock.call(performance); performance.now = () => at2; useWay(old); shot(); const F = shot(); useWay(fresh); shot(); const G = shot(); movingSeen += seen(G); performance.now = clock; for (let q = 0; q < F.length; q++) moving = Math.max(moving, Math.abs(F[q] - G[q])); }
      put(); a.stepFrames(1);
      const t: any = { k: [], m: [], fk: [], fm: [] };
      for (let r = 0; r < 9; r++) for (const [n, c] of [[old, 'k'], [fresh, 'm']] as any) { useWay(n); g.timePicture(4); t[c].push(g.timePicture(30)); put(); g.timePicture(1); const s = performance.now(); a.stepFrames(20); g.timePicture(1); t['f' + c].push((performance.now() - s) / 20); await new Promise((ok) => setTimeout(ok, 20)); }
      res[name] = `same way twice ${apart(A, A2)}, other way ${apart(A, B)}, as the game draws it ${apart(A, Z)}, agents on ${inTown} px; town away: ${apart(D, E)}, agents on ${bare} px; moving ${moving}, agents on ${Math.round(movingSeen / 6)} px; picture ${S(t.k)} -> ${S(t.m)} ms; whole frame ${S(t.fk)} -> ${S(t.fm)} ms; ${g.drawCalls} draws ${g.triangles} tris`;
    }
    return res;
  }, spots);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
test('lab check hanabi', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?bench=lab&part=3&map=hanabi');
  await page.waitForFunction(() => (window as any).__aural?.lab, null, { timeout: 300_000 });
  const r = await page.evaluate(() => (window as any).__aural.lab);
  console.log('PAINT lab ' + r.map + '\n' + r.parts.map((p: any) => 'PAINT  ' + JSON.stringify(p)).join('\n'));
});
