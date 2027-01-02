import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Fires a pointer event the way a finger would, with its own pointerId. */
async function pointer(page: Page, type: string, id: number, x: number, y: number) {
  await page.evaluate(([type, id, x, y]) => {
    const target = type === 'pointerdown' ? document.getElementById('input-layer')! : window;
    target.dispatchEvent(new PointerEvent(type as string, {
      pointerId: id as number, pointerType: 'touch', clientX: x as number, clientY: y as number,
      bubbles: true, cancelable: true, isPrimary: id === 1,
    }));
  }, [type, id, x, y] as const);
}

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message, e.stack); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});

test('loads, shows the start screen, starts on tap', async ({ page }) => {
  test.setTimeout(240_000); // the lobby's four tabs and the match picker on CI's software GPU
  await page.goto('./');
  await expect(page.locator('.start-screen .play')).toBeVisible();
  // the map drifts behind the menu: wait for a few of its frames and the textures
  await page.waitForFunction(() => (window as any).__aural.menuFrames() > 3 && (window as any).__aural.texturesReady(), null, { timeout: 60000 });
  // the loading screen steps aside once the map and agents are in
  await page.waitForFunction(() => (window as any).__aural.bootDone(), null, { timeout: 20000 });
  await page.waitForTimeout(800);
  // alone, one person stands there, you, and needs no name plate
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lb-plate')].filter((e) => e.style.opacity !== '0').length), { timeout: 20000 }).toBe(0);
  expect(await page.evaluate(() => (window as any).__aural.onStage())).toBe(1);
  await expect(page.locator('.lb-together')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/screens/start-screen.png' });
  // the lobby's other tabs: agents, the armory's turning gun, career
  await page.locator('.lb-tabs button[data-tab=agents]').click();
  await page.locator('.lb-agent[data-agent="1"]').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/screens/lobby-agents.png' });
  await page.locator('.lb-tabs button[data-tab=career]').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/screens/lobby-career.png' });
  // the armory's turning gun is a second render pass, slow on the CI's software GPU: dispatch the taps rather than wait on input
  await page.locator('.lb-tabs button[data-tab=armory]').dispatchEvent('click');
  await page.locator('.lb-gun').nth(2).dispatchEvent('click');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/screens/lobby-armory.png' });
  await page.locator('.lb-tabs button[data-tab=play]').dispatchEvent('click');
  // Change opens the match picker
  await page.locator('.lb-change').click();
  await page.locator('.mode-card[data-kind=tdm]').click();
  await expect(page.locator('.gun-chip').first()).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/start-screen-tdm.png' });
  await expect(page.locator('canvas#game')).toHaveCount(1);
  await page.locator('.mode-card[data-kind=practice]').click();
  await page.locator('.lb-done').click();
  await page.locator('.start-screen .play').click();
  await expect(page.locator('.start-screen')).toHaveCount(0);
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5);
  const info = await page.evaluate(() => {
    const a = (window as any).__aural;
    return { ready: a.ready, frames: a.stats.totalFrames, draws: a.gfx.drawCalls, tris: a.gfx.triangles };
  });
  expect(info.ready).toBe(true);
  expect(info.frames).toBeGreaterThan(5);
  expect(info.draws).toBeGreaterThan(0);
  expect(info.draws).toBeLessThanOrEqual(100);
  expect(info.tris).toBeLessThanOrEqual(320_000);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/after-start.png' });
  expect(errors).toEqual([]);
});

test('two thumbs at once: joystick moves while the other thumb looks', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const vp = page.viewportSize()!;
  const before = await page.evaluate(() => {
    const p = (window as any).__aural.sim.player;
    return { x: p.pos.x, z: p.pos.z, yaw: p.yaw };
  });
  // left thumb down and pushed up (forward), right thumb drags right
  const jx = vp.width * 0.15, jy = vp.height * 0.7;
  const lx = vp.width * 0.6, ly = vp.height * 0.4;
  await pointer(page, 'pointerdown', 11, jx, jy);
  await pointer(page, 'pointerdown', 12, lx, ly);
  for (let i = 1; i <= 10; i++) {
    await pointer(page, 'pointermove', 11, jx, jy - i * 8);
    await pointer(page, 'pointermove', 12, lx + i * 6, ly);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(400);
  const mid = await page.evaluate(() => {
    const a = (window as any).__aural;
    return { x: a.sim.player.pos.x, z: a.sim.player.pos.z, yaw: a.sim.player.yaw, pointers: a.controls.activePointers };
  });
  expect(mid.pointers).toBe(2);
  expect(Math.hypot(mid.x - before.x, mid.z - before.z)).toBeGreaterThan(0.5);
  expect(mid.yaw).toBeLessThan(before.yaw - 0.05); // dragging right turns right
  await page.screenshot({ path: 'test-results/screens/two-thumbs.png' });
  await pointer(page, 'pointerup', 11, jx, jy - 80);
  await pointer(page, 'pointerup', 12, lx + 60, ly);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => (window as any).__aural.controls.activePointers);
  expect(after).toBe(0);
  expect(errors).toEqual([]);
});

test('lost pointerup is recovered when the last touch ends', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const vp = page.viewportSize()!;
  await pointer(page, 'pointerdown', 21, vp.width * 0.15, vp.height * 0.7);
  await pointer(page, 'pointermove', 21, vp.width * 0.15, vp.height * 0.5);
  await page.evaluate(() => window.dispatchEvent(new Event('touchend', { bubbles: true })));
  const s = await page.evaluate(() => {
    const c = (window as any).__aural.controls;
    return { pointers: c.activePointers, moveY: c.moveY };
  });
  expect(s.pointers).toBe(0);
  expect(s.moveY).toBe(0);
});

test('sprinting on the stick, a tap of fire still shoots, and the sprint comes back after', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const vp = page.viewportSize()!;
  const jx = vp.width * 0.15, jy = vp.height * 0.72;
  await pointer(page, 'pointerdown', 41, jx, jy);
  // push straight up, far past the edge: the sprint locks
  for (let i = 1; i <= 14; i++) { await pointer(page, 'pointermove', 41, jx, jy - i * 12); await page.waitForTimeout(20); }
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__aural.controls.sprint)).toBe(true);
  const mag0 = await page.evaluate(() => { const w = (window as any).__aural.sim.you.w; return w.mag[w.slot]; });
  const box = (await page.locator('.hud-fire').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  // a short tap while the thumb keeps wiggling the stick past the edge
  await pointer(page, 'pointerdown', 42, cx, cy);
  await pointer(page, 'pointermove', 41, jx + 2, jy - 170);
  await page.waitForTimeout(60);
  await pointer(page, 'pointermove', 41, jx, jy - 168);
  await pointer(page, 'pointerup', 42, cx, cy);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => { const a = (window as any).__aural; const w = a.sim.you.w; return { mag: w.mag[w.slot], sprint: a.controls.sprint }; });
  expect(r.mag).toBeLessThan(mag0);
  // the sprint comes back once the shot is out; on CI's slow software GPU that can take a few frames
  await page.waitForFunction(() => (window as any).__aural.controls.sprint === true, null, { timeout: 15000 });
  await pointer(page, 'pointerup', 41, jx, jy - 168);
  expect(errors).toEqual([]);
});

test('fire button shoots and keeps aiming while dragged', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const box = await page.locator('.hud-fire').boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width / 2, cy = box!.y + box!.height / 2;
  const yaw0 = await page.evaluate(() => (window as any).__aural.sim.player.yaw);
  await pointer(page, 'pointerdown', 31, cx, cy);
  for (let i = 1; i <= 6; i++) { await pointer(page, 'pointermove', 31, cx - i * 6, cy); await page.waitForTimeout(30); }
  await page.waitForTimeout(300);
  await pointer(page, 'pointerup', 31, cx - 36, cy);
  const r = await page.evaluate(() => ({ yaw: (window as any).__aural.sim.player.yaw }));
  expect(r.yaw).toBeGreaterThan(yaw0 + 0.02); // dragged left on the fire button: turned left
  await page.waitForTimeout(300);
  // shots fired: the rifle's magazine went down
  const mag = await page.evaluate(() => { const w = (window as any).__aural.sim.you.w; return w.mag[w.slot]; });
  expect(mag).toBeLessThan(28);
});

test('tuning survives a reload and round-trips as JSON', async ({ page }) => {
  await page.goto('./?autostart');
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.tuning.look.sensitivity = 31.5;
    localStorage.setItem('aural.tuning.v1', JSON.stringify(a.tuning));
  });
  await page.reload();
  const s = await page.evaluate(() => (window as any).__aural.tuning.look.sensitivity);
  expect(s).toBe(31.5);
});

test('sprint lock: push past the top of the stick, release, and keep sprinting', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  // a clear run north inside the spawn (the spawn's own wall stands right in front of the spawn point)
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.player;
    p.pos.set(-8, 0.05, 44.5); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    a.setView(0, 0);
  });
  const vp = page.viewportSize()!;
  const R = await page.evaluate(() => {
    const a = (window as any).__aural;
    return a.hud.joystick().r;
  });
  const pull = await page.evaluate(() => (window as any).__aural.tuning.joystick.sprintPull);
  const jx = vp.width * 0.15, jy = vp.height * 0.8;
  await pointer(page, 'pointerdown', 21, jx, jy);
  const reach = R * (1 + pull) + 6;
  for (let i = 1; i <= 12; i++) { await pointer(page, 'pointermove', 21, jx, jy - (reach * i) / 12); await page.waitForTimeout(16); }
  expect(await page.evaluate(() => (window as any).__aural.controls.sprint)).toBe(true);
  await pointer(page, 'pointerup', 21, jx, jy - reach);
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => {
    const a = (window as any).__aural;
    return { sprint: a.controls.sprint, sprinting: a.sim.player.sprinting, speed: Math.hypot(a.sim.player.vel.x, a.sim.player.vel.z) };
  });
  expect(st.sprint).toBe(true);
  expect(st.sprinting).toBe(true);
  expect(st.speed).toBeGreaterThan(6.5);
  await page.screenshot({ path: 'test-results/screens/gun-sprint.png' });
  // touching the stick again hands control back
  await pointer(page, 'pointerdown', 22, jx, jy);
  expect(await page.evaluate(() => (window as any).__aural.controls.sprint)).toBe(false);
  await pointer(page, 'pointerup', 22, jx, jy);
  expect(errors).toEqual([]);
});

test('gun gallery: every gun at the hip, firing and aimed (screenshots for review)', async ({ page }) => {
  // every gun at the hip, firing and aimed; the first five also reload (a slow CI GPU)
  test.setTimeout(600_000);
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const count = await page.evaluate(() => (window as any).__aural.sim.defs.length);
  for (let g = 0; g < count; g++) {
    await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you;
      a.controls.ads = false; a.controls.fireHeld = false;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, g);
    // gun files arrive on demand
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/screens/gallery-${g}-hip.png` });
    await page.evaluate(() => { (window as any).__aural.controls.fireHeld = true; });
    await page.waitForTimeout(g >= 3 ? 330 : 120);
    await page.screenshot({ path: `test-results/screens/gallery-${g}-fire.png` });
    await page.evaluate(() => { const a = (window as any).__aural; a.controls.fireHeld = false; a.controls.ads = true; });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/screens/gallery-${g}-ads.png` });
    // reload: the support hand takes the magazine out, then brings the new one up
    if (g >= 5) continue;
    // a bolt gun refuses to reload until its bolt is back, so keep asking
    await page.evaluate(() => { (window as any).__aural.controls.ads = false; });
    await page.waitForFunction(() => { const a = (window as any).__aural; if (a.sim.you.w.reloadT > 0) return true; a.controls.onAction('reload'); return false; }, null, { timeout: 10000, polling: 200 });
    for (const [tag, left] of [['out', 0.72], ['in', 0.45]] as const) {
      await page.waitForFunction((left) => { const w = (window as any).__aural.sim.you.w; return w.reloadT > 0 && w.reloadT / w.reloadTotal < left; }, left, { timeout: 45000 });
      await page.screenshot({ path: `test-results/screens/gallery-${g}-reload-${tag}.png` });
    }
    await page.waitForFunction(() => (window as any).__aural.sim.you.w.reloadT === 0, null, { timeout: 30000 });
  }
  expect(errors).toEqual([]);
});

test('gun poses: hip, firing, aiming (screenshots for review)', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/gun-hip.png' });
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = true; });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/screens/gun-firing.png' });
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = false; (window as any).__aural.controls.ads = true; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/screens/gun-ads.png' });
  const draws = await page.evaluate(() => (window as any).__aural.gfx.drawCalls);
  expect(draws).toBeLessThanOrEqual(100);
  expect(errors).toEqual([]);
});

test('layout editor: select, drag, undo, resize, save across layouts and reloads', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5);
  await page.evaluate(() => (window as any).__aural.hud.setEditing(true));
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'test-results/screens/editor-all.png' });

  const box = (await page.locator('.hud-fire').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const x0 = await page.evaluate(() => (window as any).__aural.tuning.hud.fire.x);
  // tap selects
  await pointer(page, 'pointerdown', 41, cx, cy);
  await pointer(page, 'pointerup', 41, cx, cy);
  await expect(page.locator('.hud-fire.selected')).toHaveCount(1);
  await expect(page.locator('.hud-card h3')).toContainText('Fire (right)');
  await page.screenshot({ path: 'test-results/screens/editor-selected.png' });
  // drag moves
  await pointer(page, 'pointerdown', 42, cx, cy);
  for (let i = 1; i <= 5; i++) await pointer(page, 'pointermove', 42, cx - i * 16, cy);
  await pointer(page, 'pointerup', 42, cx - 80, cy);
  const x1 = await page.evaluate(() => (window as any).__aural.tuning.hud.fire.x);
  expect(x1).toBeLessThan(x0 - 0.05);
  // undo puts it back
  await page.locator('.hud-editbar [data-a="undo"]').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.x)).toBeCloseTo(x0, 5);
  // size slider
  await page.locator('.hud-card input[data-k="size"]').evaluate((el: HTMLInputElement) => {
    el.value = '2.2'; el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.size)).toBeCloseTo(2.2, 5);

  // layout 2 starts from the default; layout 1 keeps the edit
  await page.locator('.hud-editbar [data-a="slot"][data-i="1"]').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.size)).toBeCloseTo(1.5, 5);
  await page.locator('.hud-editbar [data-a="slot"][data-i="0"]').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.size)).toBeCloseTo(2.2, 5);

  // share code round trip
  const code = await page.evaluate(() => (window as any).__aural.hud.exportCode());
  expect(code).toMatch(/^AURAL1:/);
  await page.selectOption('.hud-editbar select', 'preset:2');
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.size)).toBeCloseTo(1.6, 5);
  expect(await page.evaluate((c) => (window as any).__aural.hud.importCode(c), code)).toBe('');
  expect(await page.evaluate(() => (window as any).__aural.tuning.hud.fire.size)).toBeCloseTo(2.2, 5);
  expect(await page.evaluate(() => (window as any).__aural.hud.importCode('hello'))).not.toBe('');

  await page.locator('.hud-editbar [data-a="done"]').click();
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.ready);
  const after = await page.evaluate(() => {
    const t = (window as any).__aural.tuning;
    return { size: t.hud.fire.size, slot: t.hudSlots[0]?.items.fire.size };
  });
  expect(after.size).toBeCloseTo(2.2, 5);
  expect(after.slot).toBeCloseTo(2.2, 5);
  expect(errors).toEqual([]);
});

