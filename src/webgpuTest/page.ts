import { shortfall } from '../debug/shortfall';
import { GlDraw } from './gl';
import { GpuDraw } from './gpu';
import { buildScene, frameAt, H, MOST, paintTextures, STEP, W } from './scene';
import { judge, type Lost, RULE, type WayId, WAYS } from './verdict';

/**
 * Would Aural keep its frames, with the same four samples a pixel, if it drew through WebGPU? One made-up scene, about as
 * heavy as the game, drawn by WebGL and by WebGPU in turns on the phone itself. Its own page: none of it is in the game.
 */
const q = new URLSearchParams(location.search);
const PART_S = Number(q.get('part')) || 5, SKIP_S = Math.min(1, PART_S * 0.3), ROUNDS = 4, HEAVY_ROUNDS = 2;
/** the load at which WebGL costs a Mac's chip what the game's heaviest map does; each phone finds its own from there */
const LOAD0 = 40;
/** WebGL with four samples should lose about what the game loses with them: 64 to 91 a minute on an iPhone 15 */
const AIM = 80, FEW = 60, MANY = 115;

const style = document.createElement('style');
style.textContent = `
:root { color-scheme: dark; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
body { margin: 0; min-height: 100vh; background: #0b0e14; color: #eef2f7; font: 15px/1.45 -apple-system, system-ui, sans-serif; }
main { max-width: 640px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 16px) calc(env(safe-area-inset-right) + 16px) calc(env(safe-area-inset-bottom) + 24px) calc(env(safe-area-inset-left) + 16px); }
h1 { font-size: 21px; margin: 0 0 6px; } h2 { font-size: 15px; margin: 18px 0 4px; } p { margin: 0 0 10px; color: #b8c3d2; } ul { margin: 0 0 14px; padding-left: 20px; color: #b8c3d2; }
button { font: 600 16px/1 inherit; font-family: inherit; padding: 15px 24px; border-radius: 12px; border: 0; background: #ffc94a; color: #1a1305; }
.big { font-size: 24px; font-weight: 700; color: #fff; margin: 0 0 4px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 13px; } th, td { text-align: right; padding: 7px 4px; border-bottom: 1px solid #222c3b; vertical-align: top; } th:first-child, td:first-child { text-align: left; } th { color: #8f9bad; font-weight: 500; }
.stage { position: fixed; inset: 0; background: #000; display: none; } .stage.on { display: block; }
.stage canvas { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(100vw, calc(100vh * ${W} / ${H})); aspect-ratio: ${W} / ${H}; }
.stage div { position: absolute; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 10px); text-align: center; font-size: 13px; color: #fff; text-shadow: 0 1px 3px #000; }`;
document.head.appendChild(style);
const main = document.createElement('main'), stage = document.createElement('div'), glCanvas = document.createElement('canvas'), gpuCanvas = document.createElement('canvas'), note = document.createElement('div');
stage.className = 'stage'; stage.append(glCanvas, gpuCanvas, note); document.body.append(main, stage);

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const rest = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const next = () => new Promise<number>((r) => requestAnimationFrame(r));

function home(): void {
  main.innerHTML = `<h1>WebGPU test</h1>
    <p>Draws one scene, about as heavy as Aural, in the way the game draws today (WebGL) and in the newer way (WebGPU), in turns, and counts the frames your phone loses.</p>
    <p>It runs by itself for about four minutes. Keep the screen on, turn off Low Power Mode, and don’t switch apps.</p>
    <button id="go">Start</button>
    <h2>How to read the result</h2><ul>${RULE.map((r) => `<li>${r}</li>`).join('')}</ul>`;
  document.getElementById('go')!.onclick = () => void run();
}
function stop(title: string, why: string): void {
  stage.classList.remove('on');
  main.innerHTML = `<h1>${esc(title)}</h1><p>${esc(why)}</p><button id="copy">Copy this</button> <button id="again">Back</button>`;
  copies(`${title}. ${why} ${__BUILD_ID__} ${navigator.userAgent}`);
  document.getElementById('again')!.onclick = home;
  (window as any).__result = { stopped: title, why };
}

function copies(text: string): void {
  const b = document.getElementById('copy') as HTMLButtonElement;
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(text); } catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
    b.textContent = 'Copied';
  };
}

