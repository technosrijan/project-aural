import { expect, test, type Page } from '@playwright/test';

/**
 * Drawing through WebGPU (src/gpu), which every phone that can does by itself. The test browser has none, so here is a graphics chip that takes
 * everything and draws nothing: it shows that the game's shaders can all be turned into WebGPU's language, that a match
 * runs that way, and that the game goes back to WebGL when it stops. What it looks like is compared on a Mac.
 */
async function pretend(page: Page, how: 'works' | 'none' | 'refuses' | 'breaks'): Promise<void> {
  await page.addInitScript((mode) => {
    const w = window as any; w.__gpu = { made: 0, shaders: [] as string[], frames: 0, draws: 0, errors: [] as string[] };
    if (mode === 'none') { Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }); delete (Navigator.prototype as any).gpu; return; }
    const pass = () => ({ setPipeline(p: unknown) { if (!p) w.__gpu.errors.push('no pipeline'); }, setBindGroup() {}, setVertexBuffer(_: number, b: unknown) { if (!b) w.__gpu.errors.push('no corners'); }, setIndexBuffer() {}, setViewport() {}, setScissorRect() {}, draw() { w.__gpu.draws++; }, drawIndexed() { w.__gpu.draws++; }, end() {} });
    const texture = () => ({ createView: () => ({}), destroy() {} });
    let gone: (i: object) => void = () => {};
    const device = {
      lost: new Promise((r) => { gone = r; }), addEventListener() {}, destroy() { gone({ reason: 'destroyed' }); },
      queue: { writeBuffer() {}, writeTexture() {}, submit() { w.__gpu.frames++; }, onSubmittedWorkDone: async () => undefined },
      createBuffer: () => ({ destroy() {} }), createTexture: texture, createSampler: () => ({}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createBindGroup: () => ({}),
      createShaderModule: ({ code }: { code: string }) => { w.__gpu.shaders.push(code); return {}; },
      createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }), createRenderPipelineAsync: async () => { if (mode === 'breaks' && ++w.__gpu.made > 30) throw new Error('this chip can’t paint that'); return {}; }, createCommandEncoder: () => ({ beginRenderPass: pass, finish: () => ({}) }),
    };
    w.__gpu.takeAway = () => gone({ message: 'taken away' });
    Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => ({ getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => (mode === 'refuses' ? null : { limits: { maxTextureDimension2D: 8192 }, requestDevice: async () => device }) }) });
    const was = HTMLCanvasElement.prototype.getContext as any;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: unknown) { return k === 'webgpu' ? { configure() {}, getCurrentTexture: texture } : was.call(this, k, o); } as any;
  }, how);
}
const state = (page: Page) => page.evaluate(() => { const a = (window as any).__aural; return { ...a.gpuState(), drawn: a.gfx.rendererName as string, canvas: document.querySelectorAll('canvas#game').length, picked: !a.tuning.render.webgl as boolean, gl: a.gfx.renderer.info.render.frame as number }; });