test('presets: screenshots of each, all controls on screen', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5);
  for (const [i, name] of [[0, '4f'], [1, '3f'], [2, '2t']] as const) {
    await page.evaluate(() => (window as any).__aural.hud.setEditing(true));
    await page.selectOption('.hud-editbar select', `preset:${i}`);
    await page.locator('.hud-editbar [data-a="done"]').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/screens/preset-${name}.png` });
    const vp = page.viewportSize()!;
    const boxes = await page.locator('.hud-btn').evaluateAll((els) => els
      .filter((e) => (e as HTMLElement).style.display !== 'none')
      .map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    for (const b of boxes) {
      expect(b.l).toBeGreaterThan(-4); expect(b.t).toBeGreaterThan(-4);
      expect(b.r).toBeLessThan(vp.width + 4); expect(b.b).toBeLessThan(vp.height + 4);
    }
  }
});

test('fixed joystick: starts only on its home and reads from the centre', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5);
  const home = await page.evaluate(() => {
    const a = (window as any).__aural;
    a.tuning.hudOpts.joystickMode = 'fixed';
    a.hud.layout();
    return a.hud.joystick();
  });
  // far from home: not the stick
  await pointer(page, 'pointerdown', 51, 300, 150);
  expect(await page.evaluate(() => (window as any).__aural.controls.moveY)).toBe(0);
  await pointer(page, 'pointerup', 51, 300, 150);
  // on the upper part of the stick: moves forward at once
  await pointer(page, 'pointerdown', 52, home.x, home.y - home.r * 0.8);
  const m = await page.evaluate(() => (window as any).__aural.controls.moveY);
  expect(m).toBeGreaterThan(0.5);
  await pointer(page, 'pointerup', 52, home.x, home.y - home.r * 0.8);
});

// Time is stepped by hand here, a sixtieth of a second at a time, so the pictures show what a phone at full speed
// shows even though CI draws a few frames a second.
for (const only of [0, 1, 2]) test(`kill moment: ${['a body shot', 'a headshot', 'the third of a streak'][only]}, frame by frame (pictures for review)`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => {
    const w = window as any, raf = window.requestAnimationFrame.bind(window), real = performance.now.bind(performance);
    let q: FrameRequestCallback[] = [], hand = 0;
    window.requestAnimationFrame = (f) => (hand ? (q.push(f), 1) : raf(f));
    performance.now = () => hand || real();
    w.__byHand = () => { hand = real(); };
    w.__step = (ms: number) => {
      hand += ms;
      for (const a of document.getAnimations()) { const k = a as any; if (k.__t === undefined) { k.__t = hand - ms; a.pause(); } a.currentTime = hand - k.__t; const end = a.effect?.getComputedTiming().endTime as number; if (hand - k.__t >= end) a.finish(); }
      const run = q; q = []; for (const f of run) f(hand);
    };
  });
  await page.goto('./?autostart=match&mode=tdm&size=4&map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 60000 });
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim, p = sim.player;
    sim.you.godMode = true; a.sim.match.rules.respawnS = 60;
    p.pos.set(0, 0.1, 18); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(0, 0);
    sim.actors.forEach((b: any, i: number) => { if (b === sim.you) return; b.brain = null; b.cmd.buttons = 0; b.cmd.moveX = b.cmd.moveY = 0; b.s.vel.set(0, 0, 0); b.s.pos.set(30, 0.1, 30 + i); b.s.prevPos.copy(b.s.pos); });
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => (window as any).__byHand());
  await page.waitForTimeout(400);
  const kills = [['body', false], ['head', true], ['third', true]] as const;
  for (let k = 0; k <= only; k++) {
    const [name, head] = kills[k];
    const down = await page.evaluate(([k, head]) => {
      const w = window as any, a = w.__aural, sim = a.sim, foe = sim.actors.filter((b: any) => b.squad !== sim.you.squad)[k as number], eyeY = sim.player.pos.y + 1.6;
      const z = 18 - 7.5, x = 0.25;
      foe.s.pos.set(x, 0.1, z); foe.s.prevPos.copy(foe.s.pos); foe.s.vel.set(0, 0, 0); foe.s.yaw = foe.s.prevYaw = foe.cmd.yaw = Math.PI - 0.35; foe.hp = 20; foe.guardUntil = 0;
      sim.you.w.mag[0] = 25;
      const aim = () => a.setView(Math.atan2(-(x - sim.player.pos.x), -(z - sim.player.pos.z)), Math.atan2((head ? 1.6 : 1.22) - eyeY, 7.5));
      for (let i = 0; i < 40; i++) { aim(); w.__step(1000 / 60); }
      aim(); a.controls.fireHeld = true;
      let n = 0; while (foe.alive && n++ < 12) w.__step(1000 / 60);
      a.controls.fireHeld = false;
      return { alive: foe.alive, frames: n };
    }, [k, head] as const);
    console.log('KILL', name, JSON.stringify(down));
    expect(down.alive).toBe(false);
    // one kill's pictures to a page: the test browser runs out of memory on all three
    let at = 0;
    for (const f of k === only ? [0, 2, 4, 6, 8, 11, 15, 21, 30, 48] : [30]) {
      await page.evaluate((n) => { for (let i = 0; i < n; i++) (window as any).__step(1000 / 60); }, f - at); at = f;
      if (k === only) await page.screenshot({ path: `test-results/screens/kill-${name}-${String(f).padStart(2, '0')}.png` });
    }
  }
  expect(errors).toEqual([]);
});

test('falls: shot from the front, both sides and behind, each goes down its own way (screenshots for review)', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 30000 });
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.tuning.bots.count = 4; a.tuning.bots.respawnS = 60; a.sim.syncBots(); a.sim.you.godMode = true;
    const p = a.sim.player;
    p.pos.set(0, 0.1, 52); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    a.setView(Math.PI, -0.16);
    for (let i = 1; i <= 4; i++) {
      const b = a.sim.actors[i];
      b.brain = null; b.godMode = false; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; b.cmd.pitch = 0; b.cmd.yaw = i === 4 ? Math.PI : 0;
      b.s.pos.set(-3.3 + (i - 1) * 2.2, 0.1, 57.5); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0); b.s.yaw = b.cmd.yaw; b.s.prevYaw = b.s.yaw;
    }
  });
  await page.waitForTimeout(900);
  const down = await page.evaluate(() => {
    const a = (window as any).__aural, s = a.sim.actors;
    // by: the front (you), their left, their right, and behind (it looks away from you)
    [[1, 0], [2, 1], [3, 4], [4, 0]].forEach(([v, by]) => { s[v].lastHitBy = by; });
    for (const v of [1, 2, 3, 4]) a.sim.kill(s[v], s[0], false);
    return a.sim.tick;
  });
  for (const [n, t] of [['a', 12], ['b', 24], ['c', 75]] as const) {
    await page.waitForFunction((k) => (window as any).__aural.sim.tick >= k, down + t);
    await page.screenshot({ path: `test-results/screens/falls-${n}.png` });
  }
  expect(errors).toEqual([]);
});

test('agents: four at a time, up close, standing, moving and aiming (screenshots for review)', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 30000 });
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.tuning.bots.count = 4;
    a.sim.syncBots();
    a.sim.you.godMode = true;
    const p = a.sim.player;
    p.pos.set(0, 0.1, 53); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    a.setView(Math.PI, -0.05);
    for (let i = 1; i <= 4; i++) {
      const b = a.sim.actors[i];
      b.brain = null; b.godMode = true;
      b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; b.cmd.yaw = (i - 2.5) * 0.25; b.cmd.pitch = 0;
      b.s.pos.set(-2.7 + (i - 1) * 1.8, 0.1, 57.5); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      b.s.yaw = b.cmd.yaw; b.s.prevYaw = b.s.yaw;
    }
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/screens/agents-lineup.png' });
  // two strafe, one runs at you, one looks up
  await page.evaluate(() => {
    const a = (window as any).__aural, s = a.sim.actors;
    s[1].cmd.moveX = 1; s[2].cmd.moveX = -1; s[3].cmd.moveY = 1; s[4].cmd.pitch = 0.6;
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: 'test-results/screens/agents-moving.png' });
  // close up with nothing in the way: running across, running off, readying a smoke, and crouched
  await page.addStyleTag({ content: 'body > *:not(#game):not(canvas) { opacity: 0 !important; }' });
  for (const [k, name] of [[0, 'run'], [1, 'smoke']] as const) {
    await page.evaluate((k) => {
      const a = (window as any).__aural, sim = a.sim;
      sim.player.pos.set(0, 0.1, 53.2); sim.player.prevPos.copy(sim.player.pos); a.setView(Math.PI, -0.06);
      for (let i = 1; i <= 4; i++) {
        const b = sim.actors[i], turn = k ? 0.35 * (2.5 - i) * 0.6 : i % 2 ? 1.25 : -1.25;
        b.cmd.moveX = 0; b.cmd.moveY = k ? 0 : 1; b.cmd.pitch = 0; b.cmd.yaw = b.s.yaw = b.s.prevYaw = turn;
        b.s.pos.set(-2.4 + (i - 1) * 1.6 + (k ? 0 : i % 2 ? 1.2 : -1.2), 0.1, 56.4 + (k ? 0 : (i - 1) * 0.35)); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
        b.abilityOut = k === 1;
      }
    }, k);
    await page.waitForTimeout(k ? 900 : 420);
    await page.screenshot({ path: `test-results/screens/agents-${name}.png` });
  }
  const info = await page.evaluate(() => { const a = (window as any).__aural; return { draws: a.gfx.drawCalls, tris: a.gfx.triangles }; });
  console.log('agents view', JSON.stringify(info));
  expect(info.draws).toBeLessThanOrEqual(100);
  expect(errors).toEqual([]);
});

// how they move, frame by frame at an even pace (the frames are stepped by hand, so a slow machine shows the same motion)
test('gaits: agents walk, run, sprint, crouch, strafe and turn, as strips of frames (pictures for review)', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 760, height: 300 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 30000 });
  await page.addStyleTag({ content: 'body > *:not(#game):not(canvas) { opacity: 0 !important; }' });
  // buttons, the way they push, which way they face (0 toward you, 1 across)
  const moves: [string, number, number, number, number][] = [['walk', 2, 0, 1, 1], ['run', 0, 0, 1, 1], ['sprint', 16, 0, 1, 1], ['crouch', 512, 0, 1, 1], ['strafe', 0, 1, 0, 0], ['back', 0, 0, -1, 1], ['turn', 0, 0, 0, 0]];
  for (const [name, buttons, mx, my, across] of moves) {
    await page.evaluate(([buttons, mx, my, across]) => {
      const a = (window as any).__aural, sim = a.sim;
      a.tuning.bots.count = 4; sim.syncBots(); sim.you.godMode = true; a.tuning.feel.viewmodel = false;
      sim.player.pos.set(0, 0.1, 53.2); sim.player.prevPos.copy(sim.player.pos); sim.player.vel.set(0, 0, 0); a.setView(Math.PI, -0.09);
      for (let i = 1; i <= 4; i++) {
        const b = sim.actors[i];
        b.brain = null; b.godMode = true;
        // across: they face the way they go, to your left; otherwise they face you
        b.cmd.buttons = buttons; b.cmd.moveX = mx; b.cmd.moveY = my; b.cmd.pitch = 0; b.cmd.yaw = b.s.yaw = b.s.prevYaw = across ? -Math.PI / 2 : 0;
        const back = (buttons === 512 ? 0.5 : buttons === 2 ? 0.8 : buttons === 16 ? 2.6 : 2.2) * (across ? my : -mx);
        b.s.pos.set(2.7 - (i - 1) * 1.8 - (across || mx ? back * (across ? 1 : -1) : 0), 0.1, 57.6); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      }
      a.stepFrames(9, 66.667);
    }, [buttons, mx, my, across] as const);
    for (let f = 0; f < 6; f++) {
      await page.evaluate((turn) => {
        const a = (window as any).__aural;
        if (turn) for (let i = 1; i <= 4; i++) a.sim.actors[i].cmd.yaw += 0.35;
        a.stepFrames(1, 66.667);
      }, name === 'turn');
      await page.screenshot({ path: `test-results/screens/gait-${name}-${f}.png` });
    }
  }
  expect(errors).toEqual([]);
});

// the lobby: every agent at rest with a gun in both hands, whole and close
test('carry: every agent in the lobby holds the gun you start with (pictures for review)', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.locator('.lb-tabs [data-tab=agents]').click();
  for (let i = 0; i < 8; i++) {
    await page.locator(`.lb-agent[data-agent="${i}"]`).click();
    await page.waitForTimeout(900);
    // moments out of each one's own round of moves
    for (const [k, at] of [0.5, 4.2, 8.4].entries()) {
      await page.evaluate((at) => { const a = (window as any).__aural; a.stepFrames(1); a.lobbyAt(at); a.stepFrames(1); }, at);
      await page.screenshot({ path: `test-results/screens/carry-${i}-${k}.png` });
    }
    await page.evaluate(() => (window as any).__aural.stepFrames(0));
  }
  expect(errors).toEqual([]);
});

test('holding: every agent in a match with every gun, from both sides (pictures for review)', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 30000 });
  await page.addStyleTag({ content: 'body > *:not(#game), #hud { opacity: 0 !important }' });
  const line = (guns: number[], yaw: number, how: { crouch?: number; move?: number; reload?: number }, first = 0) => page.evaluate(([guns, yaw, how, first]) => {
    const a = (window as any).__aural;
    a.tuning.bots.count = 4; a.sim.syncBots(); a.sim.you.godMode = true;
    const p = a.sim.player; p.pos.set(0, 0.1, 53); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(Math.PI, -0.08);
    for (let i = 1; i <= 4; i++) {
      const b = a.sim.actors[i]; b.brain = null; b.godMode = true; b.look = first + i - 1;
      b.w.gun[0] = guns[i - 1]; b.w.slot = 0; b.w.reloadT = how.reload ? 1 : 0; b.w.reloadTotal = how.reload ? 2 : 0;
      b.cmd.buttons = how.crouch ? 512 : 0; b.cmd.moveX = 0; b.cmd.moveY = how.move ?? 0; b.cmd.yaw = yaw; b.cmd.pitch = 0;
      b.s.pos.set((i - 2.5) * 1.15, 0.05, 55.9); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0); b.s.crouch = how.crouch ?? 0; b.s.yaw = yaw;
    }
    a.stepFrames(how.move ? 10 : 30);
  }, [guns, yaw, how, first] as const);
  const shot = (n: string) => page.screenshot({ path: `test-results/screens/hold-${n}.png` });
  // four guns and four agents at a time, turn about
  for (let g = 0; g < 16; g += 4) for (const [side, yaw] of [['left', 0.9], ['right', -0.9]] as const) {
    await line([g, g + 1, g + 2, (g + 3) % 15], yaw, {}, (g / 4) % 2 ? 4 : 0);
    await shot(`${String(g).padStart(2, '0')}-${side}`);
  }
  for (const k of [0, 4]) {
    await line([0, 0, 0, 0], 0, {}, k); await shot(`front-${k}`);
    await line([0, 0, 0, 0], Math.PI, {}, k); await shot(`back-${k}`);
  }
  await line([0, 1, 4, 14], 0.6, { crouch: 1 }); await shot('crouch');
  await line([0, 1, 4, 14], 0.6, { move: 1 }); await shot('run');
  await line([0, 1, 4, 14], 0.6, { reload: 1 }); await shot('reload');
  expect(errors).toEqual([]);
});

test('armory gun: whichever gun was up before, the next one is whole and in the middle all the way round', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.locator('.lb-tabs button[data-tab=armory]').dispatchEvent('click');
  await page.waitForFunction(() => (window as any).__aural.shopGun.gun >= 0, null, { timeout: 30000 });
  // it goes through the antialiased picture: one more resolve than the lobby's own
  expect(await page.evaluate(() => { const { shopGun: g, gfx } = (window as any).__aural, n = gfx.resolves; g.render({ x: 300, y: 60, w: 600, h: 500 }, 0); return gfx.resolves - n; })).toBe(1);
  const out = await page.evaluate(async () => {
    const a = (window as any).__aural, g = a.shopGun, real = a.gfx.inset, res: { gun: number; far: number; off: number }[] = [];
    // the numbers are what is asked for here, not the pictures
    a.gfx.inset = () => undefined;
    const view = document.querySelector('.lb-gun-view')!.getBoundingClientRect(), r = { x: 0, y: 0, w: view.width, h: view.height };
    for (let gun = 0; gun < 15; gun++) {
      // the last gun is a good way round when this one is picked
      g.t = 2.5; g.render(r, 0);
      g.show(gun, 0);
      while (g.gun !== gun) await new Promise((ok) => setTimeout(ok, 20));
      let far = 0, off = 0;
      for (let t = 0; t < 14; t += 0.7) {
        g.t = t; g.render(r, 0);
        g.scene.updateMatrixWorld(true); g.camera.updateMatrixWorld(true);
        const lo = [9, 9], hi = [-9, -9];
        g.holder.traverse((o: any) => {
          if (!o.isMesh) return;
          const at = o.geometry.getAttribute('position'), v = o.position.clone();
          for (let i = 0; i < at.count; i += 3) {
            v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).project(g.camera);
            far = Math.max(far, Math.hypot(v.x, v.y));
            lo[0] = Math.min(lo[0], v.x); hi[0] = Math.max(hi[0], v.x); lo[1] = Math.min(lo[1], v.y); hi[1] = Math.max(hi[1], v.y);
          }
        });
        off = Math.max(off, Math.abs(lo[0] + hi[0]) / 2, Math.abs(lo[1] + hi[1]) / 2);
      }
      res.push({ gun, far: +far.toFixed(3), off: +off.toFixed(3) });
    }
    a.gfx.inset = real;
    return res;
  });
  console.log('armory', JSON.stringify(out));
  expect(out.length).toBe(15);
  for (const o of out) {
    expect(o.far, `gun ${o.gun} leaves the glow`).toBeLessThan(0.82);
    expect(o.far, `gun ${o.gun} is small`).toBeGreaterThan(0.6);
    expect(o.off, `gun ${o.gun} is off to a side`).toBeLessThan(0.16);
  }
  await page.locator('.lb-gun[data-gun="5"]').dispatchEvent('click');
  await page.waitForTimeout(2500);
  await page.locator('.lb-gun[data-gun="1"]').dispatchEvent('click');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/armory-switched.png' });
});

test('lobby gun: Show in lobby gives your agent that gun, and it stays', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  const start = await page.evaluate(() => (window as any).__aural.lobbyGun());
  await page.locator('.lb-tabs button[data-tab=armory]').dispatchEvent('click');
  // the gun it holds already is marked, and the button on another gun offers it
  await expect(page.locator('.lb-gun.held')).toHaveAttribute('data-gun', String(start));
  await page.locator('.lb-gun[data-gun="12"]').dispatchEvent('click');
  const button = page.locator('.lb-gun-show');
  await expect(button).toHaveText('Show in lobby');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/screens/lobby-gun-offer.png' });
  // a finish first: the lobby shows the gun with it
  await page.locator('.lb-fin').nth(1).dispatchEvent('click');
  await button.dispatchEvent('click');
  await expect(button).toHaveText('In your lobby');
  await expect(page.locator('.lb-gun.held')).toHaveAttribute('data-gun', '12');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/screens/lobby-gun-held.png' });
  // nothing covers the button, and it's a thumb's size
  const box = (await button.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(38);
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.lb-gun-show'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
  // the match still starts with the gun you had
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aural.menu') ?? '{}').primary ?? 0)).toBe(start);
  await page.locator('.lb-tabs button[data-tab=play]').dispatchEvent('click');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/lobby-gun-stage.png' });
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  expect(await page.evaluate(() => (window as any).__aural.lobbyGun())).toBe(12);
  expect(errors).toEqual([]);
});

test('armful: every gun in both builds\' hands in the lobby (pictures for review)', async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.locator('.lb-tabs [data-tab=agents]').click();
  const clip = { x: 236, y: 20, width: 380, height: 373 };
  // one agent of each build: the others' hands are the same
  for (const i of [0, 1]) {
    await page.locator(`.lb-agent[data-agent="${i}"]`).click();
    await page.waitForTimeout(700);
    for (let g = 0; g < 15; g++) {
      const pistol = [1, 5, 6, 7].includes(g);
      await page.evaluate((g) => { const a = (window as any).__aural; a.lobbyHold(g); a.stepFrames(1); }, g);
      await page.waitForTimeout(250);
      for (const at of pistol ? [0.5, 4.4, 10.6] : [0.5]) {
        await page.evaluate((at) => { const a = (window as any).__aural; a.stepFrames(1); a.lobbyAt(at); a.stepFrames(1); }, at);
        await page.screenshot({ path: `test-results/screens/armful-${i}-${String(g).padStart(2, '0')}-${at}.png`, clip });
      }
    }
    await page.evaluate(() => (window as any).__aural.stepFrames(0));
  }
  expect(errors).toEqual([]);
});

/** What a match may leave on screen, and must not once you're back in the lobby. */
async function leftBehind(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const c of ['dead', 'dead-card', 'scoped', 'sighted', 'picking', 'deck-open', 'shop-open', 'in-match', 'over-open', 'board-open', 'hud-editing']) if (document.body.classList.contains(c)) out.push('body.' + c);
    const shown = (e: HTMLElement) => { const r = e.getBoundingClientRect(), v = (e as any).checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true; return v && r.width > 1 && r.height > 1; };
    for (const q of ['.mu-pick', '.mu-deck', '.m-board', '.m-over', '.m-shop', '.m-act', '.m-banner', '.m-obj', '.m-veil', '.m-smokes', '.intro', '.c-scope', '.c-death', '.c-feed-row', '.c-callout', '.c-notice', '.c-marker', '.c-reload', '.joy-base', '.sprint-badge', '.settings', '.radar', '#hud'])
      for (const e of document.querySelectorAll<HTMLElement>(q)) if (shown(e)) { out.push(q); break; }
    // alone, nobody's name stands on the stage, not even for the lobby's first moment
    for (const e of document.querySelectorAll<HTMLElement>('.lb-plate')) if (shown(e) && +getComputedStyle(e).opacity > 0) out.push('a name plate');
    // nothing lies over the lobby anywhere
    for (let i = 1; i < 14; i++) for (let j = 1; j < 8; j++) {
      const e = document.elementFromPoint((innerWidth * i) / 14, (innerHeight * j) / 8);
      if (e && !e.closest('.lobby') && e.tagName !== 'CANVAS' && e !== document.body && e !== document.documentElement) out.push(`over the lobby: ${e.className || e.tagName}`);
    }
    return [...new Set(out)];
  });
}
/** Lobby, pick a mode, Play; then straight into the live part. */
async function playMode(page: Page, kind: string, live = true): Promise<void> {
  await page.locator('.lb-change').dispatchEvent('click');
  await page.locator(`.mode-card[data-kind=${kind}]`).dispatchEvent('click');
  await page.locator('.lb-done').dispatchEvent('click');
  await page.locator('.start-btn.play').dispatchEvent('click');
  await page.waitForFunction((k) => (window as any).__aural.sim.match?.kind === k && !document.querySelector('.lobby'), kind, { timeout: 20_000 });
  if (live) {
    await page.evaluate(() => { const s = (window as any).__aural.sim; if (s.match.phase === 0) s.match.phaseEnd = s.tick + 1; });
    await page.waitForFunction(() => (window as any).__aural.sim.match.phase === 1, null, { timeout: 20_000 });
  }
}
/** You go down: a fall out of the map, which counts in every mode. */
async function die(page: Page): Promise<void> {
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.player.pos.y = -30; });
  await page.waitForFunction(() => !(window as any).__aural.sim.you.alive && document.body.classList.contains('dead'), null, { timeout: 10_000 });
}
/** Settings, Leave this match, Leave: the way a player goes. */
async function leaveMatch(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  await page.locator('.st-leave').dispatchEvent('click');
  await page.locator('.st-modal [data-a=yes]').dispatchEvent('click');
  await expect(page.locator('.lobby')).toHaveCount(1);
  await page.waitForTimeout(400);
}

for (const kind of ['tdm', 'ffa', 'ladder', 'strike', 'retake', 'duel']) {
  test(`leaving dead: ${kind} leaves nothing on the lobby, and the next match starts clean`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 852, height: 393 });
    await page.goto('./');
    await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
    await playMode(page, kind);
    await die(page);
    if (kind === 'tdm' || kind === 'ffa') await expect(page.locator('.mu-pick')).toBeVisible();
    // pick a gun on the way out: it must not reach the next match
    if (kind === 'tdm') await page.locator('.mu-gun').nth(5).dispatchEvent('pointerdown');
    await leaveMatch(page);
    await page.screenshot({ path: `test-results/screens/left-dead-${kind}.png` });
    expect(await leftBehind(page)).toEqual([]);
    // straight into the next one
    await playMode(page, kind, false);
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => { const a = (window as any).__aural; return { alive: a.sim.you.alive, dead: document.body.className, picker: document.querySelector('.mu-pick')!.classList.contains('on'), feed: document.querySelectorAll('.c-feed-row:not(.gone):not(.old)').length, over: document.querySelector('.m-over')!.classList.contains('on'), low: a.gfx.lowHealth }; });
    expect(s).toMatchObject({ alive: true, picker: false, over: false });
    expect(s.dead).not.toMatch(/dead|picking|scoped|over-open|board-open/);
    expect(s.low).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });
}

test('leaving any other way: aiming, buying, picking a loadout, the scoreboard, the result', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  const ways: [string, string, boolean, () => Promise<void>][] = [
    ['alive, scoped, stick and fire held, hurt, a reload under way', 'tdm', true, async () => {
      await page.evaluate(() => { const a = (window as any).__aural; a.sim.you.godMode = true; a.sim.you.hp = 12; a.sim.you.w.gun[0] = 4; a.controls.ads = true; a.controls.crouch = true; });
      await page.waitForFunction(() => document.body.classList.contains('scoped') || document.body.classList.contains('sighted'), null, { timeout: 40_000 });
      await page.evaluate(() => { (window as any).__aural.controls.fireHeld = true; });
    }],
    ['the shop open in the buy phase', 'strike', false, async () => { await page.evaluate(() => (window as any).__aural.matchHud.setShop(true)); await expect(page.locator('.m-shop')).toBeVisible(); }],
    ['picking a loadout', 'retake', false, async () => { await expect(page.locator('.mu-deck')).toBeVisible({ timeout: 15_000 }); }],
    ['the scoreboard up', 'ffa', true, async () => { await page.evaluate(() => (window as any).__aural.matchHud.onBoard()); await expect(page.locator('.m-board')).toBeVisible(); }],
    ['the act button held', 'strike', true, async () => { await page.evaluate(() => { const m = (window as any).__aural.matchHud; m.setAct(1, 0.4); m.actHeld = true; }); }],
  ];
  for (const [what, kind, live, act] of ways) {
    await playMode(page, kind, live);
    await act();
    await leaveMatch(page);
    expect(await leftBehind(page), what).toEqual([]);
    expect(await page.evaluate(() => { const a = (window as any).__aural, c = a.controls; return c.ads || c.fireHeld || c.crouch || a.matchHud.actHeld || a.gfx.lowHealth > 0 || a.gfx.hurt > 0; }), what + ': something still held').toBe(false);
  }
  // the result screen's own Menu button
  await playMode(page, 'tdm');
  await page.evaluate(() => { const s = (window as any).__aural.sim; s.match.phaseEnd = s.tick + 1; });
  await expect(page.locator('.m-over')).toBeVisible({ timeout: 20_000 });
  await page.locator('.m-over [data-a=menu]').dispatchEvent('click');
  await page.waitForTimeout(400);
  expect(await leftBehind(page), 'the result').toEqual([]);
  expect(errors).toEqual([]);
});

test('fight: 5 bots in view stay in budget, and you can kill one', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  // five bots standing still in the range, between you and the dummies
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.tuning.bots.count = 5;
    a.sim.syncBots();
    a.sim.you.godMode = true;
    const p = a.sim.player;
    p.pos.set(0, 0.1, 53); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    a.setView(Math.PI, 0);
    for (let i = 1; i <= 5; i++) {
      const b = a.sim.actors[i];
      b.brain = null;
      b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; b.cmd.yaw = 0; b.cmd.pitch = 0;
      b.s.pos.set(-5 + (i - 1) * 2.5, 0.1, 60 + (i % 2) * 2); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      b.s.yaw = 0; b.s.prevYaw = 0;
    }
  });
  await page.waitForTimeout(800);
  const view = await page.evaluate(() => {
    const a = (window as any).__aural;
    return { draws: a.gfx.drawCalls, tris: a.gfx.triangles, ...a.combat() };
  });
  await page.screenshot({ path: 'test-results/screens/fight-5-bots.png' });
  expect(view.botsInView).toBe(5);
  expect(view.draws).toBeLessThanOrEqual(100);
  expect(view.tris).toBeLessThanOrEqual(320_000);

  // aim at the middle bot's head and fire until it drops
  await page.evaluate(() => {
    const a = (window as any).__aural;
    const p = a.sim.player, b = a.sim.actors[3];
    const dx = b.s.pos.x - p.pos.x, dy = b.s.pos.y + 1.6 - (p.pos.y + 1.6), dz = b.s.pos.z - p.pos.z;
    a.setView(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    a.controls.fireHeld = true;
  });
  await page.waitForFunction(() => (window as any).__aural.sim.you.kills > 0, null, { timeout: 5000 });
  await page.waitForTimeout(60);
  await page.screenshot({ path: 'test-results/screens/fight-kill.png' });
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = false; });
  const after = await page.evaluate(() => (window as any).__aural.combat());
  expect(after.kills).toBeGreaterThan(0);
  expect(after.hits).toBeGreaterThan(0);
  // reload by button, then swap to the pistol
  await page.evaluate(() => (window as any).__aural.controls.onAction('reload'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/fight-reload.png' });
  // CI can run the sim slower than the wall clock, so wait for the reload itself
  await page.waitForFunction(() => (window as any).__aural.sim.you.w.reloadT === 0, null, { timeout: 30000 });
  await page.evaluate(() => (window as any).__aural.controls.onAction('swap'));
  await page.waitForTimeout(700);
  const w = await page.evaluate(() => { const s = (window as any).__aural.sim.you.w; return { slot: s.slot, mag: s.mag[0] }; });
  expect(w.slot).toBe(1);
  expect(w.mag).toBe(28);
  await page.screenshot({ path: 'test-results/screens/fight-pistol.png' });
  expect(errors).toEqual([]);
});

/** Puts every living bot 7 m in front of you, standing still, and shoots them all down. */
async function clearBots(page: Page) {
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.sim.you.godMode = true;
    const p = a.sim.player;
    p.pos.set(0, 0.1, 20); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    let k = 0;
    for (let i = 1; i < a.sim.actors.length; i++) {
      const b = a.sim.actors[i];
      if (!b.alive) continue;
      b.brain = null;
      b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0;
      if (b.squad === 0) continue; // your squad stays out of it
      b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0;
      b.s.pos.set(-2.2 + k * 1.1, 0.1, 13); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      k++;
    }
  });
  for (let n = 0; n < 120; n++) {
    const { left, frame } = await page.evaluate(() => {
      const a = (window as any).__aural;
      const p = a.sim.player;
      const t = a.sim.actors.find((b: any, i: number) => i > 0 && b.alive && b.squad !== 0);
      if (!t) { a.controls.fireHeld = false; return { left: 0, frame: 0 }; }
      const dx = t.s.pos.x - p.pos.x, dy = t.s.pos.y - p.pos.y, dz = t.s.pos.z - p.pos.z;
      a.setView(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)) - 0.035); // the chest, from your eye
      a.sim.you.w.reserve[a.sim.you.w.slot] = 99; a.sim.you.w.mag[a.sim.you.w.slot] = 12; // a long reload here only slows the test
      a.controls.fireHeld = !a.controls.fireHeld; // tapped: held down, a rifle's recoil can climb over the last one's head for good
      return { left: a.sim.actors.filter((b: any, i: number) => i > 0 && b.alive && b.squad !== 0).length, frame: a.stats.totalFrames };
    });
    if (left === 0) break;
    // the trigger is read once a frame: hold each state for one, however slow this machine draws
    await page.waitForFunction((f) => (window as any).__aural.stats.totalFrames > f + 1, frame);
  }
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = false; });
}

test('match: buy phase and shop, smoke, win a round, money carries over, match ends', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('./?autostart=match&size=3');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  // round 1 opens in the buy phase with the shop up and pistol-round money
  await expect(page.locator('.m-shop.on')).toHaveCount(1);
  let m = await page.evaluate(() => (window as any).__aural.match());
  expect(m.phase).toBe(0);
  expect(m.credits).toBe(900);
  expect(m.rifle).toBe(false);
  await page.screenshot({ path: 'test-results/screens/match-shop.png' });
  // one tap buys, a second gives it back
  await page.locator('.s-card[data-item="2"]').click();
  await page.waitForFunction(() => (window as any).__aural.match().credits === 450);
  await page.locator('.s-card[data-item="2"]').click();
  await page.waitForFunction(() => (window as any).__aural.match().credits === 900);
  await page.locator('.s-card[data-item="2"]').click();
  await page.waitForFunction(() => (window as any).__aural.match().credits === 450);
  await page.locator('.s-card[data-item="4"]').click();
  await page.waitForFunction(() => (window as any).__aural.match().credits === 250);
  m = await page.evaluate(() => (window as any).__aural.match());
  expect(m.shield).toBe(24);
  expect(m.smokes).toBe(2);
  // everything to buy is on the one screen, inside it and big enough to hit
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.s-card')].map((e) => e.getBoundingClientRect()).filter((r) => r.width < 90 || r.height < 40 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth).length);
  expect(tiles).toBe(0);
  // the rifle costs too much on the pistol round: its numbers show, and nothing is bought
  await page.locator('.s-card[data-item="32"]').click();
  await page.waitForTimeout(300);
  await expect(page.locator('.s-what b')).toHaveText('Tempest');
  await page.screenshot({ path: 'test-results/screens/match-shop-rifle.png' });
  expect((await page.evaluate(() => (window as any).__aural.match())).rifle).toBe(false);
  // Ready starts the round 3 s later
  await page.locator('.m-shop-foot [data-a=ready]').click();
  await expect(page.locator('.m-shop.on')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/match-buy-phase.png' });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1, null, { timeout: 40000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/match-live.png' });

  // smoke: ready it, see the marker, throw it, it lands and blocks sight
  await page.evaluate(() => { const a = (window as any).__aural; a.setView(0, -0.12); a.ability(); });
  await page.waitForFunction(() => (window as any).__aural.sim.you.abilityOut);
  await page.screenshot({ path: 'test-results/screens/smoke-aim.png' });
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = true; });
  await page.waitForTimeout(150);
  await page.evaluate(() => { (window as any).__aural.controls.fireHeld = false; });
  await page.waitForFunction(() => {
    const s = (window as any).__aural.sim.smokes, t = (window as any).__aural.sim.tick;
    for (let i = 0; i < s.cap; i++) if (s.endTick[i] > t && s.size(i, t) > 0.99) return true;
    return false;
  }, null, { timeout: 30000 });
  const smoke = await page.evaluate(() => {
    const a = (window as any).__aural, s = a.sim.smokes, t = a.sim.tick;
    let i = 0; for (; i < s.cap; i++) if (s.endTick[i] > t) break;
    const p = a.sim.player;
    const ey = p.pos.y + 1.6;
    return {
      left: a.sim.you.load.smokes,
      dist: Math.hypot(s.x[i] - p.pos.x, s.z[i] - p.pos.z),
      // a line from you through the smoke's centre to 5 m beyond it
      blocked: a.sim.smokes.blocks(t, p.pos.x, ey, p.pos.z, s.x[i] + (s.x[i] - p.pos.x) * 0.5, 1.6, s.z[i] + (s.z[i] - p.pos.z) * 0.5),
    };
  });
  expect(smoke.left).toBe(1);
  expect(smoke.dist).toBeGreaterThan(3);
  expect(smoke.blocked).toBe(true);
  await page.screenshot({ path: 'test-results/screens/smoke-up.png' });

  // win the round by clearing the defenders
  await clearBots(page);
  await page.waitForFunction(() => (window as any).__aural.match().score[0] === 1, null, { timeout: 30000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/screens/match-round-won.png' });
  // skip the end pause: round 2's buy phase, with win money and the shield kept
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.phaseEnd = a.sim.tick + 1; });
  await page.waitForFunction(() => { const m = (window as any).__aural.match(); return m.phase === 0 && m.round === 2; });
  m = await page.evaluate(() => (window as any).__aural.match());
  expect(m.credits).toBeGreaterThanOrEqual(250 + 3100);
  expect(m.shield).toBe(24);
  await page.evaluate(() => (window as any).__aural.buy(32));
  await page.waitForFunction(() => (window as any).__aural.match().rifle === true);

  // jump to match point and win it
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.score[0] = 3; a.sim.match.phaseEnd = a.sim.tick + 1; a.matchHud.setShop(false); });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1);
  await clearBots(page);
  await page.waitForFunction(() => (window as any).__aural.match().phase === 3, null, { timeout: 30000 });
  await expect(page.locator('.m-over.on')).toHaveCount(1, { timeout: 8000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/match-over.png' });
  await page.locator('.m-over [data-a=again]').click();
  await page.waitForFunction(() => { const m = (window as any).__aural.match(); return m && m.round === 1 && m.score[0] === 0; });
  expect(errors).toEqual([]);
});

test('works offline once loaded (service worker precache)', async ({ page, context }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.ready);
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'none';
    const r = await Promise.race([navigator.serviceWorker.ready.then(() => 'ready'), new Promise((res) => setTimeout(() => res('timeout'), 15000))]);
    return r as string;
  });
  test.skip(sw !== 'ready', `service worker not available in this browser build (${sw})`);
  // Playwright's WebKit can't load anything while emulating offline (reload or fetch both
  // fail, service worker or not), so check what an offline launch needs: the shell, the
  // script and the styles are all in the service worker's precache.
  const cached = await page.evaluate(async () => {
    for (let i = 0; i < 40; i++) {
      const urls: string[] = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(r.url);
      if (urls.some((u) => /\.js(\?|$)/.test(u)) && urls.some((u) => /index\.html|\/$/.test(u))) return urls;
      await new Promise((r) => setTimeout(r, 250));
    }
    return [] as string[];
  });
  expect(cached.some((u) => /index\.html/.test(u))).toBe(true);
  expect(cached.some((u) => /\.js(\?|$)/.test(u))).toBe(true);
  expect(cached.some((u) => /\.css(\?|$)/.test(u))).toBe(true);
  // every agent, in the match and in the lobby, comes down behind the game: a match offline can show any of them
  await expect.poll(() => page.evaluate(async () => {
    const urls = new Set<string>();
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/\/agents\/\w+(\.full)?\.agent/.test(r.url)) urls.add(r.url.split('?')[0]);
    return urls.size;
  }), { timeout: 60000 }).toBe(16);
});

type View = [string, number, number, number, number, number];
// yaw 0 looks north (toward the defenders), +pi/2 west, -pi/2 east
const SCENERY: Record<string, { prefix: string; views: View[] }> = {
  piazza: {
    prefix: 'view',
    views: [
      ['loggia-wall', -33.5, 0.1, -38.2, 0.0, -0.06], ['loggia-steps', -30.5, 0.1, -36.5, 0.35, -0.02],
      ['spawn', 0, 0.1, 44, 0, 0.04],
      ['mid-street', 0, 0.1, 18, 0, 0.03],
      ['a-main', -29, 0.1, 13, 0, 0.03],
      ['a-arch', -28.5, 0.1, -19, 0.2, 0.02],
      ['plaza', -6, 0.1, -3, -0.5, 0.03],
      ['b-hall', 16.5, 0.1, -6, -0.3, 0.02],
      ['b-alley', 32, 0.1, 8, 0.1, 0.03],
      ['a-site', -19.5, 0.1, -33.5, 0.93, 0.0],
      ['b-site', 24, 0.1, -32, -0.88, 0.0],
      ['a-heaven', -36, 1.9, -46, -2.21, -0.08],
      ['tower', 1.5, 0.1, 4, 0, 0.35],
      ['fountain', -19.5, 0.1, -23.5, 0.6, 0.08],
      ['tram', 30, 0.1, -12, 0.25, 0.03],
      ['def-spawn', 0, 0.1, -63, Math.PI, 0.05],
      ['street-up', 0, 0.1, 22, 0.25, 0.35],
      ['window', 9.5, 0.1, 2.5, -1.57, 0.02],
    ],
  },
  bazaar: {
    prefix: 'bazaar',
    views: [
      ['spawn', 0, 0.1, 44, 0, 0.04],
      ['a-long', -36, 0.1, 26, 0, 0.03],
      ['kasbah-gate', -27, 0.1, 2, 0.15, 0.02],
      ['spice-street', -3, 0.1, 26, 0, 0.03],
      ['souk', 22, 0.1, -66, 2.09, 0.16],
      ['gallery', 7, 3.1, -14, 1.2, -0.06],
      ['harbour', 20, 0.1, 20, 0.05, 0.03],
      ['b-short', 13, 0.1, -19, -1.2, 0.02],
      ['a-roof', -33, 2.7, -43, Math.PI * 0.85, -0.08],
      ['courtyard', -20, 0.1, -26, 0.75, 0.02],
      ['b-site', 24, 0.1, -31, -0.9, 0.0],
      ['dhow', 26, 0.1, -46, -2.4, 0.12],
      ['def-spawn', 11, 0.1, -64, Math.PI, 0.05],
      ['street-up', -3, 0.1, 28, -0.3, 0.35],
    ],
  },
  relay: {
    prefix: 'relay',
    views: [
      ['spawn', 0, 0.1, 33, 0, 0.05],
      ['concourse', -12, 0.1, -1, -Math.PI / 2, 0.06],
      ['the-line', 12, 3.3, -5.5, Math.PI / 2, 0.0],
      ['a-main', -25, 0.1, -16, 0.35, 0.04],
      ['a-platform', -23, 1.1, -36, 0.5, 0.0],
      ['ticket-hall', 4.5, 0.1, -20, 0, 0.08],
      ['b-main', 25, 0.1, -16, 0, 0.05],
      ['b-site', 20, 0.1, -36, -1.3, 0.12],
      ['helipad', 36, 1.5, -46, 1.6, 0.0],
      ['arcade', -34, 0.1, 38, 0, 0.04],
      ['def-spawn', 0, 0.1, -64, Math.PI, 0.05],
      ['skyline', 0, 0.1, 24, 0.2, 0.35],
    ],
  },
  cayo: {
    prefix: 'cayo',
    views: [
      ['spawn', -9, 0.1, 37, 0, 0.06],
      ['lighthouse', 4, 0.1, 16, 0.6, 0.24],
      ['square', 9, 0.1, 6, 1.2, 0.08],
      ['rampart', -2.5, 3.5, -2, 0, 0.0],
      ['cistern', 2.5, 0.1, -1, 0, 0.04],
      ['seawall', -34, 0.1, 42, 0, 0.04],
      ['a-main', -23, 0.1, 6, 0, 0.04],
      ['fort', -22, 0.1, -20, 1.6, 0.06],
      ['bastion', -30, 1.9, -36, -2.2, -0.04],
      ['docks', 25, 0.1, -17, -0.3, 0.06],
      ['office', 20, 2.9, -47, -0.9, -0.04],
      ['court', 10, 0.1, -28, 1.7, 0.06],
      ['harbour', 22, 2.9, -46, -0.5, 0.12],
      ['def-spawn', 0, 0.1, -64, Math.PI, 0.05],
    ],
  },
  taj: {
    prefix: 'taj',
    views: [
      ['spawn', 9, 0.1, 46, 0.2, 0.08],
      ['south-gate', 0, 0.1, 36.5, 0, 0.1],
      ['forecourt', -4, 0.1, 27.5, -0.05, 0.14],
      ['platform', 0, 1.2, 4, 0, 0.16],
      ['arcade', -16.6, 0.1, 21, -0.25, 0.04],
      ['arcade-front', 6, 0.1, 6, 1.35, 0.08],
      ['gate-court', 5, 0.1, -20, 0.12, 0.2],
      ['great-gate', 11, 0.1, -58.8, 0.55, 0.32],
      ['tomb', 0.4, 0.1, -65, 0.02, 0.24],
      ['silk-katra', -34, 0.1, 43, 0, 0.08],
      ['west-bazaar', -36.5, 0.1, 6, -1.35, 0.08],
      ['stonecutters', -20, 0.1, -16, 0.6, 0.08],
      ['east-bazaar', 37, 0.1, 1, 1.3, 0.08],
      ['garden-court', 20, 0.1, -17.5, -0.45, 0.08],
      ['drum-house', 33, 3.4, -18, 0.3, 0.02],
      ['under-drum', 30, 0.1, -28, 3.6, 0.1],
      ['def-spawn', 9, 0.1, -61.5, 2.6, 0.08],
    ],
  },
  jantar: {
    prefix: 'jantar',
    views: [
      ['spawn', 9, 0.1, 45, 0.25, 0.08],
      ['walk', 3, 0.1, 24, 0.05, 0.1],
      ['sundial', 11.5, 0.1, 11, 0.62, 0.2],
      ['landing', 0, 3.5, 2.6, 0, 0.12],
      ['west-dial', -13, 0.1, 3, -0.75, 0.16],
      ['north-court', 13.5, 0.1, -15.5, 2.2, 0.16],
      ['hawa-mahal', 37.5, 0.1, -30, 1.5, 0.22],
      ['wind-square', 25, 0.1, -17.5, 0.35, 0.18],
      ['inside', 14.5, 0.1, -25, 0, 0.02],
      ['yantra-court', -20, 0.1, -18, 0.75, 0.08],
      ['a-main', -26, 0.1, 2, 0, 0.06],
      ['peacock', -1, 0.1, -30, 0.7, 0.1],
      ['johari', 34, 0.1, 42, 0, 0.08],
      ['jewellers', 36, 0.1, 5.5, 1.35, 0.08],
      ['kite-street', -34, 0.1, 42, 0, 0.08],
      ['def-spawn', 0, 0.1, -68, Math.PI, 0.08],
    ],
  },
  hanabi: {
    prefix: 'hanabi',
    views: [
      ['market', -3.5, 0.1, 38, 0, 0.1],
      ['court', -9, 0.1, 19.5, -0.9, 0.22],
      ['tree', 6, 0.1, 4, 2.5, 0.3],
      ['alley', -18.5, 0.1, 44, 0, 0.06],
      ['canal', 12.5, 0.1, 42, 0, 0.06],
      ['veranda', 24, 2.5, 31, 0.4, -0.04],
      ['noodle-row', -15, 0.1, 31, -1.57, 0.05],
      ['bridge-st', 2, 0.1, 24, -1.57, 0.05],
      ['torii', -3.5, 0.1, 29, Math.PI, 0.12],
      ['pagoda', 2, 0.1, 2, 0, 0.32],
      ['fireworks', 0, 0.1, 30, 0.3, 0.55],
      ['def-spawn', 0, 0.1, -20, Math.PI, 0.05],
    ],
  },
  kora: {
    prefix: 'kora',
    views: [
      ['spawn', 9, 0.1, 37, 0, 0.06],
      ['stupa', 9, 0.1, 6, 0.55, 0.2],
      ['court', -11, 0.1, 7.2, -0.6, 0.12],
      ['mani-walk', 9.5, 0.1, 34, 0, 0.06],
      ['pilgrim-steps', -34, 0.1, 42, 0, 0.05],
      ['terrace', -36, 1.3, 11, -0.3, 0.04],
      ['a-gate', -30.5, 0.1, -12, 0, 0.03],
      ['bell-court', -23, 0.1, -25.5, 0.9, 0.08],
      ['a-heaven', -36, 2.5, -47, -2.4, -0.05],
      ['garden', 19, 0.1, -22, -0.5, 0.06],
      ['balcony', 36, 3.1, -46, 1.9, -0.06],
      ['prayer-hall', -12, 0.1, -33, -1.4, 0.06],
      ['peaks', -36, 1.3, -2, 0.6, 0.16],
      ['def-spawn', 0, 0.1, -64, Math.PI, 0.05],
    ],
  },
};

for (const [mapId, { prefix, views }] of Object.entries(SCENERY)) {
  test(`scenery ${mapId}: baked light lands, and views around the map (screenshots for review)`, async ({ page }) => {
    // a dozen-plus views on CI's software GPU, which is slower still while other branches test
    test.setTimeout(240_000);
    await page.goto(`./?autostart&map=${mapId}`);
    await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
    expect(await page.evaluate(() => (window as any).__aural.mapId)).toBe(mapId);
    await page.waitForFunction(() => (window as any).__aural.bakeMs() >= 0, null, { timeout: 30000 });
    await page.waitForFunction(() => (window as any).__aural.texturesReady(), null, { timeout: 15000 });
    const bake = await page.evaluate(() => (window as any).__aural.bakeMs());
    console.log(`${mapId}: light in after ${bake.toFixed(0)} ms`);
    expect(await page.evaluate(() => (window as any).__aural.lightOk())).toBe(true);
    await page.addStyleTag({ content: 'body > *:not(#game) { visibility: hidden !important; }' });
    for (const [name, x, y, z, yaw, pitch] of views) {
      await page.evaluate(([x, y, z, yaw, pitch]) => {
        const a = (window as any).__aural;
        a.sim.you.godMode = true;
        const p = a.sim.player;
        p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
        a.setView(yaw, pitch);
      }, [x, y, z, yaw, pitch]);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `test-results/screens/${prefix}-${name}.png` });
    }
    const s = await page.evaluate(() => ({ draws: (window as any).__aural.gfx.drawCalls, tris: (window as any).__aural.gfx.triangles }));
    console.log(`${mapId}: last view: ${s.draws} draws, ${s.tris} triangles`);
    expect(s.draws).toBeLessThanOrEqual(100);
    expect(s.tris).toBeLessThanOrEqual(320_000);
    expect(errors).toEqual([]);
  });
}

// two views per map, without the gun or the HUD, for the lobby's map cards
const POSTCARDS: [string, string[]][] = [['piazza', ['tower', 'plaza']], ['bazaar', ['souk', 'harbour']], ['relay', ['concourse', 'skyline']], ['kora', ['stupa', 'bell-court']], ['cayo', ['lighthouse', 'fort']], ['hanabi', ['tree', 'court']], ['jantar', ['hawa-mahal', 'landing']], ['taj', ['tomb', 'platform']]];
test('lobby art: map postcards (screenshots for the map cards)', async ({ page }) => {
  test.setTimeout(400_000);
  for (const [mapId, names] of POSTCARDS) {
    await page.goto(`./?autostart&map=${mapId}`);
    await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
    await page.waitForFunction(() => (window as any).__aural.bakeMs() >= 0, null, { timeout: 30000 });
    await page.waitForFunction(() => (window as any).__aural.texturesReady(), null, { timeout: 15000 });
    await page.addStyleTag({ content: 'body > *:not(#game) { visibility: hidden !important; }' });
    for (const name of names) {
      const v = SCENERY[mapId].views.find((w) => w[0] === name)!;
      await page.evaluate(([x, y, z, yaw, pitch]) => {
        const a = (window as any).__aural;
        a.sim.you.godMode = true; a.vm.scene.visible = false;
        for (const b of a.sim.actors) if (b !== a.sim.you) { b.s.pos.set(0, -50, 0); b.s.prevPos.copy(b.s.pos); }
        const p = a.sim.player;
        p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
        a.setView(yaw, pitch);
      }, v.slice(1) as number[]);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `test-results/screens/postcard-${mapId}-${name}.png` });
    }
  }
  expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
});

for (const id of ['jantar', 'taj']) test(`${id}: shop signs in Hindi, just as they are painted (picture for review)`, async ({ page }) => {
  await page.goto(`./?autostart&map=${id}`);
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  await page.waitForTimeout(1500); // the lettering's font lands a moment after start
  const url = await page.evaluate(() => { const m = (window as any).__aural.gfx.scene.getObjectByName('signs'); return (m.material.map.image as HTMLCanvasElement).toDataURL('image/png'); });
  mkdirSync('test-results/screens', { recursive: true });
  writeFileSync(`test-results/screens/${id}-signs.png`, Buffer.from(url.split(',')[1], 'base64'));
  expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
});

/**
 * The point the player is told to aim with, against the middle of the game's canvas, where the camera
 * looks and the shot goes. Two kinds of mark: page elements (the crosshair's dot, the sniper scope's),
 * measured by their box; and reticles in a sight's glass, found by their colour in a real screenshot,
 * a chevron or a delta by its topmost point (not the arc around it), a dot or a ring by the middle of what is drawn. Turned
 * mode rotates the page, so a mark's top is then its right.
 */
async function expectAimAtShot(page: Page, what: string): Promise<void> {
  const marks = await page.evaluate(() => {
    const c = (window as any).__aural.gfx.renderer.domElement.getBoundingClientRect();
    const seen = [...document.querySelectorAll<Element>('[data-aim], #crosshair .xd')].filter((e) => {
      for (let n: Element | null = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.5) return false; }
      return true;
    });
    return seen.map((e) => { const r = e.getBoundingClientRect(); return { mark: e.getAttribute('class') ?? '', dx: (r.left + r.right - c.left - c.right) / 2, dy: (r.top + r.bottom - c.top - c.bottom) / 2 }; });
  });
  const glass = await page.evaluate(() => { const v = (window as any).__aural.vm; return v.hasGlass && document.body.classList.contains('sighted') ? v.glassKind : null; });
  if (glass) {
    const box = await page.evaluate(() => {
      const c = (window as any).__aural.gfx.renderer.domElement.getBoundingClientRect(), R = Math.ceil(Math.min(c.width, c.height) * 0.07), mx = (c.left + c.right) / 2, my = (c.top + c.bottom) / 2;
      // whole points, or the picture's edges get rounded and the middle shifts
      const x = Math.floor(mx) - R, y = Math.floor(my) - R;
      return { x, y, width: 2 * R, height: 2 * R, mx: mx - x, my: my - y };
    });
    const shot = (await page.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: box.height } })).toString('base64');
    marks.push(await page.evaluate(async ([b64, size, glass, mx, my]) => {
      const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
      const g = cv.getContext('2d')!; g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, im.width, im.height).data, rot = document.documentElement.classList.contains('rot');
      // (a pixel counts when its neighbours are inked too, so a stray speck of the map isn't taken for the reticle)
      const ink = (x: number, y: number) => { const o = (y * im.width + x) * 4; return d[o + 1] > 200 && d[o] < 150 && d[o + 2] < 205 && d[o + 1] - d[o] > 80 ? 1 : 0; };
      const solid = (x: number, y: number) => { let n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) n += ink(x + i, y + j); return n >= 4; };
      const pts: [number, number][] = [];
      for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) if (ink(x, y) && solid(x, y)) pts.push([x + 0.5, y + 0.5]);
      const k = (size as number) / im.width;
      if (!pts.length) return { mark: 'no ink in the glass', dx: 99, dy: 99 };
      let use = pts;
      if (glass === 'prism' || glass === 'delta') { const mid = pts.filter((p) => Math.abs((rot ? p[1] : p[0]) - im.width / 2) < im.width * 0.2), top = rot ? Math.max(...mid.map((p) => p[0])) : Math.min(...mid.map((p) => p[1])); use = mid.filter((p) => Math.abs((rot ? p[0] : p[1]) - top) < 1.6); }
      const lo = [Math.min(...use.map((p) => p[0])), Math.min(...use.map((p) => p[1]))], hi = [Math.max(...use.map((p) => p[0])), Math.max(...use.map((p) => p[1]))];
      return { mark: 'glass ' + glass, dx: (lo[0] + hi[0]) / 2 * k - (mx as number), dy: (lo[1] + hi[1]) / 2 * k - (my as number) };
    }, [shot, box.width, glass, box.mx, box.my] as const));
  }
  console.log('AIM', what, JSON.stringify(marks));
  expect(marks.length, what + ' shows an aiming mark').toBeGreaterThan(0);
  for (const m of marks) { expect(Math.abs(m.dx), `${what} ${m.mark} sideways`).toBeLessThanOrEqual(1); expect(Math.abs(m.dy), `${what} ${m.mark} up or down`).toBeLessThanOrEqual(1); }
}

test('effects: bullets into every kind of surface, hits, flashes and the blast (pictures for review)', async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bots().agents === true, null, { timeout: 30000 });
  await page.addStyleTag({ content: '#hud, .combat, .radar, #debug, .c-status { visibility: hidden !important; }' });
  // close to a wall: one column per surface, each row older than the one above
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.player;
    a.tuning.bots.count = 0; a.sim.syncBots();
    p.pos.set(0, 0.1, 53); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
    a.setView(Math.PI / 2, 0);
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const a = (window as any).__aural, V = a.sim.player.pos, w = a.sim.world;
    const o = V.clone(); o.y += 1.6;
    const wall = w.raycast(o, V.clone().set(-1, 0, 0), 60);
    a.sim.player.pos.x = o.x - wall + 2.6; a.sim.player.prevPos.copy(a.sim.player.pos);
    const now = performance.now(), x = o.x - wall, C = [[0.6, 0.5, 0.36], [0.4, 0.2, 0.08], [0.4, 0.42, 0.45], [0.5, 0.7, 0.8], [0.7, 0.55, 0.35]];
    for (let k = 0; k < 5; k++) [15, 90, 220].forEach((age, r) => {
      a.fx.impact(x, 2.3 - r * 0.62, o.z + 1.6 - k * 0.8, 1, 0, 0, k, a.colour(C[k][0], C[k][1], C[k][2]), 2.6, 1, now - age);
    });
    a.fx.bits.hold = now;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/fx-walls.png' });
  // an agent firing at you, a body hit, a headshot, a shield hit and a kill, side by side
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.player;
    a.tuning.bots.count = 5; a.sim.syncBots(); a.sim.you.godMode = true;
    p.pos.set(0, 0.1, 53); p.prevPos.copy(p.pos); a.setView(Math.PI, -0.05);
    for (let i = 1; i <= 5; i++) {
      const b = a.sim.actors[i];
      b.brain = null; b.godMode = true; b.cmd.buttons = 0; b.cmd.moveX = b.cmd.moveY = 0; b.cmd.pitch = 0;
      b.s.pos.set(-3.2 + (i - 1) * 1.6, 0.1, 57.5); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      b.cmd.yaw = b.s.yaw = b.s.prevYaw = 0;
    }
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const a = (window as any).__aural, now = performance.now(), s = a.sim.actors, m = a.sim.player.pos.clone();
    a.muzzleOf(1, m); a.fx.muzzle(m.x, m.y, m.z, 0, 0, -1, 1, false, now - 12);
    a.fx.tracer(m.x, m.y, m.z, 0.4, 1.5, 54, now - 8, 1);
    a.fx.body(s[2].s.pos.x, 1.2, 57.2, 0, 0, 1, false, false, false, 4, now - 60);
    a.fx.body(s[3].s.pos.x, 1.65, 57.2, 0, 0, 1, true, false, false, 4, now - 60);
    a.fx.body(s[4].s.pos.x, 1.2, 57.2, 0, 0, 1, false, true, false, 4, now - 60);
    a.fx.body(s[5].s.pos.x, 1.2, 57.2, 0, 0, 1, false, false, true, 4, now - 90);
    a.fx.bits.hold = now;
    a.vm.muzzle.fire(now, 1, () => 0.4); a.vm.muzzle.hold = true;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/fx-hits.png' });
  await page.evaluate(() => {
    const a = (window as any).__aural, now = performance.now();
    a.vm.muzzle.hold = false;
    a.fx.blast(0, 0.1, 72, now - 260); a.fx.bits.hold = now;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/fx-blast.png' });
  // two smokes: one up, one thinning out
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.player, sm = a.sim.smokes;
    p.pos.set(0, 0.1, 47); p.prevPos.copy(p.pos); a.setView(Math.PI, 0);
    for (let i = 1; i <= 5; i++) { const b = a.sim.actors[i]; b.s.pos.z = b.s.prevPos.z = 53; }
    sm.cast(1, a.sim.tick, p.pos.x, p.pos.y + 1.5, p.pos.z, p.pos.x + 1.5, p.pos.y, p.pos.z + 13);
  });
  await page.waitForFunction(() => { const a = (window as any).__aural, s = a.sim.smokes; for (let i = 0; i < s.cap; i++) if (s.size(i, a.sim.tick) > 0.95) return true; return false; }, null, { timeout: 120000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/fx-smoke.png' });
  // and a real spray, everything live
  await page.evaluate(() => { const a = (window as any).__aural; a.fx.bits.hold = 0; a.controls.fireHeld = true; });
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/screens/fx-spray.png' });
  expect(errors).toEqual([]);
});

test('gun looks: every gun at the hip and aimed in, without the buttons (pictures for review)', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.addStyleTag({ content: '#hud, .combat, .radar, #debug, .c-status { visibility: hidden !important; }' });
  const count = await page.evaluate(() => (window as any).__aural.sim.defs.length);
  const only = (process.env.GUNS ?? '').split(',').filter(Boolean).map(Number);
  for (let g = 0; g < count; g++) {
    if (only.length && !only.includes(g)) continue;
    await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you;
      a.controls.ads = false; p.godMode = true;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, g);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight < 0.01, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/screens/look-${g}-hip.png` });
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/screens/look-${g}-ads.png` });
  }
  expect(errors).toEqual([]);
});

test('night sights: aimed at an enemy down a dark lane, the readouts keep off the scope glass (iPhone 15 size)', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  await page.goto('./?autostart=match&mode=ladder&map=hanabi');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  await page.waitForFunction(() => (window as any).__aural.bakeMs() >= 0, null, { timeout: 30000 });
  await page.waitForFunction(() => (window as any).__aural.texturesReady(), null, { timeout: 15000 });
  for (const g of [10, 12, 0, 11, 4, 13]) {
    const v = SCENERY.hanabi.views.find((w) => w[0] === 'alley')!;
    await page.evaluate(([g, x, y, z]) => {
      const a = (window as any).__aural, p = a.sim.you, foes = a.sim.actors.filter((b: any) => b !== p);
      p.godMode = true; a.controls.ads = false;
      foes.forEach((b: any, i: number) => {
        b.brain = null; b.godMode = true; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; b.cmd.yaw = Math.PI - 0.5;
        b.s.pos.set(i ? 200 : x + 1.9, i ? -50 : y, i ? 200 : z - 14); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0);
      });
      const s = a.sim.player; s.pos.set(x, y, z); s.prevPos.copy(s.pos); s.vel.set(0, 0, 0);
      a.setView(-Math.atan2(1.9, 14), -0.012);
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, [g, v[1], v[2], v[3]] as number[]);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/screens/night-${g}.png` });
    if (!await page.evaluate(() => document.body.classList.contains('scoped'))) continue;
    // the map, health and ammo sit wholly outside the glass
    const inside = await page.evaluate(() => {
      const q = document.querySelector('.c-scope .glass')!.getBoundingClientRect(), cx = (q.left + q.right) / 2, cy = (q.top + q.bottom) / 2, R = q.width / 2;
      return ['.radar', '.c-hp', '.c-ammo'].filter((s) => {
        const e = document.querySelector(s)!, r = e.getBoundingClientRect(), round = s === '.radar';
        const d = round ? Math.hypot((r.left + r.right) / 2 - cx, (r.top + r.bottom) / 2 - cy) - r.width / 2
          : Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom));
        return d < R - 1;
      });
    });
    expect(inside, `gun ${g}: readouts on the glass`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('sights: every gun aimed in, and its reticle on the shot (screenshots of the sights)', async ({ page }) => {
  test.setTimeout(500_000);
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const count = await page.evaluate(() => (window as any).__aural.sim.defs.length);
  for (let g = 0; g < count; g++) {
    await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you;
      a.controls.ads = false; a.controls.fireHeld = false; a.sim.you.godMode = true;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, g);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/screens/sight-${g}.png` });
    await expectAimAtShot(page, `gun ${g}`);
    // a phone under load draws fewer pixels: the mark must not move when it does
    await page.evaluate(() => { const a = (window as any).__aural, r = a.tuning.render; r.dynamicResolution = false; r.renderScale = 0.8; a.gfx.look = r; });
    await page.waitForFunction(() => { return (window as any).__aural.gfx.scale === 0.8; });
    await page.waitForTimeout(250);
    await expectAimAtShot(page, `gun ${g} at 80% resolution`);
    await page.evaluate(() => { (window as any).__aural.tuning.render.renderScale = 1; });
    await page.waitForFunction(() => { return (window as any).__aural.gfx.scale === 1; });
  }
  expect(errors).toEqual([]);
});

// sixteen lives, in two tests that can run side by side (the software GPU is slow)
for (const half of [0, 1]) test(`sights after dying ${half + 1} of 2: the mark is on the shot in every new life, however the last one ended`, async ({ page }) => {
  test.setTimeout(500_000);
  await page.goto('./?autostart=match&mode=tdm&size=1');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 10 && (window as any).__aural.match()?.left > 60, null, { timeout: 90000 });
  const guns: number[] = await page.evaluate(() => (window as any).__aural.sim.defs.map((d: any, i: number) => i));
  // how each life ends: aimed, firing, leaning, crouched, reloading, mid-swap, another gun picked while dead
  const ends = ['aimed', 'firing', 'leaning', 'crouched', 'reloading', 'swapping', 'new gun picked', 'aimed and firing at 90% resolution'];
  for (let i = half * ends.length; i < (half + 1) * ends.length; i++) {
    const how = ends[i % ends.length], g = guns[(i * 7 + 2) % guns.length], next = guns[(i * 5 + 1) % guns.length];
    await page.evaluate(([how, g, i]) => {
      const a = (window as any).__aural, p = a.sim.you, r = a.tuning.render;
      r.dynamicResolution = false; r.renderScale = (how as string).includes('90%') ? 0.9 : [1, 0.9][(i as number) & 1]; a.gfx.look = r;
      a.sim.match.phaseEnd = a.sim.tick + 1e6; p.godMode = true; p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
      a.controls.ads = /aimed|firing|leaning|new gun/.test(how as string); a.controls.fireHeld = /firing/.test(how as string);
    }, [how, g, i] as const);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.waitForTimeout(350);
    await page.evaluate(([how, next]) => {
      const a = (window as any).__aural, p = a.sim.you;
      if (how === 'leaning') a.controls.leanR = true;
      if (how === 'crouched') a.controls.crouch = true;
      if (how === 'reloading') { p.w.mag[0] = 1; p.w.reloadTotal = 2; p.w.reloadT = 1.1; }
      if (how === 'swapping') { p.w.equipTotal = 0.6; p.w.equipT = 0.35; }
      p.godMode = false;
      const foe = a.sim.actors.find((x: any) => x !== p && x.squad !== p.squad);
      a.sim.kill(p, foe, false);
      if (how === 'new gun picked') p.nextGun = next;
    }, [how, next] as const);
    await page.waitForTimeout(300);
    await page.evaluate(() => { const a = (window as any).__aural; a.controls.ads = a.controls.fireHeld = a.controls.crouch = a.controls.leanR = false; });
    await page.waitForFunction(() => (window as any).__aural.sim.you.alive, null, { timeout: 60000 });
    await page.evaluate(() => { const a = (window as any).__aural; a.sim.you.godMode = true; });
    await page.waitForFunction(() => { const a = (window as any).__aural; return a.vm.has(a.sim.you.w.current) && a.sim.you.w.equipT <= 0; }, null, { timeout: 30000 });
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/screens/after-death-${i}.png` });
    await expectAimAtShot(page, `life after: ${how}`);
  }
  expect(errors).toEqual([]);
});

