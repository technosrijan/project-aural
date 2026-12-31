import { expect, test, type Page } from '@playwright/test';

/**
 * Drawing through WebGPU (Settings, Graphics; src/gpu). The test browser has none, so here is a graphics chip that takes
 * everything and draws nothing: it shows that the game's shaders can all be turned into WebGPU's language, that a match
 * runs that way, and that the game goes back to WebGL when it stops. What it looks like is compared on a Mac.
 */
async function pretend(page: Page, how: 'works' | 'none' | 'refuses'): Promise<void> {
  await page.addInitScript((mode) => {
    const w = window as any; w.__gpu = { shaders: [] as string[], frames: 0, draws: 0, errors: [] as string[] };
    if (mode === 'none') { Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }); delete (Navigator.prototype as any).gpu; return; }
    const pass = () => ({ setPipeline(p: unknown) { if (!p) w.__gpu.errors.push('no pipeline'); }, setBindGroup() {}, setVertexBuffer(_: number, b: unknown) { if (!b) w.__gpu.errors.push('no corners'); }, setIndexBuffer() {}, setViewport() {}, setScissorRect() {}, draw() { w.__gpu.draws++; }, drawIndexed() { w.__gpu.draws++; }, end() {} });
    const texture = () => ({ createView: () => ({}), destroy() {} });
    let gone: (i: object) => void = () => {};
    const device = {
      lost: new Promise((r) => { gone = r; }), addEventListener() {}, destroy() { gone({ reason: 'destroyed' }); },
      queue: { writeBuffer() {}, writeTexture() {}, submit() { w.__gpu.frames++; }, onSubmittedWorkDone: async () => undefined },
      createBuffer: () => ({ destroy() {} }), createTexture: texture, createSampler: () => ({}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createBindGroup: () => ({}),
      createShaderModule: ({ code }: { code: string }) => { w.__gpu.shaders.push(code); return {}; },
      createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }), createRenderPipelineAsync: async () => ({}), createCommandEncoder: () => ({ beginRenderPass: pass, finish: () => ({}) }),
    };
    w.__gpu.takeAway = () => gone({ message: 'taken away' });
    Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => ({ getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => (mode === 'refuses' ? null : { limits: { maxTextureDimension2D: 8192 }, requestDevice: async () => device }) }) });
    const was = HTMLCanvasElement.prototype.getContext as any;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: unknown) { return k === 'webgpu' ? { configure() {}, getCurrentTexture: texture } : was.call(this, k, o); } as any;
  }, how);
}
const state = (page: Page) => page.evaluate(() => { const a = (window as any).__aural; return { ...a.gpuState(), drawn: a.gfx.rendererName as string, canvas: document.querySelectorAll('canvas#game').length, picked: a.tuning.render.webgpu as boolean }; });

for (const map of ['hanabi', 'cayo', 'jantar']) test(`WebGPU: a match on ${map} is drawn through it, every shader turned over, and WebGL takes over when it stops`, async ({ page }) => {
  test.setTimeout(240_000);
  const bad: string[] = []; page.on('pageerror', (e) => bad.push(e.message));
  await pretend(page, 'works');
  await page.goto(`./?map=${map}&webgpu=1&autostart=match&mode=strike`);
  await expect.poll(async () => { const s = await state(page).catch(() => null); return s && (s.on || s.why); }, { timeout: 120_000 }).toBe(true);
  expect(await state(page)).toMatchObject({ on: true, why: '', drawn: 'WebGPU', canvas: 1 });
  // a fight, a smoke, the lobby and back
  await page.evaluate(() => { const a = (window as any).__aural, p = a.sim.you.s; a.controls.fireHeld = true; a.sim.smokes.cast(1, a.sim.tick, p.pos.x, p.pos.y + 1.5, p.pos.z, p.pos.x, p.pos.y, p.pos.z - 5); a.stepFrames(30); a.controls.fireHeld = false; a.gfx.forceScale = 0.7; a.stepFrames(2); a.gfx.forceScale = 0; a.menu(); a.stepFrames(3); });
  const g = await page.evaluate(() => { const x = (window as any).__gpu; return { shaders: x.shaders.length, frames: x.frames, draws: x.draws, errors: [...new Set(x.errors)] }; });
  expect(g.errors).toEqual([]); expect(g.shaders).toBeGreaterThan(50); expect(g.frames).toBeGreaterThan(30); expect(g.draws / g.frames).toBeGreaterThan(10);
  expect(await state(page)).toMatchObject({ on: true, why: '' });
  await page.evaluate(() => (window as any).__gpu.takeAway());
  await expect.poll(async () => (await state(page)).drawn).toBe('WebGL2');
  expect(await state(page)).toMatchObject({ on: false, canvas: 1, picked: true });
  await page.evaluate(() => (window as any).__aural.stepFrames(2));
  expect(bad).toEqual([]);
});

