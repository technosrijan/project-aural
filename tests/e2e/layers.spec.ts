import { chromium, test } from '@playwright/test';

/**
 * How an Android phone's Chrome puts the match screen together: which parts of the display are layers of their own, how
 * big they are, and which are painted again while you play. Chrome only (Safari has no such report); skipped where it isn't installed.
 */
test('layers in chrome: the match display on a phone', async ({ baseURL }) => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-G780G) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  test.setTimeout(240_000);
  const cdp = await page.context().newCDPSession(page);
  await page.goto(`${baseURL ?? 'http://localhost:4173/'}?autostart&botlevel=still`);
  await page.waitForFunction(() => (window as any).__aural?.stats?.totalFrames > 3, null, { timeout: 180_000 });
  let layers: any[] = [];
  cdp.on('LayerTree.layerTreeDidChange', (e: any) => { if (e.layers) layers = e.layers; });
  await cdp.send('DOM.getDocument', { depth: -1 });
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => { const a = (window as any).__aural; a.tuning.render.auto = false; a.tuning.render.dynamicResolution = false; a.tuning.render.renderScale = 0.3; });
  const paints = async () => { await page.waitForTimeout(400); return new Map(layers.map((l) => [l.layerId, l.paintCount])); };
  await page.waitForTimeout(3000);
  const a = await paints();
  await page.waitForTimeout(12000);
  const b = await paints();
  const frames = await page.evaluate(() => (window as any).__aural.stats.totalFrames);
  const out: string[] = [];
  for (const l of layers.filter((x) => x.drawsContent)) {
    let who = '';
    if (l.backendNodeId) try { const n = await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId }) as any; who = `${n.node.nodeName} ${(n.node.attributes ?? []).slice(0, 4).join(' ').slice(0, 90)}`; } catch { /* gone */ }
    let why = ''; try { const r = await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId }) as any; why = (r.compositingReasonIds ?? r.compositingReasons).join(','); } catch { /* */ }
    out.push(`LAYER ${l.width}x${l.height} at ${Math.round(l.offsetX)},${Math.round(l.offsetY)} paints +${(b.get(l.layerId) ?? 0) - (a.get(l.layerId) ?? 0)} ${who} [${why}]`);
  }
  console.log(`LAYERS ${out.length} after ${frames} frames\n${out.join('\n')}`);
  await page.screenshot({ path: 'test-results/screens/layers-chrome.png' });
  await browser.close();
});