test('the loading screen paints the squad, the mark, the bar and a tip, and iOS has its launch pictures', async ({ page, request, browser }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?boot=hold');
  // an iPhone 15 on its side: the island left and right, the home bar below
  await page.addStyleTag({ content: ':root { --sa-l: 59px; --sa-r: 59px; --sa-b: 21px; }' });
  await expect(page.locator('#boot h1')).toHaveText('AURAL');
  await expect(page.locator('#boot .b-pic img.in')).toHaveCount(1);
  await page.waitForFunction(() => (window as any).__aural?.texturesReady?.(), null, { timeout: 60000 });
  await page.waitForTimeout(1800);
  await expect(page.locator('#boot-tip')).toContainText('TIP');
  const tipUp = () => page.waitForFunction(() => +getComputedStyle(document.getElementById('boot-tip')!).opacity > 0.98, null, { timeout: 20000, polling: 50 });
  await tipUp();
  await page.screenshot({ path: 'test-results/screens/loading.png' });
  // nothing at the bottom runs into anything else
  const box = await page.evaluate(() => ['.b-mid', '.b-tip', '.b-load'].map((q) => document.querySelector('#boot ' + q)!.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  expect(box[0][2]).toBeLessThan(box[1][0]);
  expect(Math.max(box[0][3], box[1][3])).toBeLessThanOrEqual(box[2][1] + 1);
  const files = await page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel=apple-touch-startup-image], link[rel=apple-touch-icon], link[rel=manifest]')].map((l) => [l.href, l.media]));
  expect(files.length).toBe(24);
  for (const [href] of files) expect((await request.get(href)).ok(), href).toBe(true);
  // the picture for this phone is there, and only one fits
  const fits = await page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel=apple-touch-startup-image]')].filter((l) => /device-width: 393px.*height: 852px.*landscape/.test(l.media)).map((l) => l.href));
  expect(fits).toHaveLength(1); expect(fits[0]).toContain('2556x1179');
  // the squad's picture is slow to come: the blurred one stands in and the game loads on without it
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: 'block', viewport: { width: 852, height: 393 } });
  const first = await ctx.newPage();
  let give = () => {}; const held = new Promise<void>((r) => { give = r; });
  await first.route('**/brand/squad.webp', async (r) => { await held; await r.abort(); });
  await first.goto('./?boot=hold', { waitUntil: 'commit' });
  await first.waitForFunction(() => (window as any).__aural?.texturesReady?.(), null, { timeout: 60000 });
  await expect(first.locator('#boot .b-pic img.in')).toHaveCount(0);
  give(); // (it never comes; a page still waiting for a picture can't be photographed)
  await first.screenshot({ path: 'test-results/screens/loading-first.png' });
  await ctx.close();
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('./?boot=hold');
  await expect(page.locator('#boot .b-pic img.in')).toHaveCount(1);
  await page.waitForTimeout(1500);
  await tipUp();
  await page.screenshot({ path: 'test-results/screens/loading-small.png' });
  expect(errors).toEqual([]);
});

