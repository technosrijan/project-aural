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
    return a.tuning.joystick.radius * a.pxPerCm();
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
