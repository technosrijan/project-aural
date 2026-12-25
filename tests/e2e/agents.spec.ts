import { test, expect } from '@playwright/test';

const NAMES = ['Riff', 'Tiffin', 'Drizzle', 'Nilnil', 'Hustle', 'Floatie', 'Shutter', 'B4'];
const PROFILE = (agent: number) => `localStorage.setItem('aural.profile', JSON.stringify({ agent: ${agent}, xp: 5000 }))`;

test('roster: eight agents to pick, a saved pick still stands, and only yours is fetched in full before the game opens', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 852, height: 393 });
  // someone who played as the fourth of the old agents
  await page.addInitScript(PROFILE(3));
  const full: string[] = [];
  // (the service worker stores every file for offline play a little later: only what the page itself asks for counts)
  page.on('request', (r) => { const m = /agents\/(\w+)\.full\.agent/.exec(r.url()); if (m && !r.serviceWorker()) full.push(m[1]); });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.bots().agents, null, { timeout: 60000 });
  const atBoot = [...full];
  console.log('full figures before the lobby:', atBoot.join(' '));
  expect(atBoot[0]).toBe('nilnil');
  await page.locator('.lb-tabs [data-tab=agents]').click();
  await expect(page.locator('.lb-agent b')).toHaveText(NAMES);
  await expect(page.locator('.lb-agent.mine b')).toHaveText('Nilnil');
  // every one of them inside the screen, clear of the tabs, and a thumb's size, on the smallest phone too
  for (const [w, h] of [[852, 393], [667, 375], [932, 430]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    const tabs = (await page.locator('.lb-tabs').boundingBox())!;
    for (const b of await page.locator('.lb-agent').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1); expect(r.y + r.height).toBeLessThanOrEqual(h);
      expect(r.height).toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(100);
      const cut = await b.evaluate((e) => [...e.querySelectorAll('b, small')].some((t) => t.getBoundingClientRect().right > e.getBoundingClientRect().right));
      expect(cut).toBe(false);
    }
    await page.screenshot({ path: `test-results/screens/roster-${w}.png` });
  }
  await page.setViewportSize({ width: 852, height: 393 });
  await page.locator('.lb-agent[data-agent="7"]').click();
  await page.locator('.lb-agent-pick').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aural.profile')!).agent)).toBe(7);
  await expect.poll(() => new Set(full).size, { timeout: 30000 }).toBe(8);
  expect(errors).toEqual([]);
});

test('roster: a saved agent that does not exist falls back to the first', async ({ page }) => {
  await page.addInitScript(PROFILE(12));
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.locator('.lb-tabs [data-tab=agents]').click();
  await expect(page.locator('.lb-agent.mine b')).toHaveText('Riff');
});