test('save data: a backup file brings everything back on a new install, and a bad file changes nothing', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const at = Date.UTC(2026, 11, 23, 12);
  const mine: Record<string, string> = {
    'aural.setup': '1', 'aural.name': 'Sriracha', 'aural.finishes': '{"0":2}', 'aural.map': 'kora',
    'aural.profile': JSON.stringify({ agent: 5, xp: 9000, seenXp: 9000, matches: 41, wins: 22, kills: 300, deaths: 200, heads: 90, rounds: 0, best: 20, mvps: 3, modes: {}, recent: [{ kind: 'ffa', map: 'kora', won: 1, k: 20, d: 9, at }], daily: { day: '', list: [] } }),
  };
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript((m) => {
    if (!sessionStorage.getItem('put')) { sessionStorage.setItem('put', '1'); for (const k in m) localStorage.setItem(k, m[k]); }
    // the share sheet, which a test browser hasn't got
    const w = window as any; w.__shared = []; w.__cancel = false;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: { files: File[] }) => { if (w.__cancel) throw new DOMException('', 'AbortError'); w.__shared.push([Object.keys(d).join(), d.files[0].name, await d.files[0].text()]); } });
  }, mine);
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.evaluate(() => { const t = (window as any).__aural.tuning; t.gyro.sensitivity = 3.1; });
  await page.locator('.ss-act[data-a=settings]').click();
  await page.locator('.st-cat[data-cat=save]').click();
  const row = page.locator('.settings .st-row[data-id=back-up]');
  await expect(page.locator('.settings .sv-now')).toContainText('Sriracha');
  await expect(row.locator('.st-status')).toHaveText('No backup yet');
  await expect(page.locator('.settings .st-resetcat')).toBeHidden();
  await page.screenshot({ path: 'test-results/screens/save-settings.png' });
  await page.evaluate(() => { (window as any).__cancel = true; });
  await row.locator('button').click();
  await expect(row.locator('.st-status')).toHaveText('Not saved');
  await page.evaluate(() => { (window as any).__cancel = false; });
  await row.locator('button').click();
  await expect(row.locator('.st-status')).toContainText('Last backup');
  await page.screenshot({ path: 'test-results/screens/save-done.png' });
  const [[keys, name, text]] = await page.evaluate(() => (window as any).__shared as string[][]);
  expect(keys).toBe('files');
  expect(name).toMatch(/^Aural save \d{4}-\d\d-\d\d\.json$/);
  const old: Record<string, string> = JSON.parse(text).data;

  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 852, height: 393 }, baseURL: test.info().project.use.baseURL });
  // the notice after a restore never runs behind the loading screen
  await ctx.addInitScript(() => { new MutationObserver(() => { if (document.querySelector('.sv-toast') && document.getElementById('boot')) (window as any).__hidden = true; }).observe(document, { childList: true, subtree: true }); });
  const fresh = await ctx.newPage(), bad: string[] = [];
  fresh.on('pageerror', (e) => bad.push(e.message));
  await fresh.goto('./');
  await fresh.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await fresh.screenshot({ path: 'test-results/screens/save-first.png' });
  await fresh.locator('.fs-restore').click();
  await fresh.screenshot({ path: 'test-results/screens/save-empty.png' });
  const held = () => fresh.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const before = await held();
  const pick = async (body: string) => {
    const [ch] = await Promise.all([fresh.waitForEvent('filechooser'), fresh.locator('.sv-save [data-a=pick]').click()]);
    await ch.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) });
  };
  for (const wrong of ['hello', text.slice(0, -60)]) {
    await pick(wrong);
    await expect(fresh.locator('.sv .bad')).toBeVisible();
    await expect(fresh.locator('.sv [data-a=go]')).toBeHidden();
    expect(await held()).toBe(before);
  }
  await fresh.screenshot({ path: 'test-results/screens/save-bad.png' });
  // a text copy from before save files, as an iPhone handed it back: its start in small letters
  await fresh.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => { throw new Error('no'); } } }); });
  await fresh.locator('.sv [data-a=old]').click();
  await fresh.locator('.sv-line').fill('aural-copy-1:' + Buffer.from(JSON.stringify(old)).toString('base64'));
  await expect(fresh.locator('.sv-save')).toContainText('Sriracha');
  await expect(fresh.locator('.sv footer p')).toContainText('small error');
  await fresh.locator('.sv [data-a=close]').click();
  expect(await held()).toBe(before);

  await fresh.locator('.fs-restore').click();
  await pick(text);
  await expect(fresh.locator('.sv-save')).toContainText('Sriracha');
  await fresh.screenshot({ path: 'test-results/screens/save-ready.png' });
  await Promise.all([fresh.waitForEvent('load', { timeout: 60000 }), fresh.locator('.sv [data-a=go]').click()]);
  await fresh.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 90000 });
  await expect(fresh.locator('.sv-toast')).toContainText('Welcome back, Sriracha');
  expect(await fresh.evaluate(() => !!(window as any).__hidden)).toBe(false);
  await fresh.screenshot({ path: 'test-results/screens/save-after.png' });
  await expect(fresh.locator('.fs')).toHaveCount(0);
  await expect(fresh.locator('.lb-me-txt b')).toHaveText('Sriracha');
  const now = await fresh.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('aural.'))));
  for (const k in old) if (k !== 'aural.profile') expect(now[k], k).toBe(old[k]);
  expect(Number(now['aural.backup'])).toBe(Date.parse(JSON.parse(text).savedAt));
  const p = JSON.parse(now['aural.profile']); expect([p.xp, p.matches, p.agent, p.kills]).toEqual([9000, 41, 5, 300]);
  expect(bad).toEqual([]);
  await ctx.close();
  expect(errors).toEqual([]);
});