interface Seen { dt: number[]; js: number[]; lost: number[] }
/** the page was put away or came back since it was last asked */
let away = false;
let lock: { release(): Promise<void> } | null = null;
const stayOn = async () => { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* the screen may dim, then */ } };
document.addEventListener('visibilitychange', () => { away = true; if (!document.hidden && stage.classList.contains('on')) void stayOn(); });

async function run(): Promise<void> {
  if (!(navigator as any).gpu && !q.has('lab')) { stop('No WebGPU in this browser', 'This browser doesn’t offer WebGPU, so there is nothing to compare. On an iPhone it needs iOS 26 or later.'); return; }
  main.innerHTML = '<h1>Getting ready</h1><p>Building the scene and its paintings.</p>';
  void stayOn(); await rest(50);
  const scene = buildScene(), mips = paintTextures(); let gl: GlDraw, gpu: GpuDraw;
  try { gpu = await GpuDraw.make(gpuCanvas, scene, mips, frameAt(0, 0, scene.movers, true)); }
  catch (e) { const m = String((e as Error).message ?? e); if (q.has('lab')) gpu = null as any; else { stop(/^no WebGPU/.test(m) ? 'WebGPU isn’t available here' : 'WebGPU didn’t start', /^no WebGPU/.test(m) ? 'This browser knows WebGPU but gives no graphics chip for it, so there is nothing to compare.' : m); return; } }
  try { gl = new GlDraw(glCanvas, scene, mips, frameAt(0, 0, scene.movers, false)); } catch (e) { stop('WebGL didn’t start', String((e as Error).message ?? e)); return; }

  let shown = ''; const trouble = () => gl.trouble || gpu?.trouble || '';
  const draw = (id: WayId, t: number, load: number) => { const f = frameAt(t, load, scene.movers, id[1] === 'p'); if (id === 'gl4' || id === 'gl0') gl.draw(f, id === 'gl4'); else gpu.draw(f, id === 'gpu4' ? 'discard' : id === 'gpu0' ? 'none' : 'store'); };
  const show = (id: WayId) => { const g = id[1] === 'l'; if (shown !== (g ? 'gl' : 'gpu')) { shown = g ? 'gl' : 'gpu'; glCanvas.style.visibility = g ? 'visible' : 'hidden'; gpuCanvas.style.visibility = g ? 'hidden' : 'visible'; } };
  const lab = { draw, show, gl, gpu, scene, WAYS, timePictures }; (window as any).__lab = lab;
  stage.classList.add('on'); note.textContent = 'Finding out how heavy your phone needs it';
  // every way once, unseen by the count: a chip builds what it needs the first time
  for (const w of WAYS) if (gpu || w.id[1] === 'l') { show(w.id); for (let i = 0; i < 12; i++) { await next(); draw(w.id, i * 0.5, 40); } }
  // and a look at what came out: something was drawn (a browser may still be building), and both sides drew the same
  const small = document.createElement('canvas'), pen = small.getContext('2d', { willReadFrequently: true })!; small.width = 142; small.height = 66;
  const look = async (id: WayId) => { show(id); await next(); draw(id, 0, 40); pen.drawImage(id[1] === 'l' ? glCanvas : gpuCanvas, 0, 0, 142, 66); const p = pen.getImageData(0, 0, 142, 66).data; let lit = 0; for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] > 60) lit++; return { p, lit: lit / (p.length / 4) }; };
  let apart = -1;
  for (const id of gpu ? ['gl4', 'gpu4'] as const : ['gl4'] as const) { let l = await look(id); for (let i = 0; i < 40 && l.lit < 0.5; i++) { await rest(500); l = await look(id); } if (l.lit < 0.5) { stop(`${id[1] === 'l' ? 'WebGL' : 'WebGPU'} drew nothing`, `Only ${Math.round(l.lit * 100)}% of its picture was lit. ${trouble()}`); return; } }
  if (gpu) { const a = (await look('gl4')).p, b = (await look('gpu4')).p; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); apart = +(d / a.length).toFixed(2); if (apart > 6) { stop('The two sides drew different pictures', `They are ${apart} of 255 apart, so their frames can’t be compared.`); return; } }
  if (q.has('lab')) { (window as any).__ready = { apart }; return; }

  // what the screen does with nothing to draw
  let t0 = await next(); const idle: number[] = []; for (let i = 0; i < 90; i++) { const t = await next(); idle.push(t - t0); t0 = t; }
  const refresh = idle.sort((a, b) => a - b)[45];
  if (refresh > 25) { stop('Your phone is saving power', 'Its screen runs at half its speed now, so lost frames can’t be counted. Turn off Low Power Mode and start again.'); return; }
  // (the game never goes past 60, so a faster screen is given a picture every other time)
  const every = Math.max(1, Math.round(16.7 / refresh)), target = refresh * every > 15 && refresh * every < 18.5 ? 1000 / 60 : refresh * every;

  let restarts = 0;
  /** one stretch: the same walk every time; its frames and what they took */
  const stretch = async (id: WayId, load: number, from: number, seconds = PART_S): Promise<{ dt: number[]; js: number[] }> => {
    for (;;) {
      show(id); away = false; const dt: number[] = [], js: number[] = []; let start = await next(), last = start, n = 0;
      for (;;) {
        const now = await next(); if (n++ % every) continue;
        const c = performance.now(); busy(); draw(id, from + (now - start) / 1000, load); const took = performance.now() - c;
        if (now - start > SKIP_S * 1000) { dt.push(now - last); js.push(took); }
        last = now;
        if (away || trouble() || now - start > (SKIP_S + seconds) * 1000) break;
      }
      if (trouble() || !away) return { dt, js };
      restarts++; while (document.hidden) await rest(300);
    }
  };
  const lostIn = (dt: number[]) => shortfall(dt, dt.map(() => target)).missed, sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const perMinute = (lost: number, dt: number[]) => (60000 * lost) / Math.max(1, sum(dt));

  // as heavy as it takes for WebGL's four samples to lose what the game loses with them
  let load = LOAD0, lo = 0, hi = 0, best = load, off = 1e9; const tries: string[] = [];
  for (let i = 0; i < 10; i++) {
    const s = await stretch('gl4', load, 0, PART_S * 0.9), rate = perMinute(lostIn(s.dt), s.dt); tries.push(`${load}:${Math.round(rate)}`);
    if (trouble()) break;
    if (Math.abs(rate - AIM) < off) { off = Math.abs(rate - AIM); best = load; }
    if (rate >= FEW && rate <= MANY) break;
    if (rate < FEW) lo = load; else if (load) hi = load; else break;
    load = hi && (lo || hi < 24) ? (lo + hi) / 2 : hi ? hi / 1.5 : Math.min(MOST, lo * 1.5);
    load = Math.round(load / STEP) * STEP; if ((hi && (load === hi || load === lo)) || lo >= MOST) break;
  }
  const loads = { game: best, heavy: Math.min(MOST, Math.round((best * 1.25 + 40) / STEP) * STEP) };

  const order: { id: WayId; heavy: boolean; round: number }[] = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < ROUNDS + HEAVY_ROUNDS; r++) {
    const left = WAYS.map((w) => w.id);
    while (left.length) { let i = Math.floor(rnd() * left.length); if (left.length > 1 && left[i] === order[order.length - 1]?.id) i = (i + 1) % left.length; order.push({ id: left.splice(i, 1)[0], heavy: r % 3 === 2, round: r }); }
  }
  const seen = (): Record<WayId, Seen> => Object.fromEntries(WAYS.map((w) => [w.id, { dt: [], js: [], lost: [] }])) as any, got = { game: seen(), heavy: seen() };
  for (let i = 0; i < order.length && !trouble(); i++) {
    const o = order[i], k = o.heavy ? 'heavy' : 'game'; note.textContent = `Part ${i + 1} of ${order.length}`;
    const s = await stretch(o.id, loads[k], o.round * 3), g = got[k][o.id]; g.lost.push(lostIn(s.dt)); g.dt.push(...s.dt); g.js.push(...s.js);
  }
  if (trouble()) { stop(gl.trouble ? 'WebGL stopped' : 'WebGPU stopped', trouble()); return; }

  note.textContent = 'Last part: how long one picture takes';
  const ms = await timePictures(draw, show, gl, gpu, loads.game);
  void lock?.release(); stage.classList.remove('on');

  const pct = (a: number[], p: number) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
  const rate = (k: 'game' | 'heavy') => Object.fromEntries(WAYS.map((w) => { const g = got[k][w.id]; return [w.id, +perMinute(sum(g.lost), g.dt).toFixed(1)]; })) as Lost;
  const game = rate('game'), heavy = rate('heavy'), v = judge(game, heavy);
  const ways = WAYS.map((w) => { const g = got.game[w.id], b = got.heavy[w.id]; return { id: w.id, what: w.what, lostPerMinute: game[w.id], byRound: g.lost.join(' '), 'frameMs p95 p99 max': [pct(g.dt, 0.95), pct(g.dt, 0.99), pct(g.dt, 1)], 'codeMs p50 p95': [pct(g.js, 0.5), pct(g.js, 0.95)], heavierLostPerMinute: heavy[w.id], heavierByRound: b.lost.join(' '), heavierP95: pct(b.dt, 0.95), pictureMs: ms[w.id] }; });
  const report = { test: 'webgpu', build: __BUILD_ID__, answer: v.answer, why: v.why, rule: RULE, ways, screen: { refreshMs: +refresh.toFixed(2), every, picture: `${W}x${H}`, window: `${innerWidth}x${innerHeight}@${devicePixelRatio}` },
    load: { ...loads, onAMac: LOAD0, tries: tries.join(' ') }, scene: { triangles: scene.triangles, draws: scene.parts.length }, samplesOnChipOnly: gpu.onChipOnly, picturesApart: apart, restarts, chip: { webgl: gl.chip, webgpu: [gpu.adapter.info?.vendor, gpu.adapter.info?.architecture].filter(Boolean).join(' ') }, browser: navigator.userAgent, at: new Date().toISOString() };
  (window as any).__result = report;
  main.innerHTML = `<p class="big">${{ 'worth it': 'Worth planning a rewrite', 'drop it': 'Not worth a rewrite', 'no answer': 'No answer from this run' }[v.answer]}</p><p>${esc(v.why)}${v.answer === 'no answer' ? ' Let the phone cool down and run it once more.' : ''}</p>
    <button id="copy">Copy the figures</button>
    <table><tr><th></th><th>Frames lost a minute</th><th>95% of frames within</th><th>Lost in the heavier scene</th><th>One picture</th></tr>${ways.map((w) => `<tr><td>${w.what}</td><td>${Math.round(w.lostPerMinute)}</td><td>${w['frameMs p95 p99 max'][0]} ms</td><td>${Math.round(w.heavierLostPerMinute)}</td><td>${w.pictureMs} ms</td></tr>`).join('')}</table>
    <p>Both sides are written by hand for this test, so it shows what the chip and the browser can do. The game’s drawing library would add work of its own on WebGPU.</p>`;
  copies(JSON.stringify(report, null, 1));
}