// turned by hand in the lobby's light, close up, and in a match (pictures for review)
test('eight: all of them in the lobby with a gun, and as enemies', async ({ page }) => {
  test.setTimeout(1_500_000);
  page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
  await page.setViewportSize({ width: 852, height: 393 });
  const snap = (n: string) => page.screenshot({ path: `test-results/screens/eight-${n}.png` });
  await page.goto('./?map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.locator('.lb-tabs [data-tab=agents]').click();
  await page.addStyleTag({ content: '.bare > *:not(#game):not(canvas) { opacity: 0 !important; }' });
  // a gun that suits each
  const OWN = [0, 0, 2, 3, 8, 12, 13, 14];
  for (let i = 0; i < 8; i++) {
    const n = NAMES[i].toLowerCase();
    await page.locator(`.lb-agent[data-agent="${i}"]`).click();
    const hold = async (g: number) => {
      await page.evaluate((g) => { (window as any).__aural.lobbyHold(g); (window as any).__aural.stepFrames(1); }, g);
      await page.waitForTimeout(1200);
      await page.evaluate(() => (window as any).__aural.stepFrames(40));
    };
    await page.waitForTimeout(1500);
    await hold(OWN[i]);
    await page.evaluate(() => { const a = (window as any).__aural; a.lobbyAt(0.4); a.stepFrames(1); });
    await snap(`${n}-lobby`);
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
    await view('front', 0, 0.4, 6.5, 1.0, 0.93, 37);
    await view('backq', 2.6, 0.4, 6.5, 1.1, 0.93, 37);
    await view('bust', 0.3, 0.4, 3.6, 1.5, 1.38, 26);
    if (i < 2) { await hold(1); await view('hands-pistol', -0.45, 0.4, 1.7, 0.12, -1, 28); }
    await page.evaluate(() => { document.body.classList.remove('bare'); (window as any).__aural.stepFrames(0); });
    await page.waitForTimeout(300);
  }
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
  for (let first = 0; first < 8; first += 2) {
    await stand(3.4, [0, OWN[first], first ? OWN[first + 1] : 1, 0], [1.15, 1.15, 1.15, 1.15], 0, 2.6, first - 1);
    for (const w of [2, 3]) {
      await page.evaluate((w) => {
        const a = (window as any).__aural, cam = a.gfx.camera, P = a.sim.actors[w].s.pos;
        cam.position.set(P.x - 0.85, 1.55, P.z - 1.4); cam.lookAt(P.x + 0.12, 1.34, P.z); cam.updateMatrixWorld(true); a.gfx.render(null);
      }, w);
      await snap(`aim-${NAMES[first + w - 2].toLowerCase()}`);
    }
  }
  for (const k of [0, 4]) {
    await stand(4.6, [0, 2, 0, 4], [0.5, -0.4, 0.3, -0.6], 0, 1.3, k); await snap(`near-${k}`);
    await stand(12, [0, 0, 2, 4], [0.4, -0.3, 0.5, -0.5], 0, 1.5, k); await snap(`12m-${k}`);
    await stand(24, [0, 0, 2, 4], [0.4, -0.3, 0.5, -0.5], 0, 1.8, k); await snap(`far-${k}`);
    console.log('eight', k, JSON.stringify(await page.evaluate(() => { const a = (window as any).__aural; return { draws: a.gfx.drawCalls, tris: a.gfx.triangles }; })));
  }
});

// 25 Dec 2026, a Galaxy S20 FE: 120 Hz screen, frames of 16.7 and 25 ms mixed. The frame clock ran seconds ahead and
// jumped back, so falls played backwards (they died standing and sank) and limbs flew off
test('a kill on a phone with uneven frames: the body goes down and stays whole', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 880, height: 372 });
  await page.goto('./?autostart&map=piazza');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 3 && (window as any).__aural.bots().agents, null, { timeout: 120000 });
  const out = await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim, frames = (n: number) => { for (let i = 0; i < n; i++) a.stepFrames(1, (seed = (seed * 16807) % 2147483647) / 2147483647 < 0.5 ? 25.05 : 16.72); };
    let seed = 5;
    a.gfx.render = () => {}; // only where the limbs are matters here, and CI draws a frame a second
    const agent = (i: number) => a.agentAt(i);
    const head = (i: number) => { const o = agent(i); o.root.updateMatrixWorld(true); const e = o.model.getObjectByName('Head').matrixWorld.elements, h = o.model.getObjectByName('hand_l').matrixWorld.elements, p = o.model.getObjectByName('pelvis').matrixWorld.elements;
      return { up: e[13] - o.root.position.y, span: Math.max(Math.hypot(e[12] - p[12], e[13] - p[13], e[14] - p[14]), Math.hypot(h[12] - p[12], h[13] - p[13], h[14] - p[14])) }; };
    sim.you.godMode = true;
    const r: { up: number; standing: number; span: number }[] = [];
    for (let k = 0; k < 14; k++) {
      frames(40);
      const b = sim.actors.find((x: any) => x.index > 0 && x.alive);
      if (!b) continue;
      const f = sim.player, fw = [-Math.sin(f.yaw), -Math.cos(f.yaw)];
      b.brain = null; b.guardUntil = 0; b.s.pos.set(f.pos.x + fw[0] * 5, f.pos.y, f.pos.z + fw[1] * 5); b.s.prevPos.copy(b.s.pos);
      a.setView(f.yaw, 0); frames(20);
      const standing = head(b.index).up;
      let span = 0;
      b.hp = 0; b.alive = false; b.diedAt = sim.tick; b.respawnAt = sim.tick + 400;
      while (sim.tick - b.diedAt < 110) { frames(1); span = Math.max(span, head(b.index).span); }
      r.push({ up: head(b.index).up, standing, span });
      while (sim.tick - b.diedAt < 260) frames(1);
      b.alive = true; b.hp = 100;
    }
    return r;
  });
  console.log('FALLS', JSON.stringify(out.map((o) => [+o.standing.toFixed(2), +o.up.toFixed(2), +o.span.toFixed(2)])));
  expect(out.length).toBeGreaterThan(8);
  for (const o of out) { expect(o.standing).toBeGreaterThan(1.2); expect(o.up).toBeLessThan(0.6); expect(o.span).toBeLessThan(1.3); }
});