test('sharp paint: the detailed walls go up to the GPU a bit a frame and look like the first ones, only sharper', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5, null, { timeout: 90000 });
  await page.evaluate(() => {
    const a = (window as any).__aural;
    a.gfx.scene.traverse((o: any) => { if (o.material?.uniforms?.uHiOn) (window as any).__walls = o.material.uniforms; });
  });
  await page.waitForFunction(() => (window as any).__walls.uHiOn.value === 1, null, { timeout: 240000 });
  const colour = (on: number) => page.evaluate((v) => {
    const a = (window as any).__aural, gl = a.gfx.renderer.getContext() as WebGL2RenderingContext;
    (window as any).__walls.uHiOn.value = v;
    a.stepFrames(1, 0.01);
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), sum = [0, 0, 0];
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k];
    return { mean: sum.map((x) => x / (w * h)), error: gl.getError() };
  }, on);
  const soft = await colour(0);
  await page.screenshot({ path: 'test-results/screens/paint-first.png' });
  const sharp = await colour(1);
  await page.screenshot({ path: 'test-results/screens/paint-sharp.png' });
  console.log('PAINT', JSON.stringify({ soft, sharp }));
  expect(sharp.error).toBe(0);
  expect(soft.mean[0]).toBeGreaterThan(20);
  for (let k = 0; k < 3; k++) expect(Math.abs(sharp.mean[k] - soft.mean[k])).toBeLessThan(6);
  expect(errors).toEqual([]);
});

test('one go: nothing comes between the world and the gun in hand, and the picture is the same to the pixel', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 640, height: 300 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10, null, { timeout: 90000 });
  // drawn by hand, one moment three times over: watched, as it is, and the way it was, with the world's picture resolved by itself
  await page.evaluate(() => { const a = (window as any).__aural; a.gfx.look = { ...a.gfx.look, maxDpr: 1 }; a.gfx.resize(); a.stepFrames(3); });
  const log = await page.evaluate(() => {
    const g = (window as any).__aural.gfx, gl = g.renderer.getContext(), log: string[] = [], undo: (() => void)[] = [];
    const watch = (k: string, name: string) => { const own = Object.getOwnPropertyDescriptor(gl, k), was = gl[k]; gl[k] = function (...a: unknown[]) { log.push(name); return was.apply(gl, a); }; undo.push(() => { if (own) Object.defineProperty(gl, k, own); else delete gl[k]; }); };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) watch(k, 'draw');
    // (the switches that get through to the browser)
    const bind = g.reallyBind; g.reallyBind = (t: number, f: unknown) => { if (log[log.length - 1] !== 'switch') log.push('switch'); bind(t, f); };
    g.render(g.lastOverlay); g.reallyBind = bind; for (const u of undo) u();
    const first = log.indexOf('draw'), next = log.indexOf('switch', first);
    return { gun: !!g.lastOverlay, samples: g.rt.samples, inOneGo: next - first, all: log.filter((x) => x === 'draw').length };
  });
  expect(log.gun).toBe(true); expect(log.samples).toBe(4);
  // and where the browser can take a triangle's first corner for the whole of it, it does
  expect(await page.evaluate(() => { const gl = (window as any).__aural.gfx.renderer.getContext(), e = gl.getExtension('WEBGL_provoking_vertex'); return !e || gl.getParameter(e.PROVOKING_VERTEX_WEBGL) === e.FIRST_VERTEX_CONVENTION_WEBGL; })).toBe(true);
  // everything but the copy to the screen, without a switch among it
  expect(log.all).toBeGreaterThan(10); expect(log.inOneGo).toBe(log.all - 1);
  const same = await page.evaluate(() => {
    const g = (window as any).__aural.gfx, gl = g.renderer.getContext() as WebGL2RenderingContext;
    const shot = () => { g.render(g.lastOverlay); const p = new Uint8Array(g.width * g.height * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, g.width, g.height, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const now = shot(); g.apart = true; const was = shot(); g.apart = false;
    let differ = 0, lit = 0; for (let i = 0; i < now.length; i++) { if (now[i] !== was[i]) differ++; if (now[i] > 40) lit++; }
    return { differ, lit: lit / now.length };
  });
  expect(same.lit).toBeGreaterThan(0.3); expect(same.differ).toBe(0);
  await page.evaluate(() => (window as any).__aural.stepFrames(0));
  expect(errors).toEqual([]);
});

test('smoothness: the gyro turns the view evenly, and the last minute of play has its figures', async ({ page }) => {
  test.setTimeout(700_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => localStorage.setItem('aural:tools', '1')); // the figures are among the test tools
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10, null, { timeout: 90000 });
  // the gyro turns the view evenly although the frames' own times wobble
  const steps = await page.evaluate(() => {
    const a = (window as any).__aural, out: number[] = [], T = 1000 / 60;
    a.tuning.gyro.mode = 'always'; a.tuning.gyro.sensitivity = 1; a.controls.gyroActive = true; a.gfx.forceScale = 0.15;
    let off = 0;
    for (let i = 0; i < 330; i++) {
      const next = [1, 1, 3, 3, 4, 4, 2, 2, 0, 0][i % 10], ms = T + next - off; off = next;
      a.controls.gyroRs.push(a.lastFrame() + ms - next - 3, 100, 0);
      const y0 = a.viewNow().yaw; a.stepFrames(1, ms); let d = a.viewNow().yaw - y0; if (d < -3) d += 2 * Math.PI;
      if (i > 150) out.push((d * 180) / Math.PI);
    }
    a.stepFrames(0);
    return out;
  });
  for (const s of steps) expect(Math.abs(s - 100 / 60)).toBeLessThan(0.12);
  await page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  await page.locator('.settings .st-cat[data-cat=tools]').click();
  await page.locator('.settings .st-row', { hasText: 'Your last minute of play' }).locator('button').click();
  const figures = JSON.parse(await page.locator('.bench-modal textarea').inputValue());
  expect(figures.play).toBe(true);
  // (the first second counts too, before the game knows the screen's beat)
  expect(figures.gyro.stepChangeDeg).toBeLessThan(figures.gyro.stepChangeOldWay * 0.7);
  // how evenly the world moved, and how long the page and the graphics chip went on after a frame
  expect(figures.worldMovedMs.leaps).toBeGreaterThanOrEqual(0);
  expect(figures.pageAfterMs['p50 p95 p99 max'].length).toBe(4);
  await page.screenshot({ path: 'test-results/screens/smoothness-figures.png' });
  await page.locator('.bench-modal [data-a=close]').click();
  expect(errors).toEqual([]);
});

test('settings: categories, presets with apply and revert, advanced view, saving and resets', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await page.locator('.ss-act[data-a=settings]').click();
  const st = page.locator('.settings');
  await expect(st).toBeVisible();
  await expect(st.locator('.st-cat')).toHaveCount(7);
  await page.screenshot({ path: 'test-results/screens/settings-gameplay.png' });
  // a switch applies and saves at once, and marks the row as changed
  await st.locator('.st-row[data-id=dmg] .st-switch').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.game.damageNumbers)).toBe(false);
  await expect(st.locator('.st-row[data-id=dmg]')).toHaveClass(/mod/);
  // a changed setting has its own way back, and a way to take that back
  const dmg = st.locator('.st-row[data-id=dmg]');
  await page.screenshot({ path: 'test-results/screens/settings-reset.png' });
  await expect(dmg.locator('.st-reset')).toHaveText('Reset');
  await dmg.locator('.st-reset').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.game.damageNumbers)).toBe(true);
  await expect(dmg.locator('.st-reset')).toHaveText('Undo');
  await page.screenshot({ path: 'test-results/screens/settings-undo.png' });
  await dmg.locator('.st-reset').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.game.damageNumbers)).toBe(false);
  await expect(st.locator('.st-row[data-id=spread] .st-reset')).toBeHidden();
  // graphics: on at once, and said so in a line; what this screen can't show is there, but not to be picked
  const quality = st.locator('.st-row[data-id=quality]');
  await st.locator('.st-cat[data-cat=graphics]').click();
  await expect(quality.locator('button.on')).toHaveAttribute('data-v', 'high');
  await expect(st.locator('.st-row[data-id=fps] .st-seg button')).toHaveText(['30', '60', '90', '120']);
  await expect(st.locator('.st-row[data-id=fps]')).toContainText('Your screen goes up to 60');
  // all of it in sight at once, on the smallest screen this runs at
  await expect(st.locator('.st-row[data-id=adjust] .st-switch')).toBeInViewport({ ratio: 1 });
  await expect(st.locator('.st-row[data-id=fps] button[data-v="120"]')).toBeDisabled();
  await expect(st.locator('.st-row[data-id=msaa] .st-switch')).toHaveClass(/on/);
  await expect(st.locator('.st-row[data-id=adjust] .st-switch')).not.toHaveClass(/on/);
  await page.screenshot({ path: 'test-results/screens/settings-graphics.png' });
  await quality.locator('button[data-v=low]').click();
  expect(await page.evaluate(() => { const r = (window as any).__aural.tuning.render; return [r.maxDpr, r.msaa, r.dynamicResolution]; })).toEqual([1.5, false, false]);
  await expect(quality.locator('button.on')).toHaveAttribute('data-v', 'low');
  await expect(st.locator('.st-now')).toHaveCount(0); // nothing to say while the picture is the one picked
  // its Reset, and back
  await quality.locator('.st-reset').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.render.maxDpr)).toBe(2);
  await quality.locator('.st-reset').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.render.maxDpr)).toBe(1.5);
  // (Medium, not Ultra: CI's software renderer would crawl at 3x pixels after the reload below)
  await quality.locator('button[data-v=medium]').click();
  // a slider: field of view
  const fov = st.locator('.st-row[data-id=fov] input');
  await fov.evaluate((el: HTMLInputElement) => { el.value = '110'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  expect(await page.evaluate(() => (window as any).__aural.tuning.camera.hfov)).toBe(110);
  // advanced: the granular rows appear, and no page that changes the guns
  await st.locator('.st-mode button[data-m=adv]').click();
  await expect(st.locator('.st-row[data-id=dpr]')).toBeVisible();
  await expect(st.locator('.st-cat')).toHaveCount(7); await expect(st).not.toContainText('Developer');
  await page.screenshot({ path: 'test-results/screens/settings-graphics-advanced.png' });
  await st.locator('.st-row[data-id=dpr]').scrollIntoViewIfNeeded(); await page.locator('.st-body').evaluate((b) => { b.scrollTop = (b.querySelector('.st-advgroup') as HTMLElement).offsetTop - b.offsetTop; });
  await page.screenshot({ path: 'test-results/screens/settings-graphics-advanced-2.png' });
  await st.locator('.st-cat[data-cat=controls]').click();
  await page.screenshot({ path: 'test-results/screens/settings-controls-advanced.png' });
  await st.locator('.st-mode button[data-m=std]').click();
  await expect(st.locator('.st-row[data-id=dpr]')).toHaveCount(0);
  // saved across a reload
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.tuning, null, { timeout: 60000 });
  const kept = await page.evaluate(() => { const t = (window as any).__aural.tuning; return { dmg: t.game.damageNumbers, msaa: t.render.msaa, fov: t.camera.hfov }; });
  expect(kept).toEqual({ dmg: false, msaa: false, fov: 110 });
  // reset one category, then everything
  await page.waitForFunction(() => (window as any).__aural.bootDone(), null, { timeout: 60000 });
  await page.locator('.ss-act[data-a=settings]').click();
  await st.locator('.st-resetcat').click();
  expect(await page.evaluate(() => (window as any).__aural.tuning.game.damageNumbers)).toBe(true);
  expect(await page.evaluate(() => (window as any).__aural.tuning.camera.hfov)).toBe(110);
  await st.locator('.st-resetall').click();
  await expect(st.locator('.st-modal')).toHaveClass(/on/);
  await st.locator('.st-modal [data-a=yes]').click();
  const reset = await page.evaluate(() => { const t = (window as any).__aural.tuning; return { msaa: t.render.msaa, fov: t.camera.hfov }; });
  expect(reset).toEqual({ msaa: true, fov: 100 });
  await st.locator('.st-close').click();
  await expect(st).toBeHidden();
  expect(errors).toEqual([]);
});