let junk = 1;
/** the game's own work before it draws, roughly: a moment of sums, the same for every way */
function busy(): void { let x = junk; for (let i = 0; i < 150000; i++) x = (x * 1.0000001 + i) % 1000003; junk = x || 1; }

/** what one picture costs when the chip draws them back to back and nothing waits for the screen (ms, the middle of several goes) */
async function timePictures(draw: (id: WayId, t: number, load: number) => void, show: (id: WayId) => void, gl: { done(): Promise<unknown> }, gpu: { done(): Promise<unknown> }, load: number, goes = 7, n = 20): Promise<Lost> {
  const t: Record<string, number[]> = {};
  for (let g = 0; g < goes; g++) for (let i = 0; i < WAYS.length; i++) {
    const id = WAYS[(i * (g % 2 ? 2 : 3) + g) % WAYS.length].id, side = id[1] === 'l' ? gl : gpu; if (!side) continue; show(id); await next();
    for (let k = 0; k < 4; k++) draw(id, k * 0.3, load);
    await side.done(); const s = performance.now(); for (let k = 0; k < n; k++) draw(id, k * 0.3, load); await side.done(); (t[id] ??= []).push((performance.now() - s) / n);
  }
  return Object.fromEntries(Object.entries(t).map(([id, a]) => [id, +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2)])) as Lost;
}

if (q.has('auto') || q.has('lab')) void run(); else home();
