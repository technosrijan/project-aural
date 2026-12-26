import { expect, test, type Page } from '@playwright/test';

async function look(page: Page, level: number): Promise<void> {
  await page.evaluate((k) => (window as any).__aural.lookAs(k), level);
  await page.waitForFunction((light) => {
    let n = 0, ok = 0;
    (window as any).__aural.gfx.scene.traverse((o: any) => { if (o.name === 'world') { n++; if (Array.isArray(o.material) === light) ok++; } });
    return n > 0 && n === ok;
  }, level > 0, { timeout: 60_000 });
}

/** how far apart two pictures are: the average step per colour (0 to 255), and the share of pixels plainly different */
const apart = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async ([x, y]) => {
  const px = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
  const p = await px(x), q = await px(y); let sum = 0, far = 0;
  for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); sum += d; if (d > 48) far++; }
  return { mean: sum / (p.length / 4), far: far / (p.length / 4) };
}, [a.toString('base64'), b.toString('base64')]);

const SPOTS: Record<string, [string, number, number, number, number, number][]> = {
  piazza: [['mid-street', 0, 0.1, 18, 0, 0.03], ['a-site', -19.5, 0.1, -33.5, 0.93, 0]],
  taj: [['forecourt', -4, 0.1, 27.5, -0.05, 0.14], ['west-bazaar', -36.5, 0.1, 6, -1.35, 0.08]],
  hanabi: [['spawn', 0, 0.1, 40, 0, 0.05]],
  bazaar: [['souk', 22, 0.1, -66, 2.09, 0.16]],
  relay: [['concourse', -12, 0.1, -1, -Math.PI / 2, 0.06]],
  kora: [['bell-court', -23, 0.1, -25.5, 0.9, 0.08]],
  cayo: [['square', 9, 0.1, 6, 1.2, 0.08]],
  jantar: [['spawn', 9, 0.1, 45, 0.25, 0.08]],
};
for (const [map, spots] of Object.entries(SPOTS)) {
  test(`lighter painting ${map}: the same picture, and as crisp`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [], warned: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (/light shaders|THREE\.WebGLProgram|shader/i.test(m.text())) warned.push(m.text().slice(0, 600)); });
    await page.goto(`./?autostart&map=${map}`);
    await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5, null, { timeout: 90_000 });
    await page.waitForFunction(() => (window as any).__aural.bakeMs() >= 0 && (window as any).__aural.texturesReady(), null, { timeout: 60_000 });
    await page.addStyleTag({ content: 'body > *:not(#game) { visibility: hidden !important; }' });
    for (const [name, ...at] of spots) {
      const shots: Buffer[] = [];
      for (const level of [0, 1]) {
        await look(page, level);
        await page.evaluate(([x, y, z, yaw, pitch]) => {
          const a = (window as any).__aural;
          a.sim.you.godMode = true; a.vm.scene.visible = false;
          for (const b of a.sim.actors) if (b !== a.sim.you) { b.s.pos.set(0, -50, 0); b.s.prevPos.copy(b.s.pos); }
          const p = a.sim.player; p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
          a.setView(yaw, pitch); a.stepFrames(3); a.stepFrames(0);
        }, at);
        await page.waitForTimeout(700);
        shots.push(await page.screenshot({ path: `test-results/screens/light-${map}-${name}-${level ? 'light' : 'full'}.png` }));
      }
      const d = await apart(page, shots[0], shots[1]);
      console.log(`LIGHT ${map} ${name}: average step ${d.mean.toFixed(2)}, plainly different ${(d.far * 100).toFixed(2)}%`);
      expect(d.mean).toBeLessThan(9);
      expect(d.far).toBeLessThan(0.05);
    }
    expect(warned).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('frame rate lock: a 120 Hz phone that is late every frame gets lighter, then a steady 40, and Settings says so', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?autostart&map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5, null, { timeout: 90_000 });
  // the refreshes in between are left out, evenly
  const every = await page.evaluate(() => {
    const a = (window as any).__aural; a.auto.setRefresh(120);
    const n0 = a.stats.totalFrames; a.stepFrames(24, 1000 / 120);
    return { fps: a.auto.fps, drawn: a.stats.totalFrames - n0 };
  });
  expect(every.fps).toBe(60);
  expect(Math.abs(every.drawn - 12)).toBeLessThanOrEqual(1);
  // what the main loop would have reported on such a phone, without drawing it all here
  const after = await page.evaluate(() => {
    const a = (window as any).__aural, t = a.auto;
    for (let i = 0; i < 12000 && t.fps > 40; i++) { if (t.wantProbe) t.setRefresh(120); t.frame(i % 2 ? 25 : 16.67, 4, t.graphics.minScale, t.graphics.minScale, false); }
    a.stepFrames(24, 1000 / 120); const n0 = a.stats.totalFrames; a.stepFrames(24, 1000 / 120);
    const r = { fps: t.fps, level: t.level, drawn: a.stats.totalFrames - n0, says: t.say(), rates: t.rates };
    // a refresh the lock would leave out is drawn after all when the canvas has just been emptied
    a.stepFrames(1, 40); const n1 = a.stats.totalFrames;
    a.stepFrames(1, 1000 / 120); const skipped = a.stats.totalFrames - n1;
    a.gfx.setFine(true); a.gfx.setFine(false); a.stepFrames(1, 1000 / 240);
    const forced = a.stats.totalFrames - n1;
    a.stepFrames(0); return { ...r, skipped, forced };
  });
  expect([after.skipped, after.forced]).toEqual([0, 1]);
  expect(after.fps).toBe(40);
  expect(Math.abs(after.drawn - 8)).toBeLessThanOrEqual(1);
  expect(after.says).toContain('40 fps');
  await page.evaluate(() => (window as any).__aural.menu());
  await page.locator('.ss-act[data-a=settings]').click();
  // the glitch report: what happened lately, in words, and nothing typed by anyone
  await page.locator('.st-cat[data-cat=performance]').click();
  await page.locator('.st-row[data-id=glitch] button').last().click();
  const report = JSON.parse(await page.locator('.bench-modal textarea').inputValue());
  expect(report.log.join('\n')).toMatch(/screen: lobby/);
  expect(report.log.join('\n')).toMatch(/picture \d+x\d+/);
  expect(report.contextLost).toBe(false);
  await page.screenshot({ path: 'test-results/screens/glitch-report.png' });
  await page.locator('.bench-modal [data-a=close]').click();
  await page.locator('.ss-act[data-a=settings]').click();
  await page.locator('.st-cat[data-cat=graphics]').click();
  const row = page.locator('.st-row[data-id=fps]');
  await expect(row.locator('.st-seg button')).toHaveText(['Auto', '120', '60', '40', '30']);
  await expect(row).toContainText('Now 40 fps');
  await page.screenshot({ path: 'test-results/screens/settings-fps-auto.png' });
  // your pick always wins, at once, and is still there after a restart
  await row.locator('button[data-v="30"]').click();
  expect(await page.evaluate(() => { const a = (window as any).__aural; return [a.auto.fps, a.auto.every, a.tuning.render.fps]; })).toEqual([30, 4, 30]);
  await page.screenshot({ path: 'test-results/screens/settings-fps-picked.png' });
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForFunction(() => (window as any).__aural?.tuning, null, { timeout: 60_000 });
  expect(await page.evaluate(() => (window as any).__aural.tuning.render.fps)).toBe(30);
  expect(errors).toEqual([]);
});