test('peek and crouch: the buttons lean the view out and crouch it down (mixed peek toggles on a tap)', async ({ page }) => {
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const y0 = await page.evaluate(() => (window as any).__aural.sim.player.pos.y);
  const tap = async (sel: string, id: number) => {
    const b = (await page.locator(sel).boundingBox())!;
    // (down and up in one go: on a slow machine a tap over two calls is a long press)
    await page.evaluate(([id, clientX, clientY]) => { for (const t of ['pointerdown', 'pointerup'])
      document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(t, { clientX, clientY, pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true })); }, [id, b.x + b.width / 2, b.y + b.height / 2]);
  };
  await tap('.hud-leanR', 51);
  await page.waitForFunction(() => Math.abs((window as any).__aural.sim.player.lean - 1) < 1e-3, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/peek-right.png' });
  await tap('.hud-leanR', 52);
  await page.waitForFunction(() => (window as any).__aural.sim.player.lean === 0, null, { timeout: 15000 });
  await tap('.hud-crouch', 53);
  await page.waitForFunction(() => (window as any).__aural.sim.player.crouch === 1, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/crouch.png' });
  const p = await page.evaluate(() => (window as any).__aural.sim.player.pos.y);
  expect(Math.abs(p - y0)).toBeLessThan(0.05); // the feet stay put; only the eye drops
  expect(errors).toEqual([]);
});

test('the start screen on every map, at iPhone 15 size with its notch margins (screenshots)', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 852, height: 393 });
  // the longest mode name on the match card
  await page.addInitScript(() => { localStorage.setItem('aural.menu', JSON.stringify({ kind: 'tdm', size: 5 })); });
  // a phone held sideways, Dynamic Island on the left: iOS reports 59 px each side and 21 px at the bottom
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  for (const id of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
    await page.goto(`./?map=${id}`);
    await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.menuFrames() > 3, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/screens/lobby-${id}.png` });
  }
  expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
});

test('the start screen switches maps', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.map-chip.on')).toHaveText(/piazza/i);
  await page.locator('.lb-change').click();
  await page.locator('.map-chip[data-map=bazaar]').click();
  await page.waitForFunction(() => (window as any).__aural?.mapId === 'bazaar');
  await expect(page.locator('.map-chip.on')).toHaveText(/bazaar/i);
  await page.locator('.lb-change').click();
  await page.locator('.mode-card[data-kind=strike]').click();
  await page.locator('.lb-done').click();
  await page.locator('.start-screen .play').click();
  await page.waitForFunction(() => (window as any).__aural.sim.match !== null);
  expect(errors).toEqual([]);
});

test('strike 5 v 5: plant the charge, it shows and the clock turns into the fuse', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./?autostart=match&size=5');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const m0 = await page.evaluate(() => (window as any).__aural.match());
  expect(m0.kind).toBe('strike');
  expect(await page.evaluate(() => (window as any).__aural.sim.actors.length)).toBe(10);
  // skip the buy phase, then stand on site A out of harm's way
  await page.evaluate(() => { const a = (window as any).__aural; a.matchHud.setShop(false); a.sim.match.phaseEnd = a.sim.tick + 1; });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/strike-live.png' });
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim, nav = sim.nav;
    sim.you.godMode = true;
    for (const b of sim.actors) if (b.brain) { b.brain = null; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; }
    let k = 0; for (; k < nav.x.length; k++) if (nav.y[k] < 0.5 && sim.siteAt(nav.x[k], nav.z[k]) === 0) break;
    const p = sim.player; p.pos.set(nav.x[k], nav.y[k] + 0.1, nav.z[k]); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
  });
  await expect(page.locator('.m-act.show')).toHaveCount(1, { timeout: 10000 });
  // CI renders in software at a few frames a second, so make the plant quick
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.rules.plantS = 0.5; a.act(true); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/strike-planting.png' });
  await page.waitForFunction(() => (window as any).__aural.match().charge === 2, null, { timeout: 60000 });
  await page.evaluate(() => (window as any).__aural.act(false));
  // look down at the charge
  await page.evaluate(() => { const a = (window as any).__aural, p = a.sim.player; p.pos.z += 2.2; p.prevPos.copy(p.pos); a.setView(0, -0.6); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/strike-planted.png' });
  const d = await page.evaluate(() => (window as any).__aural.draws());
  console.log('strike draws', JSON.stringify(d));
  expect(d.draws).toBeLessThanOrEqual(100);
  expect(errors).toEqual([]);
});

test('team deathmatch and free-for-all start live, with teammates drawn apart from enemies', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?autostart=match&mode=tdm&size=5&gun=2');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  let m = await page.evaluate(() => (window as any).__aural.match());
  expect(m.kind).toBe('tdm');
  expect(m.phase).toBe(1);
  expect(await page.evaluate(() => (window as any).__aural.sim.you.w.gun[0])).toBe(2);
  // look along your spawn at your squad
  await page.evaluate(() => { const a = (window as any).__aural; a.setView(Math.PI / 2, 0); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/screens/tdm-squad.png' });
  const v = await page.evaluate(() => (window as any).__aural.bots());
  expect(v.allies).toBeGreaterThan(0);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'test-results/screens/tdm-live.png' });
  await page.goto('./?autostart=match&mode=ffa');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  m = await page.evaluate(() => (window as any).__aural.match());
  expect(m.kind).toBe('ffa');
  expect(await page.evaluate(() => (window as any).__aural.sim.actors.length)).toBe(8);
  await page.waitForTimeout(8000);
  await page.screenshot({ path: 'test-results/screens/ffa-live.png' });
  const d = await page.evaluate(() => (window as any).__aural.draws());
  console.log('ffa draws', JSON.stringify(d));
  expect(d.draws).toBeLessThanOrEqual(100);
  expect(errors).toEqual([]);
});

test('modes: Strike length chips, and the gun picker on the death screen in team deathmatch', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await page.locator('.lb-change').click();
  await page.locator('.mode-card[data-kind=strike]').click();
  await expect(page.locator('.len-chip[data-len=full]')).toBeVisible();
  await page.locator('.len-chip[data-len=full]').click();
  await expect(page.locator('.play-sub')).toHaveText(/Full/);
  await expect(page.locator('.mode-card[data-kind=strike] .mode-len')).toHaveText(/15/);
  await page.screenshot({ path: 'test-results/screens/start-screen-strike-full.png' });
  await page.locator('.lb-done').click();
  await page.locator('.start-screen .play').click();
  await page.waitForFunction(() => (window as any).__aural.sim.match !== null);
  expect(await page.evaluate(() => (window as any).__aural.sim.match.rules.winRounds)).toBe(7);

  await page.goto('./?autostart=match&mode=tdm&size=3');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim;
    sim.match.rules.respawnS = 30; // stay down long enough to look at the picker
    const foe = sim.actors.find((b: any) => b.squad === 1);
    sim.kill(sim.you, foe, false);
  });
  await expect(page.locator('.mu-pick.on')).toHaveCount(1, { timeout: 10000 });
  await page.locator('.mu-gun[data-item="35"]').dispatchEvent('pointerdown');
  await page.waitForFunction(() => (window as any).__aural.sim.you.nextGun === 3, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/tdm-death-picker.png' });
  // leaving a page mid-load cancels its late sharp-texture fetches; WebKit logs that as an error, which isn't a game fault
  expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
});

/** a four-finger layout read off a player's own iPhone 15 screenshot: x, y in the play area, size in cm */
const CLAW: Record<string, [number, number, number]> = {
  fireLeft: [0.154, 0.195, 1.77], ads: [0.781, 0.202, 1.72], fire: [0.843, 0.727, 1.61], jump: [0.966, 0.607, 1.00], crouch: [0.730, 0.900, 0.91],
  reload: [0.679, 0.769, 0.81], swap: [0.500, 0.900, 0.87], ability: [0.610, 0.900, 0.87], walk: [0.310, 0.900, 0.77], leanL: [0.699, 0.404, 0.74],
  leanR: [0.781, 0.446, 0.74], joystick: [0.144, 0.768, 1.91], settings: [0.970, 0.061, 0.72], debug: [0.030, 0.061, 0.72],
};
// every pair of things a match can put on the screen, in his own layout and in each built-in one
test('nothing touches in a match: every pair of buttons and readouts keeps clear (iPhone 15 size)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  await page.goto('./?autostart=match&mode=tdm&size=4&map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
  for (const layout of ['his', 0, 1, 2, 3] as (string | number)[]) {
    const there = await page.evaluate(([claw, layout]) => {
      const a = (window as any).__aural, q = (s: string) => document.querySelector<HTMLElement>(s)!;
      if (layout === 'his') for (const [id, [x, y, size]] of Object.entries(claw as Record<string, number[]>)) Object.assign(a.tuning.hud[id], { x, y, size, visible: true });
      else if ((layout as number) >= a.hud.presetCount) return false; else a.hud.usePreset(layout);
      a.hud.layout();
      const now = performance.now();
      // the longest of everything: four kills with long names, the objective line, a phase, a streak, a notice, the plant button
      for (let i = 0; i < 4; i++) a.combatHud.kill(now, 'Kestrel the Third', 'Montgomery Jones', true, i === 0, false, true, 7);
      a.combatHud.callout(now, 5, true, 'Kestrel'); a.combatHud.notice(now, 'Out of ammo: pick up a gun');
      q('.m-obj').textContent = 'Charge down on A · defuse it'; q('.m-phase').textContent = 'Team deathmatch · first to 50';
      a.radar.place(); a.combatHud.placeFeed(); a.matchHud.setAct(0, 0); a.matchHud.setAct(3, 0, 'Longshot');
      return true;
    }, [CLAW, layout] as const);
    if (!there) continue;
    await page.waitForTimeout(500); // the kill's name has popped in and settled
    const r = await page.evaluate(() => {
      const q = (s: string) => document.querySelector<HTMLElement>(s)!, mh = (window as any).__aural.matchHud;
      mh.setAct(0, 0); mh.setAct(3, 0, 'Longshot'); // the match takes it away again each frame
      const parts: { n: string; b: boolean; l: number; t: number; r: number; m: number; round: number }[] = [];
      const add = (n: string, e: HTMLElement, b: boolean) => {
        const o = e.getBoundingClientRect(); if (o.width <= 0 || getComputedStyle(e).display === 'none') return;
        // a fire button wears a ring 6 px out; the kill mark is a circle well inside its canvas
        const g = n === 'fire' || n === 'fireLeft' ? 6 : n === '.c-mark' ? -11 : 0;
        parts.push({ n, b, l: o.left - g, t: o.top - g, r: o.right + g, m: o.bottom + g, round: getComputedStyle(e).borderTopLeftRadius === '50%' || n === '.c-mark' ? o.width / 2 + g : 0 });
      };
      document.querySelectorAll<HTMLElement>('.hud-btn').forEach((e) => { if (getComputedStyle(e).visibility !== 'hidden') add(e.dataset.id!, e, true); });
      for (const s of ['.radar', '.c-feed', '.m-bar', '.c-hp', '.c-ammo', '.m-obj', '.m-phase', '.c-callout', '.c-mark', '.c-notice', '.c-reload', '.m-act']) add(s, q(s), false);
      const gap = (p: typeof parts[0], o: typeof parts[0]) => {
        const dx = Math.max(p.l + p.round - (o.r - o.round), o.l + o.round - (p.r - p.round)), dy = Math.max(p.t + p.round - (o.m - o.round), o.t + o.round - (p.m - p.round));
        return (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) - p.round - o.round;
      };
      const strip = ['.m-bar', '.c-hp', '.c-ammo'], out: string[] = [], near: string[] = [];
      parts.forEach((p, i) => parts.slice(0, i).forEach((o) => {
        if (p.b && o.b) return; // where the buttons sit is the player's own choice
        if (strip.includes(p.n) && strip.includes(o.n)) return; // one strip, side by side
        if (p.n === '.c-mark' && o.n === '.c-callout') return; // the mark and its own words
        const g = gap(p, o);
        if (g < 3) out.push(`${p.n} and ${o.n}: ${g.toFixed(1)}`); else if (g < 8) near.push(`${p.n} and ${o.n}: ${g.toFixed(1)}`);
      }));
      return { out, near, feed: q('.c-feed').dataset.n };
    });
    await page.screenshot({ path: `test-results/screens/clear-${layout}.png` });
    console.log(`layout ${layout}: feed rows ${r.feed}, close ${JSON.stringify(r.near)}`);
    expect.soft(r.out, `layout ${layout}`).toEqual([]);
    if (layout === 'his') expect.soft(r.near.filter((n) => /radar|feed/.test(n))).toEqual([]);
  }
});

for (const [map, x, y, z, yaw, pitch] of [['piazza', 0, 0.1, 18, 0, 0.02], ['hanabi', -3.5, 0.1, 38, 0, 0.03]] as [string, number, number, number, number, number][]) {
  test(`play screens on ${map}: the match HUD, the kill feed, the scoreboard and coming back (iPhone 15 size)`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 852, height: 393 });
    await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
    await page.goto(`./?autostart=match&mode=tdm&size=4&map=${map}`);
    await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10);
    await page.waitForFunction(() => (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 60000 });
    const shot = (n: string) => page.screenshot({ path: `test-results/screens/play-${map}-${n}.png` });
    await page.evaluate(([claw, x, y, z, yaw, pitch]) => {
      const a = (window as any).__aural, sim = a.sim, p = sim.you;
      for (const [id, [hx, hy, size]] of Object.entries(claw as Record<string, number[]>)) Object.assign(a.tuning.hud[id], { x: hx, y: hy, size, visible: true });
      a.hud.layout(); a.radar.place(); a.combatHud.placeFeed();
      p.godMode = true;
      const s = sim.player; s.pos.set(x, y, z); s.prevPos.copy(s.pos); s.vel.set(0, 0, 0); a.setView(yaw, pitch);
      // everyone else stands still: two of theirs down the street, a teammate close by
      sim.actors.forEach((b: any, i: number) => {
        if (b === p) return;
        b.brain = null; b.godMode = true; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0;
        const ally = b.squad === p.squad, d = ally ? 4 + i * 2.5 : 9 + i * 1.5, side = ally ? -1.4 - i * 0.4 : 0.6 + (i % 3) * 1.1;
        b.s.pos.set((x as number) - Math.sin(yaw as number) * d + Math.cos(yaw as number) * side, y, (z as number) - Math.cos(yaw as number) * d - Math.sin(yaw as number) * side); b.s.prevPos.copy(b.s.pos); b.s.vel.set(0, 0, 0); b.cmd.yaw = (yaw as number) + Math.PI * (ally ? 0 : 1);
      });
      sim.match.score[0] = 37; sim.match.score[1] = 34; sim.match.phaseEnd = sim.tick + 87 * 60;
    }, [CLAW, x, y, z, yaw, pitch] as const);
    await page.waitForTimeout(700);
    await shot('hud');
    // every button is whole on the screen, clear of the camera cut-out, whatever the layout asks for
    const cut = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.hud-btn')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight); }).map((e) => e.dataset.id));
    expect(await cut()).toEqual([]);
    const off = await page.evaluate(() => { const a = (window as any).__aural, j = a.tuning.hud.jump, was = j.x; j.x = 1; a.hud.layout(); const r = document.querySelector('.hud-jump')!.getBoundingClientRect(); j.x = was; a.hud.layout(); return r.right - innerWidth; });
    expect(off).toBeLessThanOrEqual(0);
    if (map === 'piazza') {
      // by the fountain on site A, where a shop sign once stood on a block of cover
      const go = (v: number[]) => page.evaluate(([px, pz, w]) => { const a = (window as any).__aural, s = a.sim.player; s.pos.set(px, 0.1, pz); s.prevPos.copy(s.pos); s.vel.set(0, 0, 0); a.setView(w, 0.02); }, v);
      await go([-17, -25, 0.14]);
      await page.waitForTimeout(700);
      await shot('site-a');
      await go([x, z, yaw]);
      await page.waitForTimeout(500);
    }
    // a few kills, by different guns, one of them yours and to the head
    await page.evaluate(() => {
      const a = (window as any).__aural, sim = a.sim, p = sim.you, foes = sim.actors.filter((b: any) => b.squad !== p.squad), pals = sim.actors.filter((b: any) => b.squad === p.squad && b !== p);
      sim.match.rules.respawnS = 30;
      const arm = (b: any, g: number) => { b.w.owned |= 1; b.w.gun[0] = g; b.w.slot = 0; };
      [[pals[0], 4], [foes[0], 3], [pals[1], 12], [foes[1], 8]].forEach(([b, g]: any) => arm(b, g));
      sim.kill(foes[3], pals[0], false); sim.kill(pals[2], foes[0], true); sim.kill(foes[2], p, true);
      sim.actors.forEach((b: any, i: number) => { b.kills += [14, 9, 11, 6, 12, 8, 9, 5][i % 8]; b.deaths += [7, 9, 10, 11, 8, 12, 9, 10][i % 8]; });
      p.hp = 28; p.w.mag[0] = 4;
    });
    // slow machines draw a few frames a second: wait until the new rows have slid in
    await page.waitForFunction((f) => (window as any).__aural.stats.totalFrames > f + 5, await page.evaluate(() => (window as any).__aural.stats.totalFrames));
    await shot('feed');
    // the players' own names are whole, even where the feed has the least room
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.c-feed-row:not(.gone) b')].filter((b) => b.offsetWidth && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([]);
    // nothing written on the screen lies under the camera cut-out, on a button or on other readouts
    const clash = await page.evaluate(() => {
      const box = (q: string) => document.querySelector(q)!.getBoundingClientRect(), out: string[] = [];
      const reads: [string, DOMRect][] = ['.c-hp', '.m-bar', '.c-ammo', '.radar', '.c-feed'].map((q) => [q, box(q)]);
      reads.forEach(([q, r], i) => {
        if (r.left < 59 || r.right > innerWidth - 8 || r.top < 0) out.push(`${q} runs off the safe part ${Math.round(r.left)}..${Math.round(r.right)}`);
        for (let j = 0; j < i; j++) { const o = reads[j][1]; if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > 1 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 1) out.push(`${q} over ${reads[j][0]}`); }
        document.querySelectorAll<HTMLElement>('.hud-btn').forEach((e) => { const o = e.getBoundingClientRect(); 
          let over = o.width > 0 && Math.min(r.right, o.right) - Math.max(r.left, o.left) > 2 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 2;
          // a round button only fills its circle, not the corners of its box
          if (over && getComputedStyle(e).borderRadius.startsWith('50')) { const cx = (o.left + o.right) / 2, cy = (o.top + o.bottom) / 2; over = Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)) < o.width / 2 - 2; }
          if (over) out.push(`${q} over ${e.dataset.id}`);
        });
      });
      return out;
    });
    expect(clash).toEqual([]);
    await page.locator('.m-bar').dispatchEvent('pointerdown');
    await page.waitForTimeout(300);
    await shot('board');
    await page.locator('.m-board').dispatchEvent('pointerdown');
    await page.evaluate(() => {
      const a = (window as any).__aural, sim = a.sim, p = sim.you, foe = sim.actors.find((b: any) => b.squad !== p.squad && b.alive);
      sim.match.rules.respawnS = 3; foe.hp = 31; p.godMode = false; sim.kill(p, foe, true); sim.match.rules.respawnS = 30; p.respawnAt = sim.tick + 170;
    });
    await expect(page.locator('.mu-pick.on')).toHaveCount(1, { timeout: 10000 });
    await page.locator('.mu-gun').nth(1).dispatchEvent('pointerdown');
    await page.waitForTimeout(350);
    await shot('down');
    // every gun is a target a thumb can hit, and none lies under the stick or the right fire button
    const picks = await page.evaluate(() => {
      const hit = (e: Element) => e.getBoundingClientRect(), g = [...document.querySelectorAll('.mu-gun')].map(hit), k = ['fire', 'joystick'].map((id) => hit(document.querySelector(`.hud-${id}`)!));
      return { small: g.filter((r) => r.width < 44 || r.height < 44).length, under: g.filter((r) => k.some((o) => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top)).length };
    });
    expect(picks).toEqual({ small: 0, under: 0 });
    expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
  });
}

test('retake: the charge is down at the start, pick a loadout card, then retake', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?autostart=match&mode=retake&size=3');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const m0 = await page.evaluate(() => (window as any).__aural.match());
  expect(m0.kind).toBe('retake');
  expect(m0.charge).toBe(2);
  // hold the loadout screen open long enough to look at it
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.phaseEnd = a.sim.tick + 60 * 30; });
  await expect(page.locator('.mu-deck.on')).toHaveCount(1, { timeout: 10000 });
  await expect(page.locator('.m-money.on')).toHaveCount(0);
  await page.locator('.mu-card[data-card="1"]').dispatchEvent('pointerdown');
  await page.waitForFunction(() => (window as any).__aural.sim.you.card === 1, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/screens/retake-cards.png' });
  await page.locator('.mu-ready').dispatchEvent('pointerdown');
  // Ready cuts the wait to 3 s of game time; CI's software renderer runs game time slowly, so finish it here
  await page.waitForFunction(() => (window as any).__aural.match().left <= 3.05, null, { timeout: 30000 });
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.phaseEnd = a.sim.tick + 1; });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1, null, { timeout: 30000 });
  await expect(page.locator('.mu-deck.on')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/retake-live.png' });
  expect(errors).toEqual([]);
});

test('duel: 1 v 1 inside the fence, and the menu fits all seven modes', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await expect(page.locator('.mode-card')).toHaveCount(7);
  await page.locator('.lb-change').click();
  await page.locator('.mode-card[data-kind=duel]').click();
  await expect(page.locator('.size-chip[data-size="2"]')).toBeVisible();
  await expect(page.locator('.size-chip[data-size="5"]')).toBeHidden();
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'test-results/screens/start-screen-duel.png' });
  // every card's name is on screen (the list fits a phone held sideways)
  for (const k of ['strike', 'retake', 'duel', 'tdm', 'ffa', 'ladder', 'practice']) await expect(page.locator(`.mode-card[data-kind=${k}] b`)).toBeInViewport();
  // no mode's sideways name runs into its mark
  expect(await page.evaluate(() => [...document.querySelectorAll('.lb-mode:not(.on)')].filter((m) => m.querySelector('.lb-mode-v')!.getBoundingClientRect().top < m.querySelector('.lb-emb')!.getBoundingClientRect().bottom).map((m) => m.textContent))).toEqual([]);
  // every map is in sight in every mode, whole, beside the match's options and never under them
  for (const k of ['strike', 'ffa', 'ladder', 'practice', 'duel']) {
    await page.locator(`.mode-card[data-kind=${k}]`).click(); await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/screens/maps-${k}.png` });
    expect(await page.evaluate(() => { const o = document.querySelector('.lb-opts')!.getBoundingClientRect(), side = o.width ? o.left : innerWidth; return [...document.querySelectorAll('.lb-map')].filter((m) => { const r = m.getBoundingClientRect(); return r.width > 90 && r.left >= 0 && r.right <= side && r.top >= 0 && r.bottom <= innerHeight && m.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).length; }), k).toBe(8);
  }

  await page.goto('./?autostart=match&mode=duel&size=1');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  const m0 = await page.evaluate(() => (window as any).__aural.match());
  expect(m0.kind).toBe('duel');
  expect(await page.evaluate(() => (window as any).__aural.sim.actors.length)).toBe(2);
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.match.phaseEnd = a.sim.tick + 1; });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1, null, { timeout: 30000 });
  // walk to the fence and look along it
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim, r = sim.match.arena, p = sim.player;
    for (const b of sim.actors) if (b.brain) { b.brain = null; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; }
    sim.you.godMode = true;
    p.pos.x = r[0] + 2; p.prevPos.copy(p.pos); a.setView(Math.PI / 2 + 0.5, 0);
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/screens/duel-fence.png' });
  // up against the fence on a side that runs into buildings: the fence stops at the walls, nothing flickers on them
  for (const [k, side] of [[0, 'x0'], [1, 'z0']] as const) {
    await page.evaluate((k) => {
      const a = (window as any).__aural, r = a.sim.match.arena, p = a.sim.player;
      const x = k === 0 ? r[0] + 2.5 : (r[0] + r[2]) / 2, z = k === 0 ? (r[1] + r[3]) / 2 : r[1] + 2.5;
      p.pos.x = x; p.pos.z = z; p.prevPos.copy(p.pos);
      a.setView(k === 0 ? Math.PI / 2 + 0.5 : 0.5, 0.05);
    }, k);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/screens/duel-fence-${side}.png` });
  }
  const d = await page.evaluate(() => (window as any).__aural.draws());
  console.log('duel draws', JSON.stringify(d));
  expect(errors).toEqual([]);
});

test('gameplay rules: guns drop and can be taken, endless spare ammo in deathmatch, watching a teammate after a Strike death', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./?autostart=match&size=3');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await page.evaluate(() => { const a = (window as any).__aural; a.matchHud.setShop(false); a.sim.match.phaseEnd = a.sim.tick + 1; });
  await page.waitForFunction(() => (window as any).__aural.match().phase === 1);
  // a foe with a rifle dies a few metres in front of you: its rifle lies on the floor
  await page.evaluate(() => {
    const a = (window as any).__aural, sim = a.sim;
    sim.you.godMode = true;
    for (const b of sim.actors) if (b.brain) { b.brain = null; b.cmd.buttons = 0; b.cmd.moveX = 0; b.cmd.moveY = 0; }
    const foe = sim.actors.find((b: any) => b.squad !== 0);
    const p = sim.player;
    foe.s.pos.set(p.pos.x - Math.sin(p.yaw) * 3, p.pos.y, p.pos.z - Math.cos(p.yaw) * 3); foe.s.prevPos.copy(foe.s.pos); foe.safe.copy(foe.s.pos);
    foe.w.owned = 3; foe.w.gun[0] = 0; foe.w.mag[0] = 20; foe.w.reserve[0] = 50;
    sim.kill(foe, sim.actors[1], false);
    a.setView(p.yaw, -0.45);
  });
  expect(await page.evaluate(() => (window as any).__aural.sim.drops.count())).toBe(1);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/rules-drop.png' });
  // you have only a pistol (round 1): walking onto it picks it up
  await page.evaluate(() => {
    const sim = (window as any).__aural.sim, d = sim.drops, p = sim.player;
    let i = 0; while (!d.active[i]) i++;
    p.pos.set(d.x[i], d.y[i] + 0.1, d.z[i] + 0.3); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
  });
  await page.waitForFunction(() => (window as any).__aural.sim.you.w.has(0), null, { timeout: 10000 });
  expect(await page.evaluate(() => (window as any).__aural.sim.you.w.gun[0])).toBe(0);
  await expect(page.locator('.c-notice.on')).toHaveCount(1, { timeout: 5000 });
  // die with a teammate alive: after a moment the view is theirs
  await page.evaluate(() => { const sim = (window as any).__aural.sim; sim.you.godMode = false; sim.kill(sim.you, sim.actors.find((b: any) => b.squad !== 0), false);
    // CI draws a few frames a second: skip the short pause before the camera moves over
    sim.you.diedAt = sim.tick - 200; });
  await expect(page.locator('.c-death.spectate')).toHaveCount(1, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/rules-spectate.png' });
  // team deathmatch: the spare ammo reads as endless
  await page.goto('./?autostart=match&mode=tdm&size=3');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  await expect(page.locator('.c-res')).toHaveText('∞', { timeout: 10000 });
  expect(errors).toEqual([]);
});

test('gun ladder: eight players, a kill moves you up the guns', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?autostart=match&mode=ladder');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  expect((await page.evaluate(() => (window as any).__aural.match())).kind).toBe('ladder');
  expect(await page.evaluate(() => (window as any).__aural.sim.actors.length)).toBe(8);
  const g0 = await page.evaluate(() => (window as any).__aural.sim.you.w.current);
  await page.evaluate(() => {
    const sim = (window as any).__aural.sim;
    for (let i = 1; i <= 2; i++) sim.kill(sim.actors[i], sim.you, false);
  });
  await page.waitForFunction((g) => (window as any).__aural.sim.you.w.current !== g, g0, { timeout: 10000 });
  expect(await page.evaluate(() => (window as any).__aural.sim.you.ladderStep)).toBe(1);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/screens/ladder-next-gun.png' });
  expect(errors).toEqual([]);
});

test('in-match hud at iPhone 15 safe-area size: the minimap keeps off the buttons, aimed in with a red dot', async ({ page }) => {
  test.setTimeout(240_000);
  // the iPhone 15 in landscape: 852x393, iOS reports 59 px each side and 21 px at the bottom,
  // turned counterclockwise so the Dynamic Island is on the left
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  await page.goto('./?autostart=match&mode=ladder');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10);
  // a custom layout like his: the left fire button up in the top-left corner where the minimap sits
  await page.evaluate(() => {
    const a = (window as any).__aural;
    const f = document.querySelector<HTMLElement>('.hud-fireLeft')!;
    const r = a.radar.el.getBoundingClientRect();
    f.style.left = `${r.left - 10}px`; f.style.top = `${r.top}px`;
    a.radar.place();
    const sim = a.sim; sim.you.godMode = true;
    sim.kill(sim.actors[1], sim.actors[2], true);
    sim.kill(sim.actors[3], sim.you, false);
  });
  const clash = await page.evaluate(() => {
    const r = (window as any).__aural.radar.el.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('.hud-btn')].filter((b) => {
      const q = b.getBoundingClientRect();
      return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top;
    }).map((b) => b.dataset.id);
  });
  expect(clash).toEqual([]);
  await page.screenshot({ path: 'test-results/screens/hud-iphone.png' });
  const hornet = await page.evaluate(() => (window as any).__aural.sim.defs.findIndex((d: any) => /hornet/i.test(d.name)));
  if (hornet >= 0) {
    await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, hornet);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), hornet, { timeout: 20000 });
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'test-results/screens/hud-iphone-ads.png' });
  }
  // the match-over screen: everything inside the screen, the match bar hidden behind it
  await page.evaluate(() => {
    const a = (window as any).__aural;
    const names = [['Echo', 'Tiffin', 17, 6], ['Dax', 'Nilnil', 10, 11], ['Onyx', 'B4', 10, 11], ['Nyx', 'Shutter', 9, 10],
      ['You', 'Riff', 8, 13], ['Vale', 'Hustle', 7, 7], ['Kestrel', 'Drizzle', 7, 7], ['Flint', 'Floatie', 5, 8]] as const;
    const rows = names.map(([name, agent, kills, deaths], i) => ({ name, agent, kills, deaths, alive: true, squad: i, you: name === 'You' }));
    a.matchHud.matchOver(0, '#5 of 8', 8, 13, 'Echo won on gun 9 of 15', rows, true);
    a.matchHud.overXp({ gain: 290, before: 640, after: 930, parts: [['Match', 120], ['8 kills', 160], ['1 headshots', 10]] });
  });
  await page.waitForTimeout(2800);
  const vp = page.viewportSize()!;
  for (const sel of ['.m-over-btns button', '.m-over h1', '.m-mvp', '.m-over-r']) {
    const boxes = await page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    for (const [l, t, r, b] of boxes) { expect(l).toBeGreaterThanOrEqual(59); expect(t).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(vp.width); expect(b).toBeLessThanOrEqual(vp.height); }
  }
  expect(await page.locator('.match').evaluate((e) => getComputedStyle(e).visibility)).toBe('hidden');
  await page.screenshot({ path: 'test-results/screens/over-iphone.png' });
  expect(errors).toEqual([]);
});

test('smooth play: nothing new compiles or uploads mid-match after the start warm-up, one resolve a frame', async ({ page }) => {
  test.setTimeout(300_000);
  const run = async (q: string) => {
    await page.goto(`./?autostart=match&mode=tdm${q}`);
    await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 20, null, { timeout: 120000 });
    const before = await page.evaluate(() => {
      const a = (window as any).__aural, i = a.gfx.renderer.info;
      return { programs: i.programs.length, textures: i.memory.textures, geometries: i.memory.geometries, warmMs: Math.round(a.warmMs()) };
    });
    // a fight: shoot, kill a few (guns drop, the feed and effects fire), throw a smoke, look all around
    await page.evaluate(() => {
      const a = (window as any).__aural, sim = a.sim; sim.you.godMode = true;
      a.controls.fireHeld = true;
      for (let i = 1; i < 4; i++) sim.kill(sim.actors[i], sim.you, i === 2);
    });
    for (let k = 0; k < 8; k++) {
      await page.evaluate((k) => (window as any).__aural.setView(k * 0.8, -0.1), k);
      await page.waitForTimeout(700);
    }
    await page.evaluate(() => { const a = (window as any).__aural; a.controls.fireHeld = false; a.controls.ads = true; });
    await page.waitForTimeout(1500);
    const r0 = await page.evaluate(() => (window as any).__aural.gfx.resolves);
    const f0 = await page.evaluate(() => (window as any).__aural.stats.totalFrames);
    await page.waitForTimeout(1500);
    const after = await page.evaluate((r0f0) => {
      const a = (window as any).__aural, i = a.gfx.renderer.info;
      return { programs: i.programs.length, textures: i.memory.textures, geometries: i.memory.geometries,
        resolvesPerFrame: +((a.gfx.resolves - r0f0[0]) / Math.max(1, a.stats.totalFrames - r0f0[1])).toFixed(2) };
    }, [r0, f0]);
    return { before, after };
  };
  const cold = await run('&nowarm');
  const warm = await run('');
  console.log('SMOOTH cold', JSON.stringify(cold), 'warm', JSON.stringify(warm));
  expect(warm.after.programs).toBe(warm.before.programs);
  expect(warm.after.resolvesPerFrame).toBeLessThanOrEqual(1.05);
  expect(errors).toEqual([]);
});

test('first-person arms on a pistol, an SMG, a rifle and a shotgun, hip and aimed, and a smoke up close (iPhone 15 size)', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10 && (window as any).__aural.vm.armsTriangles > 0, null, { timeout: 120000 });
  for (const name of ['Ember', 'Hornet', 'Tempest', 'Bulwark']) {
    const g = await page.evaluate((name) => {
      const a = (window as any).__aural, p = a.sim.you, g = a.sim.defs.findIndex((d: any) => d.name === name);
      a.controls.ads = false; p.godMode = true;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
      a.setView(0.4, -0.05);
      return g;
    }, name);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    // the swap animation plays out over a few frames (CI draws about one a second)
    const f0 = await page.evaluate(() => (window as any).__aural.stats.totalFrames);
    await page.waitForFunction((f0) => (window as any).__aural.stats.totalFrames > f0 + 12, f0, { timeout: 60000 });
    await page.screenshot({ path: `test-results/screens/arms-${name}-hip.png` });
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/screens/arms-${name}-ads.png` });
  }
  // a smoke a few metres ahead
  await page.evaluate(() => {
    const a = (window as any).__aural, p = a.sim.player, t = a.sim.tick;
    a.controls.ads = false;
    a.setView(0, 0);
    a.sim.smokes.cast(1, t, p.pos.x, p.pos.y + 1.5, p.pos.z, p.pos.x, p.pos.y, p.pos.z - 7);
  });
  await page.waitForFunction(() => { const a = (window as any).__aural, s = a.sim.smokes; for (let i = 0; i < s.cap; i++) if (s.size(i, a.sim.tick) > 0.95) return true; return false; }, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/screens/smoke-close.png' });
  expect(errors).toEqual([]);
});

