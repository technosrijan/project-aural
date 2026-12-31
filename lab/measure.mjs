import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
const say = (...a) => console.log('PAINT', ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('/tmp/shots', { recursive: true });
setTimeout(() => { say('out of time'); process.exit(0); }, 22 * 60000);
const B = 'http://localhost:4173/project-aural/';
const br = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--js-flags=--expose-gc'] });
async function page(setup = true, sw = 'block') {
  const cx = await br.newContext({ deviceScaleFactor: 3, viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, serviceWorkers: sw });
  const pg = await cx.newPage(); pg.setDefaultTimeout(120000);
  pg.on('console', (m) => { if (m.type() !== 'log') say('CON', m.type(), m.text().slice(0, 300)); }); pg.on('pageerror', (e) => say('PAGEERR', e.message));
  if (setup) await pg.addInitScript(() => localStorage.setItem('aural.setup', '1'));
  const c = await cx.newCDPSession(pg); await c.send('Performance.enable'); await c.send('Profiler.enable'); await c.send('HeapProfiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 });
  return { cx, pg, c };
}
const metrics = async (c) => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const short = (f) => `${f.functionName || '(anon)'}@${(f.url || '').split('/').pop().replace(/-[\w-]{8}\.js/, '')}:${f.lineNumber + 1}`;
/** what a stretch costs a frame: allocations by function, processor by function, the browser's own layout and style */
async function stretch(name, { pg, c }, ms, top = 16) {
  await pg.evaluate(() => { window.__n = 0; const f = () => { window.__n++; window.__raf = requestAnimationFrame(f); }; f(); const g = window.__aural?.gfx; if (g && !g.__cnt) { g.__cnt = 1; window.__draws = 0; const r = g.render.bind(g); g.render = (o) => { window.__draws++; r(o); }; } window.__draws = 0; });
  await c.send('HeapProfiler.collectGarbage'); const h0 = (await metrics(c)).JSHeapUsedSize;
  await c.send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const m0 = await metrics(c), t0 = Date.now(); await wait(ms); const m1 = await metrics(c), took = (Date.now() - t0) / 1000;
  const { profile } = await c.send('HeapProfiler.stopSampling');
  const [frames, draws] = await pg.evaluate(() => { cancelAnimationFrame(window.__raf); return [window.__n, window.__draws]; });
  const by = new Map(), lines = new Map(); let all = 0;
  (function w(n, path) { const s = n.selfSize; const k = short(n.callFrame); if (s) { by.set(k, (by.get(k) || 0) + s); all += s; const p = [k, ...path].slice(0, 4).join(' < '); lines.set(p, (lines.get(p) || 0) + s); } for (const x of n.children) w(x, [k, ...path]); })(profile.head, []);
  const d = (k) => m1[k] - m0[k], n = Math.max(1, draws || frames);
  say('==', name, JSON.stringify({ secs: +took.toFixed(1), rafs: frames, draws, kBperFrame: +(all / 1024 / n).toFixed(2), scriptMs: +(1000 * d('ScriptDuration') / n).toFixed(3), taskMs: +(1000 * d('TaskDuration') / n).toFixed(3), layoutMs: +(1000 * d('LayoutDuration') / n).toFixed(3), styleMs: +(1000 * d('RecalcStyleDuration') / n).toFixed(3), layouts: +(d('LayoutCount') / n).toFixed(2), styles: +(d('RecalcStyleCount') / n).toFixed(2), nodes: m1.Nodes, listeners: m1.JSEventListeners, heapMB: +(m0.JSHeapUsedSize / 1048576).toFixed(1), after: +(m1.JSHeapUsedSize / 1048576).toFixed(1) }));
  for (const [k, v] of [...lines].sort((a, b) => b[1] - a[1]).slice(0, top)) say('  alloc', (v / n).toFixed(0).padStart(6), 'B/f', k);
  await c.send('Profiler.start'); const nd = await pg.evaluate(() => { const v = window.__draws; return v; }); const t1 = Date.now(); await wait(Math.min(ms, 8000)); const { profile: p } = await c.send('Profiler.stop'); const drew = Math.max(1, await pg.evaluate((v) => window.__draws - v, nd));
  const self = new Map(), id = new Map(p.nodes.map((x) => [x.id, x])); p.samples.forEach((s, i) => { const x = id.get(s), k = short(x.callFrame); self.set(k, (self.get(k) || 0) + p.timeDeltas[i] / 1000); });
  for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\(idle|^\(program/.test(k)).slice(0, top)) say('  cpu  ', (v / drew).toFixed(3).padStart(7), 'ms/f', k);
}
const ready = (pg) => pg.waitForFunction(() => window.__aural?.bootDone?.(), null, { timeout: 90000 });
const WHAT = (process.env.WHAT || 'start,lobby,match,gpu').split(',');
try {
  if (WHAT.includes('net')) {
    // a first visit on mobile data (25 Mbit/s, 40 ms), nothing kept from before but the chip's own shaders
    const go = async (map, slow) => {
      const x = await page(true); await x.c.send('Network.enable'); await x.c.send('Network.setCacheDisabled', { cacheDisabled: true });
      if (slow) { await x.c.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 25e6 / 8, uploadThroughput: 5e6 / 8 }); await x.c.send('Emulation.setCPUThrottlingRate', { rate: 2 }); }
      const t = Date.now(); await x.pg.goto(B + '?map=' + map); await ready(x.pg); const ms = Date.now() - t;
      await x.pg.waitForFunction(() => window.__aural.menuFrames() > 30, null, { timeout: 60000 }); await wait(4000);
      await x.c.send('HeapProfiler.collectGarbage'); await x.c.send('HeapProfiler.collectGarbage'); const kept = +((await metrics(x.c)).JSHeapUsedSize / 1048576).toFixed(1), whole = await x.pg.evaluate(async () => { try { return +((await performance.measureUserAgentSpecificMemory()).bytes / 1048576).toFixed(1); } catch { return null; } });
      const arrays = (await metrics(x.c)).ArrayBufferContents; await x.cx.close(); return { ms, kept, whole, arrays };
    };
    for (const map of ['taj', 'jantar', 'hanabi']) { await go(map, false); const r = []; for (let k = 0; k < 4; k++) r.push(await go(map, true)); say('== FIRST VISIT', map, JSON.stringify({ ms: r.map((v) => v.ms).sort((p, q) => p - q), kept: r.map((v) => v.kept), whole: r.map((v) => v.whole), arrays: r.map((v) => v.arrays) })); }
  }
  if (WHAT.includes('start')) for (const map of ['piazza', 'taj']) {
    const x = await page(false); const net = []; const got = new Map();
    await x.c.send('Network.enable'); x.c.on('Network.responseReceived', (e) => got.set(e.requestId, { u: e.response.url })); x.c.on('Network.loadingFinished', (e) => { const g = got.get(e.requestId); if (g) net.push([e.encodedDataLength, g.u.replace(B, ''), e.timestamp]); });
    await x.c.send('Emulation.setCPUThrottlingRate', { rate: 2 });
    await x.c.send('Profiler.start'); const t = Date.now(); await x.pg.goto(B + '?map=' + map); await ready(x.pg); const ms = Date.now() - t; const { profile: p } = await x.c.send('Profiler.stop');
    const m = await metrics(x.c), before = net.length; say('== START', map, JSON.stringify({ ms, files: before, kB: Math.round(net.reduce((s, v) => s + v[0], 0) / 1024), script: +m.ScriptDuration.toFixed(2), heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1) }));
    const t0 = Math.min(...net.map((v) => v[2])); for (const [b, u, at] of net.slice().sort((a, b) => b[0] - a[0]).slice(0, 26)) say('  file', String(b).padStart(8), (at - t0).toFixed(2) + 's', u.slice(0, 90));
    const self = new Map(), total = new Map(), id = new Map(p.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of p.nodes) for (const ch of n.children || []) par.set(ch, n.id);
    p.samples.forEach((s, i) => { const d = p.timeDeltas[i] / 1000; const k = short(id.get(s).callFrame); self.set(k, (self.get(k) || 0) + d); const seen = new Set(); for (let q = s; q; q = par.get(q)) { const kk = short(id.get(q).callFrame); if (!seen.has(kk)) { seen.add(kk); total.set(kk, (total.get(kk) || 0) + d); } } });
    for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 22)) say('  self ', v.toFixed(0).padStart(6), 'ms', k);
    for (const [k, v] of [...total].sort((a, b) => b[1] - a[1]).slice(0, 60)) say('  total', v.toFixed(0).padStart(6), 'ms', k);
    say('log', JSON.stringify(await x.pg.evaluate(() => [window.__aural.log(), window.__aural.bakeMs()])));
    await wait(9000); say('later files', net.length - before, Math.round(net.slice(before).reduce((s, v) => s + v[0], 0) / 1024), 'kB', net.slice(before).map((v) => v[1].slice(0, 60)).join(' '));
    const mm = await x.pg.evaluate(() => { const g = window.__aural.gfx.renderer, i = g.info; return { tex: i.memory.textures, geo: i.memory.geometries, programs: i.programs.length }; }); say('chip holds', JSON.stringify(mm)); await x.cx.close();
  }
  for (const gpu of [0, 1]) {
    if (gpu && !WHAT.includes('gpu')) continue;
    const q = gpu ? '&webgpu=1' : '&webgpu=0', on = (pg) => gpu ? pg.waitForFunction(() => window.__aural.gpuState().on, null, { timeout: 90000 }) : null;
    if (WHAT.includes('lobby')) { const x = await page(); await x.pg.goto(B + '?map=hanabi' + q); await ready(x.pg); await on(x.pg); await wait(12000);
      await stretch(`lobby at rest gpu=${gpu}`, x, 8000); const keep = setInterval(() => x.pg.evaluate(() => dispatchEvent(new PointerEvent('pointerdown'))).catch(() => {}), 2000); await wait(500); await stretch(`lobby touched gpu=${gpu}`, x, 8000);
      await x.pg.evaluate(() => document.querySelector('.lb-tabs [data-tab=armory]').click()); await wait(3000); await stretch(`armory gpu=${gpu}`, x, 5000, 8);
      await x.pg.evaluate(() => { document.querySelector('.lb-tabs [data-tab=play]')?.click(); document.querySelector('[data-a=settings]')?.click(); }); await wait(1500); await stretch(`settings over lobby gpu=${gpu}`, x, 5000, 8); clearInterval(keep); await x.cx.close(); }
    if (WHAT.includes('match')) { const x = await page(); await x.pg.goto(B + '?map=hanabi&bench=auto&seconds=400' + q); await ready(x.pg); await on(x.pg); await wait(9000);
      await x.pg.evaluate(() => { document.getElementById('debug').style.display = 'none'; window.__aural.tuning.debug.overlay = false; }); await stretch(`bench match gpu=${gpu}`, x, 20000, 40); await x.cx.close();
      const y = await page(); await y.pg.goto(B + '?map=hanabi&autostart=match&mode=strike&size=5' + q); await ready(y.pg); await on(y.pg); await wait(14000); await stretch(`strike, standing gpu=${gpu}`, y, 15000, 24);
      say('text', JSON.stringify(await y.pg.evaluate(() => { const g = window.__aural.gfx.renderer.info; return [g.memory, g.programs.length, window.__aural.draws(), window.__aural.log().slice(-12)]; }))); await y.cx.close(); }
  }
} catch (e) { say('ERR', e.stack); }
await br.close(); process.exit(0);