test('graphics apply at once, no restart: anti-aliasing, sharpness and far floors, in the lobby and in a match', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 60_000 });
  // read off the GPU's own objects, not off the settings
  const gpu = () => page.evaluate(() => {
    const a = (window as any).__aural, g = a.gfx, gl: WebGL2RenderingContext = g.renderer.getContext(), ext = gl.getExtension('EXT_texture_filter_anisotropic');
    let u: any = null; g.scene.traverse((o: any) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (o.name === 'world') u = m.uniforms; });
    a.stepFrames(1); // the new picture is made when it is first drawn into
    const p = g.renderer.properties.get(g.rt), was = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.__webglMultisampledFramebuffer ?? p.__webglFramebuffer);
    const samples = gl.getParameter(gl.SAMPLES); gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    let far = 0;
    if (ext && u) { g.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, g.renderer.properties.get(u.uTex.value).__webglTexture); far = gl.getTexParameter(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT); }
    a.stepFrames(0);
    return { samples, width: g.rt.width, far: ext ? far : -1, wide: window.innerWidth };
  });
  const st = page.locator('.settings'), pick = async (v: string) => {
    await st.locator('.st-cat[data-cat=graphics]').click();
    await st.locator(`.st-row[data-id=quality] button[data-v=${v}]`).click();
    await st.locator('.st-bar [data-a=apply]').click();
    const says = await st.locator('.st-modal .st-now').innerText();
    return says;
  };
  const keep = () => st.locator('.st-modal [data-a=keep]').click();
  await page.waitForFunction(() => (window as any).__aural.texturesReady(), null, { timeout: 60_000 });
  await page.locator('.ss-act[data-a=settings]').click();
  expect(await pick('medium')).toMatch(/no restart needed.*anti-aliasing off/);
  await page.screenshot({ path: 'test-results/screens/settings-applied.png' });
  await keep(); expect((await gpu()).samples).toBe(0);
  expect(await pick('ultra')).toMatch(/anti-aliasing on/);
  await keep(); const ultra = await gpu(); expect(ultra.samples).toBe(4); if (ultra.far > 0) expect(ultra.far).toBe(8);
  // Revert is as much a change as Apply
  expect(await pick('low')).toMatch(/anti-aliasing off/); expect((await gpu()).samples).toBe(0);
  await st.locator('.st-modal [data-a=revert]').click(); expect((await gpu()).samples).toBe(4);
  // and in a match, where the picture's size changes too
  await page.goto('./?autostart&map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5 && (window as any).__aural.texturesReady(), null, { timeout: 90_000 });
  await page.evaluate(() => { const a = (window as any).__aural; a.sim.you.godMode = true; a.controls.onAction('settings'); });
  await pick('low'); await keep(); const low = await gpu();
  await pick('high'); await keep(); const high = await gpu();
  expect(low.samples).toBe(0); expect(high.samples).toBe(4);
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  if (dpr >= 2) expect(high.width).toBeGreaterThan(low.width * 1.2);
  if (high.far > 0) expect(high.far).toBe(4);
  expect(errors).toEqual([]);
});

