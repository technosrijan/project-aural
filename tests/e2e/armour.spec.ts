import { test, expect } from '@playwright/test';

// the armoured agents in the game's own engine: a turntable in the lobby's light, close up, and in a match
test('armour mockups', async ({ page }) => {
  test.setTimeout(1_500_000);
  page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
  await page.setViewportSize({ width: 852, height: 393 });
  const snap = (n: string) => page.screenshot({ path: `test-results/screens/${n}.png` });
  await page.goto('./?map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.locator('.lb-tabs [data-tab=agents]').click();
  const NAMES = ['riff', 'tiffin', 'drizzle', 'nilnil', 'hustle', 'floatie', 'shutter', 'b4'];
  // everyone but the first two with a gun that suits them
  const OWN = [0, 0, 2, 3, 8, 12, 13, 14];
  for (let i = 0; i < 8; i++) {
    const n = NAMES[i]; if (![1, 4, 6].includes(i)) continue;
    await page.locator(`.lb-agent[data-agent="${i}"]`).click();
    await page.waitForTimeout(2500);
    await page.evaluate((g) => { (window as any).__aural.lobbyHold(g); (window as any).__aural.stepFrames(1); }, OWN[i]);
    await page.waitForTimeout(1200);
    await page.evaluate(() => (window as any).__aural.stepFrames(40));
    await page.evaluate(() => { const a = (window as any).__aural; a.stepFrames(1); a.lobbyAt(0.4); a.stepFrames(1); });
    await snap(`${n}-lobby`);
    if (i === 1) await page.addStyleTag({ content: '.bare > *:not(#game):not(canvas) { opacity: 0 !important; }' });
    await page.evaluate(() => document.body.classList.add('bare'));
    // turn: how far round it stands; the camera: how far off, how high, what it looks at, how wide
    const view = async (name: string, turn: number, at: number, dist: number, y: number, look: number, hfov: number, side = 0) => {
      const info = await page.evaluate(([turn, at, dist, y, look, hfov, side]) => {
        const a = (window as any).__aural; a.lobbyAt(at); a.stepFrames(1);
        let root: any = null, group: any = null;
        a.gfx.scene.traverseVisible((o: any) => { if (o.isSkinnedMesh && !root) { let p = o; while (p.parent && p.parent.name !== 'agents') p = p.parent; root = p; group = p.parent; } });
        const cam = a.gfx.camera, P = root.position, dx0 = cam.position.x - P.x, dz0 = cam.position.z - P.z, base = Math.atan2(dx0, dz0);
        // the way it faces is a little off the camera: take that out, so 0 is straight on
        const face = root.rotation.y + Math.PI, th = base - face + turn;
        const c = Math.cos(th), s = Math.sin(th);
        group.rotation.y = th; group.position.set(P.x - (c * P.x + s * P.z), 0, P.z - (-s * P.x + c * P.z)); group.updateMatrixWorld(true);
        const ex = P.x + Math.sin(base) * dist + Math.cos(base) * side, ez = P.z + Math.cos(base) * dist - Math.sin(base) * side;
        cam.position.set(ex, P.y + y, ez); cam.up.set(0, 1, 0); cam.lookAt(P.x + Math.cos(base) * side, P.y + look, P.z - Math.sin(base) * side);
        if (look < 0) { // close on the hands, wherever they are
          const l = root.getObjectByName('hand_l'), r = root.getObjectByName('hand_r'), m = P.clone().set(0, 0, 0), q = P.clone();
          for (const b of [l, r]) { b.updateWorldMatrix(true, false); m.add(q.setFromMatrixPosition(b.matrixWorld).multiplyScalar(0.5)); }
          cam.position.set(m.x + Math.sin(base) * dist, m.y + y, m.z + Math.cos(base) * dist); cam.lookAt(m.x, m.y + 0.02, m.z);
        }
        const old = [cam.fov]; cam.fov = (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / cam.aspect) * 180) / Math.PI; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
        a.gfx.render(null);
        const r = { tris: a.gfx.triangles, draws: a.gfx.drawCalls, at: [P.x, P.y, P.z], fov: old };
        return r;
      }, [turn, at, dist, y, look, hfov, side]);
      await snap(`${n}-${name}`);
      await page.evaluate(() => { const a = (window as any).__aural; a.gfx.scene.traverse((o: any) => { if (o.name === 'agents') { o.rotation.y = 0; o.position.set(0, 0, 0); } }); });
      return info;
    };
    console.log(n, JSON.stringify(await view('front', 0, 0.4, 6.5, 1.0, 0.93, 37)));
    if (i > 1) {
      await view('three', 0.65, 0.4, 6.5, 1.0, 0.93, 37);
      await view('backq', 2.6, 0.4, 6.5, 1.1, 0.93, 37);
      await view('bust', 0.3, 0.4, 3.6, 1.5, 1.38, 26);
      await view('hands', -0.45, 0.4, 1.7, 0.12, -1, 28);
    } else for (const [g, gun] of [[0, 'rifle'], [4, 'sniper'], [1, 'pistol']] as const) {
      if (g) {
        await page.evaluate((g) => { (window as any).__aural.lobbyHold(g); (window as any).__aural.stepFrames(1); }, g);
        await page.waitForTimeout(1200);
        await page.evaluate(() => (window as any).__aural.stepFrames(40));
      }
      await view(`hands-${gun}`, -0.45, 0.4, 1.7, 0.12, -1, 28);
      await view(`hands2-${gun}`, 0.95, 0.4, 1.7, 0.12, -1, 28);
    }
    await page.evaluate(() => { document.body.classList.remove('bare'); (window as any).__aural.stepFrames(0); });
    await page.waitForTimeout(300);
  }
  // in a match, as enemies: near, across a lane, and far
  await page.goto('./?autostart&map=piazza');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true && (window as any).__aural.texturesReady(), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: 'body > *:not(#game):not(canvas), #hud { opacity: 0 !important }' });
  const stand = (d: number, guns: number[], yaws: number[], move: number, gap: number, first = 0) => page.evaluate(([d, guns, yaws, move, gap, first]) => {
    const a = (window as any).__aural;
    a.tuning.bots.count = 4; a.sim.syncBots(); a.sim.you.godMode = true;
    const p = a.sim.player; p.pos.set(0, 0.1, 57 - d); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(Math.PI, -0.02);
    for (let i = 1; i <= 4; i++) {
      const b = a.sim.actors[i]; b.brain = null; b.godMode = true; b.look = first + i - 1;
      const one = guns[i - 1] === 1 ? 1 : 0; b.w.gun[one] = guns[i - 1]; b.w.slot = one; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = move; b.cmd.yaw = yaws[i - 1]; b.cmd.pitch = 0;
      b.s.pos.set((i - 2.5) * gap, 0.05, 57); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0); b.s.yaw = yaws[i - 1]; b.s.prevYaw = b.s.yaw;
    }
    a.stepFrames(move ? 12 : 30);
  }, [d, guns, yaws, move, gap, first] as const);
  // aiming, close by: the match's own lighter figures and guns
  for (let first = 0; first < 8; first += 2) {
    const g = [0, OWN[2], OWN[4], OWN[6]][first / 2], h = [1, OWN[3], OWN[5], OWN[7]][first / 2];
    await stand(3.4, [g, g, h, h], [1.15, 1.15, 1.15, 1.15], 0, 2.6, first - 1);
    for (const w of [2, 3]) {
      await page.evaluate((w) => {
        const a = (window as any).__aural, cam = a.gfx.camera, P = a.sim.actors[w].s.pos;
        cam.position.set(P.x - 0.85, 1.55, P.z - 1.4); cam.lookAt(P.x + 0.12, 1.34, P.z); cam.updateMatrixWorld(true); a.gfx.render(null);
      }, w);
      await snap(`aim-${NAMES[first + w - 2]}`);
    }
  }
  for (const k of [0, 4]) {
    await stand(4.6, [0, 2, 0, 4], [0.5, -0.4, 0.3, -0.6], 0, 1.3, k); await snap(`match-near-${k}`);
    await stand(12, [0, 0, 2, 4], [0.4, -0.3, 0.5, -0.5], 0, 1.5, k); await snap(`match-12m-${k}`);
    await stand(12, [0, 0, 2, 4], [1.3, -1.3, 1.1, -1.1], 1, 2, k); await snap(`match-run-${k}`);
    await stand(24, [0, 0, 2, 4], [0.4, -0.3, 0.5, -0.5], 0, 1.8, k); await snap(`match-24m-${k}`);
  }
  console.log('match', JSON.stringify(await page.evaluate(() => { const a = (window as any).__aural; return { draws: a.gfx.drawCalls, tris: a.gfx.triangles }; })));
  expect(true).toBe(true);
});