for (const map of ['hanabi', 'cayo', 'jantar']) test(`WebGPU: a match on ${map} is drawn through it, every shader turned over, and WebGL takes over when it stops`, async ({ page }) => {
  test.setTimeout(240_000);
  const bad: string[] = []; page.on('pageerror', (e) => bad.push(e.message));
  await pretend(page, 'works');
  await page.goto(`./?map=${map}&autostart=match&mode=strike`);
  await expect.poll(async () => { const s = await state(page).catch(() => null); return s && s.ready && (s.on || s.why); }, { timeout: 120_000 }).toBe(true);
  expect(await state(page)).toMatchObject({ on: true, lean: true, why: '', drawn: 'WebGPU', canvas: 1 });
  // a fight, a smoke, the lobby and back
  await page.evaluate(() => { const a = (window as any).__aural, p = a.sim.you.s; a.controls.fireHeld = true; a.sim.smokes.cast(1, a.sim.tick, p.pos.x, p.pos.y + 1.5, p.pos.z, p.pos.x, p.pos.y, p.pos.z - 5); a.stepFrames(30); a.controls.fireHeld = false; a.gfx.forceScale = 0.7; a.stepFrames(2); a.gfx.forceScale = 0; a.menu(); a.stepFrames(3); });
  const g = await page.evaluate(() => { const x = (window as any).__gpu; return { shaders: x.shaders.length, frames: x.frames, draws: x.draws, errors: [...new Set(x.errors)] }; });
  expect(g.errors).toEqual([]); expect(g.shaders).toBeGreaterThan(50); expect(g.frames).toBeGreaterThan(30); expect(g.draws / g.frames).toBeGreaterThan(10);
  expect(await state(page)).toMatchObject({ on: true, why: '' });
  // anti-aliasing off and on again, picked in the middle of it all: the picture takes it on once it is ready
  const samples = () => page.evaluate(() => (window as any).__aural.gfx.gpu.picture_.count);
  expect(await samples()).toBe(4);
  await page.evaluate(() => { void (window as any).__aural.lookAs(1); }); await expect.poll(samples, { timeout: 60_000 }).toBe(1);
  await page.evaluate(() => { void (window as any).__aural.lookAs(-1); }); await expect.poll(samples, { timeout: 60_000 }).toBe(4);
  // the chip goes in the middle of a match: a screen covers it, the match stands still, and WebGL goes on from there
  // (on Cayo a player who had switched anti-aliasing on with WebGL before)
  const own = map === 'cayo'; await page.evaluate((on) => { const a = (window as any).__aural; a.tuning.render.msaaGl = on; a.startMatch(); a.stepFrames(5); (window as any).__gpu.takeAway(); }, own);
  await expect(page.locator('#changing')).toBeVisible();
  const tick = () => page.evaluate(() => { const a = (window as any).__aural; return a.gpuState().holding ? a.sim.tick as number : -1; });
  const held: number[] = []; for (let i = 0; i < 4; i++) { const t = await tick(); if (t >= 0) held.push(t); await page.waitForTimeout(60); } expect(new Set(held).size).toBeLessThan(2);
  await expect.poll(async () => { const s = await state(page); return !s.busy && !s.holding && s.drawn; }, { timeout: 90_000 }).toBe('WebGL2');
  expect(await state(page)).toMatchObject({ on: false, lean: false, canvas: 1, picked: true });
  // WebGL comes without anti-aliasing unless the player wants it there; the pick itself stays as it was
  expect(await page.evaluate(() => { const a = (window as any).__aural; return [a.gfx.look.msaa, a.gfx.rt.samples, a.tuning.render.msaa]; })).toEqual([own, own ? 4 : 0, true]);
  const drew = (await state(page)).gl; await page.evaluate(() => (window as any).__aural.stepFrames(8)); expect((await state(page)).gl).toBeGreaterThan(drew);
  expect(await page.evaluate(() => { const g = (window as any).__aural.gfx, x = g.renderer.getContext(); g.render(g.lastOverlay); const p = new Uint8Array(4 * 400); x.readPixels(g.width >> 1, g.height >> 1, 20, 20, x.RGBA, x.UNSIGNED_BYTE, p); return p.some((v: number, i: number) => i % 4 < 3 && v > 20); })).toBe(true);
  await expect(page.locator('#changing')).toBeHidden({ timeout: 60_000 });
  expect(bad).toEqual([]);
});

test('WebGPU: one engine is loaded, and the loading screen stays until it is ready', async ({ page }) => {
  await pretend(page, 'works');
  await page.addInitScript(() => { const w = window as any; w.__early = false; const t = setInterval(() => { const a = w.__aural; if (a && a.bootDone() && !a.gpuState().ready) w.__early = true; if (a?.bootDone()) clearInterval(t); }, 5); });
  await page.goto('./');
  await expect.poll(() => page.evaluate(() => (window as any).__aural?.bootDone()).catch(() => false), { timeout: 120_000 }).toBe(true);
  expect(await state(page)).toMatchObject({ on: true, lean: true, ready: true, why: '', drawn: 'WebGPU', canvas: 1 });
  expect(await page.evaluate(() => (window as any).__early)).toBe(false);
  // WebGL holds none of the big pictures, and has built next to no shaders
  expect(await page.evaluate(() => { const g = (window as any).__aural.gfx; return [g.canvas.width, g.waiting.count > 15]; })).toEqual([16, true]);
  // it is lost in the lobby: covered too, and WebGL comes
  await page.evaluate(() => (window as any).__gpu.takeAway());
  await expect(page.locator('#changing')).toBeVisible();
  await expect.poll(async () => { const s = await state(page); return !s.busy && !s.holding && s.drawn; }, { timeout: 90_000 }).toBe('WebGL2');
  await expect(page.locator('#changing')).toBeHidden({ timeout: 60_000 });
  expect(await page.evaluate(() => (window as any).__aural.gfx.waiting.count)).toBe(0);
});

