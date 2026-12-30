import { chromium, expect, test } from '@playwright/test';

/**
 * How an Android phone's Chrome puts the match screen together: which parts of the display are layers of their own and how
 * big. A see-through layer the size of the screen costs its GPU a pass over every pixel, every frame, so there must be none.
 * Chrome only (Safari has no such report), and skipped where it isn't installed.
 */
test('layers in chrome: nothing the size of the screen lies over the match on an Android phone', async ({ baseURL }) => {
  test.setTimeout(360_000); // (Chrome draws the match without a graphics chip here: over 2 minutes on a quiet machine)
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }).catch(() => null);
  test.skip(!browser, 'no Chrome here');
  const page = await browser!.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-G780G) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  let layers: any[] = [];
  cdp.on('LayerTree.layerTreeDidChange', (e: any) => { if (e.layers) layers = e.layers; });
  await page.goto(`${baseURL}?autostart=match&mode=tdm&size=1`);
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 5, null, { timeout: 180_000 });
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  const name = async (id?: number) => { if (!id) return ''; const n = await cdp.send('DOM.describeNode', { backendNodeId: id }).catch((e) => { console.log(`no name: ${e.message}`); return null; }) as any; return n ? `${n.node.nodeName} ${(n.node.attributes ?? []).slice(0, 2).join(' ').slice(0, 90)}` : ''; };
  // the first reports can come before Chrome has told its layers apart
  await expect.poll(async () => { const now = layers.filter((x) => x.drawsContent); let n = 0; for (const l of now) if (/c-status/.test(await name(l.backendNodeId))) n++; return n; }, { timeout: 90_000, intervals: [3000] }).toBeGreaterThan(0);
  const big: string[] = [], out: string[] = [];
  for (const l of layers.filter((x) => x.drawsContent && x.width)) {
    const who = await name(l.backendNodeId);
    out.push(`${l.width}x${l.height} ${who}`);
    // the page itself (hidden behind the picture), the picture, and the bare sheet that takes the touches (nothing painted on it)
    if (l.width * l.height > 915 * 412 * 0.5 && !/^#document|^CANVAS id game/.test(who)) {
      // what is really drawn on it: a sheet with nothing on it, or an invisible one, is left out by Chrome itself
      const see = await page.evaluate((c) => { const e = [...document.querySelectorAll('body *')].find((x) => `class ${x.getAttribute('class')}` === c || `id ${x.id}` === c); return e ? getComputedStyle(e).opacity : '1'; }, who.replace(/^\w+ /, ''));
      const snap = await cdp.send('LayerTree.makeSnapshot', { layerId: l.layerId }).catch(() => null) as any;
      const log = snap ? (await cdp.send('LayerTree.snapshotCommandLog', { snapshotId: snap.snapshotId }) as any).commandLog as any[] : [];
      const draws = log.map((x) => x.method).filter((m) => /^draw/i.test(m));
      console.log(`BIG ${who}: opacity ${see}, draws ${draws.length} ${JSON.stringify(log).slice(0, 1500)}`);
      if (+see > 0 && draws.length) big.push(who);
    }
  }
  console.log(`LAYERS ${out.length}\n${out.join('\n')}`);
  await page.screenshot({ path: 'test-results/screens/layers-chrome.png' });
  // back to the lobby: the picture waits behind a dark sheet while its new size fills, then comes in
  const veil = await page.evaluate(async () => {
    const a = (window as any).__aural, v = document.getElementById('veil')!; a.menu(); a.stepFrames(2); // (an untouched lobby draws every other refresh)
    const first = v.classList.contains('on'); a.stepFrames(9); const after = v.classList.contains('on'); a.stepFrames(0);
    return { first, after };
  });
  expect(veil).toEqual({ first: true, after: false });
  // full screen: a tap asks for it, coming back out lets go of everything, and the next tap asks again
  const asks = await page.evaluate(async () => {
    let n = 0;
    document.documentElement.requestFullscreen = () => { n++; return Promise.resolve(); };
    const tap = () => window.dispatchEvent(new PointerEvent('pointerup'));
    tap(); await Promise.resolve(); document.dispatchEvent(new Event('fullscreenchange')); tap();
    return n;
  });
  expect(asks).toBe(2);
  await browser!.close();
  expect(big).toEqual([]);
  expect(errors).toEqual([]);
});