test('left fire button only fires: dragging on it leaves the crosshair, the right one still aims', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 10, null, { timeout: 60000 });
  await page.evaluate(() => { const a = (window as any).__aural; a.tuning.hud.fireLeft.visible = true; a.hud.layout(); a.setView(0, 0); });
  await page.waitForTimeout(400);
  const centre = (sel: string) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const touch = (type: string, x: number, y: number, id: number) => page.evaluate(([type, x, y, id]) => {
    document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(type as string, { clientX: x as number, clientY: y as number, pointerId: id as number, pointerType: 'touch', bubbles: true, cancelable: true }));
  }, [type, x, y, id]);
  const view = () => page.evaluate(() => { const p = (window as any).__aural.sim.player; return { y: p.yaw, p: p.pitch }; });
  const drag = async (sel: string, id: number) => {
    const c = await centre(sel);
    await touch('pointerdown', c.x, c.y, id);
    for (let i = 1; i <= 6; i++) { await touch('pointermove', c.x + i * 12, c.y + i * 5, id); await page.waitForTimeout(30); }
    expect(await page.evaluate(() => (window as any).__aural.controls.fireHeld)).toBe(true);
    await touch('pointerup', c.x + 72, c.y + 30, id);
    await page.waitForTimeout(300);
  };
  const a0 = await view();
  await drag('.hud-fireLeft', 11);
  const a1 = await view();
  console.log('LEFT FIRE DRAG', JSON.stringify([a0, a1]));
  expect(Math.abs(a1.y - a0.y)).toBeLessThan(0.002);
  await drag('.hud-fire', 12);
  const a2 = await view();
  expect(Math.abs(a2.y - a1.y)).toBeGreaterThan(0.02);
  // the player can turn it back on in Settings
  await page.evaluate(() => { (window as any).__aural.tuning.fire.leftDrag = true; });
  await drag('.hud-fireLeft', 13);
  expect(Math.abs((await view()).y - a2.y)).toBeGreaterThan(0.02);
});

/** Holds the game's own code back until the phone has been turned, the way a slow start on a phone does. */
async function turnWhileLoading(page: Page, from: [number, number], to: [number, number], remembered: boolean): Promise<{ before: string; portrait: boolean; rot: boolean; w: number; h: number; lobby: number }> {
  await page.setViewportSize({ width: from[0], height: from[1] });
  await page.addInitScript((r) => { (window as any).__forceCoarse = true; if (r && !sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('aural.playTurned', '1'); } }, remembered);
  let go = () => {}; const held = new Promise<void>((r) => { go = r; });
  await page.route(/assets\/.*\.js/, async (r) => { await held; await r.continue(); });
  await page.goto('./', { waitUntil: 'commit' });
  await page.waitForFunction(() => !!document.getElementById('boot'));
  const before = await page.evaluate(() => document.documentElement.className);
  await page.setViewportSize({ width: to[0], height: to[1] });
  await page.waitForTimeout(200);
  go();
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 90_000 });
  await page.waitForTimeout(1200);
  return page.evaluate((before) => { const c = document.documentElement.classList, g = (window as any).__aural.gfx; return { before, portrait: c.contains('portrait'), rot: c.contains('rot'), w: g.width, h: g.height, lobby: document.querySelectorAll('.lobby').length }; }, before);
}
test('turning the phone while it opens: upright to landscape lands in the game, no turn screen left', async ({ page }) => {
  test.setTimeout(180_000);
  const s = await turnWhileLoading(page, [393, 852], [852, 393], false);
  await page.screenshot({ path: 'test-results/screens/turned-while-opening.png' });
  expect(s.before).toContain('portrait');
  expect(s).toMatchObject({ portrait: false, rot: false, lobby: 1 });
  expect(s.w).toBeGreaterThan(s.h);
  await expect(page.locator('.rotate-overlay')).toBeHidden();
  // a quick tilt and back during a match leaves nothing waiting either
  await page.evaluate(() => (window as any).__aural.startMatch());
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(150);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => document.documentElement.classList.contains('portrait'))).toBe(false);
  expect(errors).toEqual([]);
});
test('turning the phone while it opens: with Play anyway remembered, landscape is just landscape', async ({ page }) => {
  test.setTimeout(180_000);
  const s = await turnWhileLoading(page, [393, 852], [852, 393], true);
  expect(s.before).toContain('rot');
  expect(s).toMatchObject({ portrait: false, rot: false, lobby: 1 });
  expect(s.w).toBeGreaterThan(s.h);
  expect(errors).toEqual([]);
});
test('turning the phone while it opens: landscape to upright asks to be turned', async ({ page }) => {
  test.setTimeout(180_000);
  const s = await turnWhileLoading(page, [852, 393], [393, 852], false);
  expect(s.before).not.toMatch(/portrait|rot/);
  expect(s).toMatchObject({ portrait: true, rot: false });
  await expect(page.locator('.rotate-overlay')).toBeVisible();
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(500);
  await expect(page.locator('.rotate-overlay')).toBeHidden();
  expect(errors).toEqual([]);
});