test('WebGPU: a chip that says no leaves the game on WebGL, and says so', async ({ page }) => {
  await pretend(page, 'refuses');
  await page.goto('./?webgpu=1');
  await expect.poll(async () => (await state(page).catch(() => null))?.why ?? '', { timeout: 90_000 }).toContain('no WebGPU chip');
  expect(await state(page)).toMatchObject({ on: false, busy: false, drawn: 'WebGL2', picked: false, canvas: 1 });
  await expect.poll(() => page.evaluate(() => (window as any).__aural.bootDone()), { timeout: 60_000 }).toBe(true);
});

test('WebGPU: a phone without it can’t pick it, and a start that took the page down isn’t tried again', async ({ page }) => {
  await pretend(page, 'none');
  await page.addInitScript(() => localStorage.setItem('aural:webgpu', '1'));
  await page.goto('./?webgpu=1');
  await expect.poll(async () => (await state(page).catch(() => null))?.why ?? '', { timeout: 60_000 }).toContain('closed while it was starting');
  await page.evaluate(() => (window as any).__aural.menu());
  await page.locator('.lb-gear, [aria-label="Settings"]').first().dispatchEvent('click');
  await page.locator('.st-rail button', { hasText: 'Graphics' }).dispatchEvent('click');
  const b = page.locator('.st-body button', { hasText: 'WebGPU' });
  await expect(b).toHaveCount(1); await expect(b).toBeDisabled(); await expect(page.locator('.st-body')).toContainText('WebGPU needs iOS 26');
});

test('battery test: both halves played by themselves, the level typed in three times, and the pick left as it was', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await pretend(page, 'works');
  await page.goto('./?bench=battery&minutes=0.02');
  const box = page.locator('.bench-modal'), say = async (title: string, n: string) => { await expect(box.locator('h2')).toContainText(title, { timeout: 150_000 }); await box.locator('input').fill(n); await box.locator('button[data-a=ok]').dispatchEvent('click'); };
  await expect(box).toContainText('Charger out', { timeout: 120_000 }); expect(await state(page)).toMatchObject({ on: true });
  await page.screenshot({ path: 'test-results/screens/battery-test.png' });
  await box.locator('button[data-a=ok]').dispatchEvent('click'); await expect(box, 'nothing typed in: it still asks').toHaveCount(1);
  await say('How full', '80'); await say('Halfway', '74'); await say('Done', '71');
  await page.waitForFunction(() => (window as any).__aural.battery, null, { timeout: 60_000 });
  const r = await page.evaluate(() => (window as any).__aural.battery); console.log('BATTERY', JSON.stringify(r));
  expect(r.halves.map((x: any) => [x.drawnWith, x.from, x.to])).toEqual([['WebGPU', 80, 74], ['WebGL', 74, 71]]); expect(r.answer).toBeTruthy();
  expect(await page.evaluate(() => { const a = (window as any).__aural; return [a.tuning.render.webgpu, !!a.sim.match, a.sim.you.godMode, a.gfx.rendererName]; })).toEqual([false, false, false, 'WebGL2']);
  await expect(box).toContainText('of the battery'); expect(errors).toEqual([]);
});