test('WebGPU: a phone where it breaks while it starts gets WebGL behind the same loading screen', async ({ page }) => {
  const bad: string[] = []; page.on('pageerror', (e) => bad.push(e.message));
  await pretend(page, 'breaks');
  await page.goto('./');
  await expect.poll(() => page.evaluate(() => (window as any).__aural?.bootDone()).catch(() => false), { timeout: 120_000 }).toBe(true);
  expect(await state(page)).toMatchObject({ on: false, lean: false, ready: true, drawn: 'WebGL2', canvas: 1 });
  expect((await state(page)).why).toContain('can’t paint');
  await expect(page.locator('#changing')).toBeHidden({ timeout: 60_000 }); expect(bad).toEqual([]);
});

test('WebGPU: a chip that says no leaves the game on WebGL, and says so', async ({ page }) => {
  await pretend(page, 'refuses');
  await page.goto('./');
  await expect.poll(async () => (await state(page).catch(() => null))?.why ?? '', { timeout: 90_000 }).toContain('no WebGPU chip');
  expect(await state(page)).toMatchObject({ on: false, busy: false, lean: false, drawn: 'WebGL2', canvas: 1 });
  await expect.poll(() => page.evaluate(() => (window as any).__aural.bootDone()), { timeout: 60_000 }).toBe(true);
});

test('WebGPU: a phone without it can’t pick it', async ({ page }) => {
  await pretend(page, 'none');
  await page.goto('./');
  await expect.poll(() => page.evaluate(() => (window as any).__aural?.bootDone()).catch(() => false), { timeout: 60_000 }).toBe(true);
  expect(await state(page)).toMatchObject({ on: false, lean: false, why: '', drawn: 'WebGL2' });
  await page.evaluate(() => (window as any).__aural.menu());
  await page.locator('.lb-gear, [aria-label="Settings"]').first().dispatchEvent('click');
  await page.locator('.st-rail button', { hasText: 'Graphics' }).dispatchEvent('click');
  const b = page.locator('.st-body button', { hasText: 'WebGPU' });
  await expect(b).toHaveCount(1); await expect(b).toBeDisabled(); await expect(page.locator('.st-body')).toContainText('WebGPU needs iOS 26');
});

test('WebGPU: a start that took the page down begins on WebGL, and picking WebGPU in Settings brings it back', async ({ page }) => {
  await pretend(page, 'works');
  await page.addInitScript(() => { const k = 'aural:webgpu', n = JSON.parse(localStorage.getItem(k) ?? 'null'); if (n && !sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); localStorage.setItem(k, JSON.stringify({ ...n, up: 'starting' })); } });
  const up = () => expect.poll(() => page.evaluate(() => (window as any).__aural?.bootDone()).catch(() => false), { timeout: 120_000 }).toBe(true);
  await page.goto('./'); await up(); expect(await state(page)).toMatchObject({ on: true });
  await page.reload(); await up();
  expect(await state(page)).toMatchObject({ on: false, lean: false, why: 'the page closed while it was starting', drawn: 'WebGL2' });
  await page.locator('.lb-gear, [aria-label="Settings"]').first().dispatchEvent('click');
  await page.locator('.st-rail button', { hasText: 'Graphics' }).dispatchEvent('click');
  await page.locator('.st-body button', { hasText: 'WebGPU' }).dispatchEvent('click');
  await expect.poll(async () => { const s = await state(page); return !s.busy && s.drawn; }, { timeout: 90_000 }).toBe('WebGPU');
  expect(await state(page)).toMatchObject({ on: true, why: '', canvas: 1 });
  const edges = () => page.locator('.st-row[data-id=msaa] .st-switch').getAttribute('aria-checked');
  expect([await edges(), await page.evaluate(() => (window as any).__aural.gfx.gpu.picture_.count)]).toEqual(['true', 4]);
  // and WebGL, picked: it stays so the next time
  await page.locator('.st-body button', { hasText: 'WebGL' }).first().dispatchEvent('click');
  await expect.poll(async () => { const s = await state(page); return !s.busy && s.drawn; }, { timeout: 90_000 }).toBe('WebGL2');
  await expect.poll(edges, { timeout: 30_000 }).toBe('false');
  await page.waitForTimeout(800); await page.reload(); await up(); expect(await state(page)).toMatchObject({ on: false, lean: false, why: '', picked: false });
});