test('low power mode: a screen halved to 30 in a match changes no graphics, saves nothing, and is 60 again at once', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?autostart&map=piazza');
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5, null, { timeout: 90_000 });
  // the game's own loop on a made-up screen: its callbacks come `hz` times a second of its own time
  const was = await page.evaluate(() => {
    const w = window as any, a = w.__aural, real = window.requestAnimationFrame.bind(window);
    let now = performance.now() + 100, queue: FrameRequestCallback[] = [];
    w.screen_ = { hz: 60, beats: 0 };
    window.requestAnimationFrame = (f) => queue.push(f);
    const tick = () => { now += 1000 / w.screen_.hz; w.screen_.beats++; const q = queue; queue = []; for (const f of q) f(now); setTimeout(tick, 0); };
    real(() => setTimeout(tick, 0));
    a.sim.you.godMode = true; a.gfx.idle = true; a.autoRuns(true);
    return { level: a.auto.level };
  });
  const after = async (hz: number, beats: number) => {
    await page.evaluate((h) => { const s = (window as any).screen_; s.hz = h; s.beats = 0; }, hz);
    await page.waitForFunction((n) => (window as any).screen_.beats >= n, beats, { timeout: 120_000 });
    return page.evaluate(() => { const a = (window as any).__aural.auto; return { hz: a.refresh, fps: a.fps, level: a.level, says: a.say(), saved: JSON.parse(localStorage.getItem('aural:auto') ?? 'null') }; });
  };
  expect(await after(60, 300)).toMatchObject({ hz: 60, fps: 60, level: was.level });
  const low = await after(30, 1200); // forty seconds of it
  expect(low).toMatchObject({ hz: 30, fps: 30, level: was.level });
  expect(low.says).toContain('saving power');
  expect(low.saved).toMatchObject({ fps: 60, level: was.level });
  expect(await after(60, 60)).toMatchObject({ hz: 60, fps: 60, level: was.level }); // one second
  expect(errors).toEqual([]);
});