for (const k of [1, 2, 3, 4]) test(k + ' android bar: an installed game that is told it has the whole screen asks for it on a tap when a bar is there, and only then', async ({ baseURL }) => {
  test.setTimeout(360_000);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }).catch(() => null);
  test.skip(!browser, 'no Chrome here');
  const page = await browser!.newPage({ viewport: { width: 791, height: 360 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' });
  await page.addInitScript(() => {
    localStorage.setItem('aural.setup', '1');
    // as Chrome answers an app whose manifest asked for full screen, bar or no bar
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (/display-mode: fullscreen/.test(q) ? Object.assign(real('all'), {}) : real(q));
    (window as any).asked = 0; let on = false;
    Object.defineProperty(document, 'fullscreenElement', { get: () => (on ? document.documentElement : null) });
    Element.prototype.requestFullscreen = function () { (window as any).asked++; on = true; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };
    (window as any).drop = () => { on = false; document.dispatchEvent(new Event('fullscreenchange')); };
  });
  await page.goto(`${baseURL}`);
  await page.waitForFunction(() => (window as any).__aural?.bootDone?.(), null, { timeout: 120_000 });
  const asked = () => page.evaluate(() => (window as any).asked);
  expect(await page.evaluate(() => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches)).toBe(true);
  expect(await asked()).toBe(0);
  // nothing in the way: the installed game already has it all, and is left alone
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(0);
  // a bar that pushes the page down
  await page.evaluate(() => Object.defineProperty(screen, 'height', { get: () => innerHeight + 24, configurable: true }));
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(1);
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(1);
  await page.evaluate(() => (window as any).drop());
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(2);
  // a bar that lies over the page
  await page.evaluate(() => { (window as any).drop(); Object.defineProperty(screen, 'height', { get: () => innerHeight, configurable: true }); });
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(2);
  await page.evaluate(() => { (window as any).__safe = [30, 24, 0, 0]; });
  await page.touchscreen.tap(400, 60); expect(await asked()).toBe(3);
  // whoever is typing keeps the keyboard
  await page.evaluate(() => { (window as any).drop(); const i = document.createElement('input'); document.body.append(i); i.focus(); window.dispatchEvent(new PointerEvent('pointerup')); });
  expect(await asked()).toBe(3);
  await page.evaluate(() => { delete (window as any).__safe; });
  // the phone's margins changing without the page changing size: the game lays itself out again
  await page.waitForTimeout(1500); // (the tap's own second look at the size is over)
  const top = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--pt'));
  expect(await top()).toBe('0px');
  await page.evaluate(() => document.documentElement.style.setProperty('--sa-t', '30px'));
  { const t0 = Date.now(), f0 = await page.evaluate(() => (window as any).__aural.stats.totalFrames); let got = ''; while (Date.now() - t0 < 60_000 && got !== '30px') { got = await top(); await page.waitForTimeout(100); } const s = await page.evaluate(() => [(window as any).__aural.stats.totalFrames, (window as any).__aural.gfx.drawCalls, document.visibilityState]); console.log('BARS', k, got, Date.now() - t0, 'ms, frames', s[0] - f0, s.join(' ')); }
  await expect.poll(top, { timeout: 30_000 }).toBe('30px');
  await page.evaluate(() => document.documentElement.style.removeProperty('--sa-t'));
  await expect.poll(top, { timeout: 30_000 }).toBe('0px');
  await browser!.close();
});
