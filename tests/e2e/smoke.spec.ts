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
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});

test('loads, shows the start screen, starts on tap', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.start-btn')).toBeVisible();
  await expect(page.locator('canvas#game')).toHaveCount(1);
  await page.locator('.start-btn').click();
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
  expect(info.tris).toBeLessThanOrEqual(250_000);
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
  const r = await page.evaluate(() => {
    const a = (window as any).__aural;
    return { yaw: a.sim.player.yaw, text: document.getElementById('debug')!.textContent };
  });
  expect(r.yaw).toBeGreaterThan(yaw0 + 0.02); // dragged left on the fire button: turned left
  await page.waitForTimeout(300);
  const shots = await page.evaluate(() => /shots (\d+)/.exec(document.getElementById('debug')!.textContent!)?.[1]);
  expect(Number(shots)).toBeGreaterThan(0);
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
  expect(view.tris).toBeLessThanOrEqual(250_000);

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
  await page.waitForTimeout(2200);
  await page.evaluate(() => (window as any).__aural.controls.onAction('swap'));
  await page.waitForTimeout(700);
  const w = await page.evaluate(() => { const s = (window as any).__aural.sim.you.w; return { slot: s.slot, mag: s.mag[0] }; });
  expect(w.slot).toBe(1);
  expect(w.mag).toBe(25);
  await page.screenshot({ path: 'test-results/screens/fight-pistol.png' });
  expect(errors).toEqual([]);
});