test('phone held upright asks to be turned; Play anyway turns the game; real landscape clears it', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.addInitScript(() => { (window as any).__forceCoarse = true; (window as any).__safe = [59, 0, 34, 0]; localStorage.setItem('aural.name', 'technosrijan'); });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  const cls = () => page.evaluate(() => ({ rot: document.documentElement.classList.contains('rot'), portrait: document.documentElement.classList.contains('portrait') }));
  expect(await cls()).toEqual({ rot: false, portrait: true });
  await expect(page.locator('.rotate-overlay')).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/screens/turn-prompt.png' });
  await page.locator('.ro-anyway').click();
  await page.waitForFunction(() => document.documentElement.classList.contains('rot'));
  expect((await cls()).portrait).toBe(false);
  await expect(page.locator('.rotate-overlay')).toBeHidden();
  const g = await page.evaluate(() => { const a = (window as any).__aural; return { w: a.gfx.width, h: a.gfx.height }; });
  expect(g.w).toBeGreaterThan(g.h);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/screens/turn-anyway-lobby.png' });
  // a long name's plate keeps clear of the squadmates' plates and the party seats
  const boxes = await page.evaluate(() => {
    const r = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
    return { plates: [...document.querySelectorAll('.lb-plate')].filter((e) => getComputedStyle(e).opacity !== '0').map(r),
      party: r(document.querySelector('.lb-party')!) };
  });
  const hit = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  console.log('PLATES', JSON.stringify(boxes));
  for (let i = 0; i < boxes.plates.length; i++) {
    expect(hit(boxes.plates[i], boxes.party)).toBe(false);
    for (let j = i + 1; j < boxes.plates.length; j++) expect(hit(boxes.plates[i], boxes.plates[j])).toBe(false);
  }
  // turned to real landscape: plain landscape, and the choice is forgotten
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('rot'));
  expect(await cls()).toEqual({ rot: false, portrait: false });
  expect(await page.evaluate(() => localStorage.getItem('aural.playTurned'))).toBeNull();
  // and upright again asks again
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForFunction(() => document.documentElement.classList.contains('portrait'));
  expect((await cls()).rot).toBe(false);
});

test('phone held upright: the game turns to landscape, and touches, the stick and the buttons follow', async ({ page }) => {
  test.setTimeout(240_000);
  // an iPhone 15 upright: 393 x 852, the island at the top (59 px) and the home bar at the bottom (34 px)
  await page.setViewportSize({ width: 393, height: 852 });
  await page.addInitScript(() => { (window as any).__forceRotate = true; (window as any).__safe = [59, 0, 34, 0]; });
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.menuFrames() > 3, null, { timeout: 60000 });
  expect(await page.evaluate(() => document.documentElement.classList.contains('rot'))).toBe(true);
  const g = await page.evaluate(() => { const a = (window as any).__aural; return { w: a.gfx.width, h: a.gfx.height }; });
  expect(g.w).toBeGreaterThan(g.h);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/screens/upright-lobby.png' });
  await page.goto('./?autostart');
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 10, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/upright-match.png' });
  // a thumb on the fire button, at the place on the glass where the turned button shows
  const fire = await page.locator('.hud-fire').evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const touch = (type: string, x: number, y: number, id: number) => page.evaluate(([type, x, y, id]) => {
    document.getElementById('input-layer')!.dispatchEvent(new PointerEvent(type as string, { clientX: x as number, clientY: y as number, pointerId: id as number, pointerType: 'touch', bubbles: true, cancelable: true }));
  }, [type, x, y, id]);
  await touch('pointerdown', fire.x, fire.y, 7);
  expect(await page.evaluate(() => (window as any).__aural.controls.fireHeld)).toBe(true);
  await touch('pointerup', fire.x, fire.y, 7);
  // the reticle still sits where the shot goes with the page turned: a magnified optic and a sniper scope
  for (const name of ['Quill', 'Verdict', 'Longshot']) {
    const g = await page.evaluate((n) => (window as any).__aural.sim.defs.findIndex((d: any) => d.name === n), name);
    await page.evaluate((g) => {
      const a = (window as any).__aural, p = a.sim.you;
      a.controls.ads = false; p.godMode = true;
      p.w.owned |= 1; p.w.gun[0] = g; p.w.slot = 0; a.sim.refillGuns(p); p.w.equipT = 0; p.w.reloadT = 0;
    }, g);
    await page.waitForFunction((g) => (window as any).__aural.vm.has(g), g, { timeout: 20000 });
    await page.evaluate(() => { (window as any).__aural.controls.ads = true; });
    await page.waitForFunction(() => (window as any).__aural.vm.adsWeight > 0.99, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await expectAimAtShot(page, `${name}, page turned`);
    await page.screenshot({ path: `test-results/screens/upright-sight-${name}.png` });
  }
  await page.evaluate(() => { const a = (window as any).__aural; a.controls.ads = false; a.sim.you.w.slot = 1; });
  await page.waitForFunction(() => (window as any).__aural.vm.adsWeight < 0.01, null, { timeout: 30000 });
  // a swipe across the middle of the game (down the glass, since the page is turned) turns the view, not tilts it
  const sx = 200, sy = 430;
  const view = () => page.evaluate(() => { const p = (window as any).__aural.sim.player; return { y: p.yaw, p: p.pitch }; });
  await page.evaluate(() => (window as any).__aural.setView(0, 0));
  await page.waitForTimeout(500);
  const before = await view();
  await touch('pointerdown', sx, sy, 8);
  for (let i = 1; i <= 6; i++) await touch('pointermove', sx, sy + i * 12, 8);
  await touch('pointerup', sx, sy + 72, 8);
  await page.waitForTimeout(800);
  const after = await view();
  console.log('UPRIGHT look', JSON.stringify(before), JSON.stringify(after));
  expect(Math.abs(after.y - before.y)).toBeGreaterThan(0.02);
  expect(Math.abs(after.p - before.p)).toBeLessThan(Math.abs(after.y - before.y) * 0.3);
  // (going to ./?autostart cuts off the lobby's late pictures; WebKit words that as an access control error)
  expect(errors.filter((e) => !/access control checks/.test(e))).toEqual([]);
});

test('first time on a phone: control setup shows once, sets the layout, gyro and look speed', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 852, height: 393 } });
  const page = await ctx.newPage();
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await expect(page.locator('.fs')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/screens/first-run.png' });
  // everything fits without scrolling on an iPhone 15
  expect(await page.locator('.fs-box').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await page.locator('.fs [data-v="3f"]').click();
  await page.locator('.fs [data-v="ads"]').click();
  await page.locator('.fs [data-v="15"]').click();
  await page.locator('.fs-go').click();
  await expect(page.locator('.fs')).toHaveCount(0);
  const t = await page.evaluate(() => { const t = (window as any).__aural.tuning; return { jump: t.hud.jump.x, left: t.hud.fireLeft.visible, gyro: t.gyro.mode, look: t.look.sensitivity }; });
  expect(t).toEqual({ jump: 0.88, left: true, gyro: 'ads', look: 15 });
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  await expect(page.locator('.fs')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__aural.tuning.gyro.mode)).toBe('ads');
  await ctx.close();
});

/**
 * What the player sees now, top to bottom: which screens show anything, and whose is each point of the screen.
 * hud: any of the fight (buttons, radar, crosshair, score); alien: what a finger would hit that isn't the top screen's.
 */
async function onScreen(page: Page, top: string): Promise<{ screens: string[]; hud: boolean; alien: string[] }> {
  return page.evaluate((top) => {
    const shown = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (e as any).checkVisibility({ opacityProperty: true, visibilityProperty: true }); });
    const all: Record<string, string> = { lobby: '.lobby .lb-tabs, .lobby .play', friends: '.fr', settings: '.settings', customise: '.hud-editbar', over: '.m-over', setup: '.fs', restore: '.sv' };
    const alien = new Set<string>();
    if (top) for (let i = 1; i < 14; i++) for (let j = 1; j < 8; j++) {
      const e = document.elementFromPoint((innerWidth * i) / 14, (innerHeight * j) / 8);
      if (e && !e.closest(top) && e.tagName !== 'CANVAS' && e !== document.body && e !== document.documentElement) alien.add(String(e.className || e.tagName));
    }
    return { screens: Object.keys(all).filter((k) => shown(all[k])), hud: shown('.hud-btn') || shown('.radar') || shown('#crosshair') || shown('.m-bar') || shown('.c-status'), alien: [...alien] };
  }, top);
}
const ticks = (page: Page) => page.evaluate(() => { const s = (window as any).__aural.sim; return { tick: s.tick, match: s.match?.kind ?? null }; });
async function iphone(page: Page): Promise<void> {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: 90 }); });
}

test('every screen from the lobby: one at a time, no match behind, and the way back is where you came from', async ({ page }) => {
  test.setTimeout(300_000);
  await iphone(page);
  await page.addInitScript(() => { if (!sessionStorage.getItem('fresh')) { sessionStorage.setItem('fresh', '1'); localStorage.clear(); } }); // a new phone
  await page.goto('./?sig=local');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  let n = 0;
  const see = async (name: string, top: string, screens: string[], hud = false) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `test-results/screens/walk-${String(++n).padStart(2, '0')}-${name}.png` });
    expect(await onScreen(page, top), name).toEqual({ screens, hud, alien: [] });
    expect(await ticks(page), name).toEqual({ tick: 0, match: null });
  };
  // the first time: the set-up card over the lobby, restore over that and back
  await see('setup', '.fs', ['lobby', 'setup']);
  await page.locator('.fs-restore').click();
  await see('setup-restore', '.sv', ['lobby', 'setup', 'restore']);
  await page.locator('.sv [data-a=close]').click();
  await see('setup-again', '.fs', ['lobby', 'setup']);
  await page.locator('.fs-go').click();
  await see('lobby', '.lobby', ['lobby']);
  for (const tab of ['agents', 'armory', 'career', 'play']) {
    await page.locator(`.lb-tabs [data-tab=${tab}]`).dispatchEvent('click');
    await see(tab, '.lobby', ['lobby']);
  }
  await page.locator('.lb-change').dispatchEvent('click');
  await see('modes', '.lobby', ['lobby']);
  await page.locator('.lb-done').dispatchEvent('click');
  // Customise from the lobby's own button, and back
  await page.locator('.ss-act[data-a=controls]').dispatchEvent('click');
  await see('customise', '#input-layer, .hud-editbar, .hud-card, #hud', ['customise'], true);
  await page.locator('.hud-editbar [data-a=done]').click();
  await see('customise-done', '.lobby', ['lobby']);
  // Settings, every section, then Customise from there: Done comes back to the same section
  await page.locator('.ss-act[data-a=settings]').dispatchEvent('click');
  for (const cat of ['gameplay', 'graphics', 'audio', 'interface', 'help', 'save', 'controls']) {
    await page.locator(`.st-cat[data-cat=${cat}]`).click();
    await see(`settings-${cat}`, '.settings', ['lobby', 'settings']);
  }
  await page.locator('.st-row[data-id=layout] .st-btn').click();
  await see('settings-customise', '#input-layer, .hud-editbar, .hud-card, #hud', ['customise'], true);
  await page.locator('.hud-editbar [data-a=done]').click();
  await see('settings-customise-done', '.settings', ['lobby', 'settings']);
  await expect(page.locator('.st-cat.on')).toHaveAttribute('data-cat', 'controls');
  await page.locator('.st-close').click();
  await see('settings-closed', '.lobby', ['lobby']);
  // friends: the first screen, back, a room, back with the room open, the room again, and out of it
  await page.locator('.ss-act[data-a=friends]').first().dispatchEvent('click');
  await page.locator('.fr [data-a=menu]').waitFor({ timeout: 20000 });
  await see('friends', '.fr', ['friends']);
  await expect(page.locator('.fr [data-a=menu]')).toHaveText('Back to lobby');
  await page.locator('.fr [data-a=menu]').click();
  await see('friends-back', '.lobby', ['lobby']);
  await page.locator('.ss-act[data-a=friends]').first().dispatchEvent('click');
  await page.locator('.fr [data-a=host]').click();
  await page.locator('.fr-code').waitFor({ timeout: 20000 });
  await see('room', '.fr', ['friends']);
  await page.locator('.fr [data-a=menu]').click();
  await see('room-lobby', '.lobby', ['lobby']);
  await page.locator('.ss-act[data-a=controls]').dispatchEvent('click');
  await see('room-customise', '#input-layer, .hud-editbar, .hud-card, #hud', ['customise'], true);
  await page.locator('.hud-editbar [data-a=done]').click();
  await page.locator('.lb-change').dispatchEvent('click');
  await see('room-again', '.fr', ['friends']);
  await page.locator('.fr [data-a=leave]').click();
  await see('room-left', '.fr', ['friends']);
  await page.locator('.fr [data-a=menu]').click();
  await see('lobby-last', '.lobby', ['lobby']);
  expect(errors).toEqual([]);
});

test('every screen from a match: settings and customise come back to it, leaving and the end go to the lobby', async ({ page }) => {
  test.setTimeout(300_000);
  await iphone(page);
  await page.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60000 });
  let n = 0;
  const see = async (name: string, top: string, screens: string[], hud: boolean, match: string | null) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `test-results/screens/walk-m${String(++n).padStart(2, '0')}-${name}.png` });
    expect(await onScreen(page, top), name).toEqual({ screens, hud, alien: [] });
    expect((await ticks(page)).match, name).toBe(match);
  };
  const gear = () => page.evaluate(() => (window as any).__aural.controls.onAction('settings'));
  await playMode(page, 'tdm');
  await page.waitForTimeout(1500);
  await see('match', '', [], true, 'tdm');
  await gear();
  await page.locator('.st-cat[data-cat=controls]').click();
  await see('match-settings', '.settings', ['settings'], true, 'tdm');
  await page.locator('.st-row[data-id=layout] .st-btn').click();
  await see('match-customise', '', ['customise'], true, 'tdm');
  await page.locator('.hud-editbar [data-a=done]').click();
  await see('match-back', '', [], true, 'tdm');
  await leaveMatch(page);
  await see('left', '.lobby', ['lobby'], false, null);
  expect(await leftBehind(page)).toEqual([]);
  // Customise after a match has been played: still no match, and back to the lobby
  await page.locator('.ss-act[data-a=controls]').dispatchEvent('click');
  await see('later-customise', '#input-layer, .hud-editbar, .hud-card, #hud', ['customise'], true, null);
  await page.locator('.hud-editbar [data-a=done]').click();
  await see('later-lobby', '.lobby', ['lobby'], false, null);
  // the friends screen after a match, which had the fight behind it
  await page.locator('.ss-act[data-a=friends]').first().dispatchEvent('click');
  await page.locator('.fr [data-a=menu]').waitFor({ timeout: 20000 });
  await see('later-friends', '.fr', ['friends'], false, null);
  await page.locator('.fr [data-a=menu]').click();
  await see('later-friends-back', '.lobby', ['lobby'], false, null);
  // a match played to its end
  await playMode(page, 'ffa');
  await page.evaluate(() => { const s = (window as any).__aural.sim, m = s.match; m.phaseEnd = s.tick + 1; });
  await expect(page.locator('.m-over')).toHaveClass(/on/, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await see('over', '', ['over'], false, 'ffa');
  await expect(page.locator('.m-over-btns [data-a=menu]')).toHaveText('Lobby');
  await page.locator('.m-over-btns [data-a=menu]').dispatchEvent('click');
  await see('over-lobby', '.lobby', ['lobby'], false, null);
  expect(await leftBehind(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('lawn: the grass and earth on every map that has it, straight down and across (pictures for review)', async ({ page }) => {
  test.setTimeout(300_000);
  await iphone(page);
  for (const [map, x, z] of [['piazza', -35, 24.5], ['jantar', 5, 4.5], ['hanabi', 20, 15.6], ['cayo', 5, 44.5], ['bazaar', 20, 20]] as const) {
    await page.goto(`./?autostart&map=${map}&nowarm`);
    await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5 && (window as any).__aural.texturesReady(), null, { timeout: 60000 });
    await page.evaluate(([x, z]) => { const a = (window as any).__aural, p = a.sim.player; a.tuning.game.godMode = true; p.pos.set(x, 0.1, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); document.body.classList.add('lab-nohud'); }, [x, z] as const);
    for (const [name, pitch] of [['down', -1.35], ['across', -0.32]] as const) {
      await page.evaluate((p) => (window as any).__aural.setView(0.6, p), pitch);
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `test-results/screens/lawn-${map}-${name}.png` });
    }
  }
  expect(errors).toEqual([]);
});

test('staged: the lobby on every map, alone, with friends and up close (pictures for review)', async ({ page }) => {
  test.setTimeout(1500_000);
  await iphone(page);
  const seen: string[] = [];
  for (const map of ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj']) {
    await page.goto(`./?map=${map}`);
    await page.waitForFunction(() => (window as any).__aural?.bootDone?.() && (window as any).__aural.texturesReady() && (window as any).__aural.bots().agents, null, { timeout: 90000 });
    if (await page.locator('.fr-skip, .fr-later').count()) await page.locator('.fr-skip, .fr-later').first().click();
    const shot = async (name: string) => { const n = await page.evaluate(() => (window as any).__aural.menuFrames()); await page.waitForFunction((k) => (window as any).__aural.menuFrames() > k, n + 12, { timeout: 90000 }); await page.screenshot({ path: `test-results/screens/staged-${map}-${name}.png` }); };
    await page.waitForFunction(() => { let on = false; (window as any).__aural.gfx.scene.traverse((o: any) => { if (o.name === 'world' && o.material.uniforms?.uHiOn?.value) on = true; }); return on; }, null, { timeout: 120000 });
    await shot('alone');
    const d = await page.evaluate(() => (window as any).__aural.draws());
    console.log(`lobby ${map}: ${d.draws} draws, ${d.tris} triangles`);
    expect(d.tris).toBeLessThan(420_000);
    // drawn at the screen's own sharpness, with the sharp pictures in and a shadow under your agent
    expect(await page.evaluate(() => { const g = (window as any).__aural.gfx; let on = 0; g.scene.traverse((o: any) => { if (o.name === 'lobby-shadow' && o.visible) on++; }); return [g.width / innerWidth, on]; })).toEqual([3, 1]);
    // your whole team: the same five places on every map, everyone between the panels
    await page.evaluate(() => (window as any).__aural.lobbyParty([4, 6, 1, 7], ['Riju', 'Arnab the Great', 'Sohini', 'Dev']));
    await shot('squad');
    expect(await page.evaluate(() => (window as any).__aural.onStage())).toBe(5);
    const five = await page.evaluate(() => { const r = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
      return { plates: [...document.querySelectorAll('.lb-plate')].map(r), others: ['.lb-daily', '.lb-party', '.lb-change', '.lobby .play'].map((q) => r(document.querySelector(q)!)), at: (window as any).__aural.squadAt(), d: (window as any).__aural.draws() }; });
    console.log(`squad ${map}: ${five.d.draws} draws, ${five.d.tris} triangles, at ${JSON.stringify(five.at)}`);
    const meet = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    five.plates.forEach((p, k) => { five.others.forEach((o) => expect(meet(p, o), `name ${k} on ${map}`).toBe(false)); five.plates.slice(k + 1).forEach((q) => expect(meet(p, q)).toBe(false)); });
    seen.push(JSON.stringify(five.at)); // where each of the five stands on the screen
    expect(seen[seen.length - 1]).toBe(seen[0]);
    await page.evaluate(() => (window as any).__aural.lobbyParty([]));
    if (map === 'jantar' || map === 'relay') { await page.locator('.lb-tabs [data-tab=agents]').click(); await shot('agents'); }
  }
  // a match is drawn as it always was, and has none of this in it
  await page.locator('.lb-tabs [data-tab=play]').click();
  await page.locator('.lobby .play').click();
  await page.waitForFunction(() => (window as any).__aural.stats.totalFrames > 5, null, { timeout: 120000 });
  expect(await page.evaluate(() => { const g = (window as any).__aural.gfx; let on = 0; g.scene.traverse((o: any) => { if (o.name === 'lobby-shadow' && o.visible) on++; }); return [g.width / innerWidth, on]; })).toEqual([2, 0]);
  expect(errors).toEqual([]);
});
