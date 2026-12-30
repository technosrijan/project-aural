import { shortfall } from '../debug/shortfall';
import { GlDraw } from './gl';
import { GpuDraw } from './gpu';
import { buildScene, frameAt, H, MOST, paintTextures, STEP, W } from './scene';
import { DELAY_RULE, judge, judgeDelay, type Lost, type Pace, RULE, type WayId, WAYS } from './verdict';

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
button.quiet { background: #18202d; color: #eef2f7; }
ul { margin-top: 14px; }
.stage .line { position: absolute; width: 0; background: #fff; display: none; } .stage .line.on { display: block; }
.stage .bar { display: none; gap: 8px; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 8px); justify-content: center; } .stage .bar.on { display: flex; }
.bar button, .pick button { padding: 12px 18px; background: #18202dd9; color: #eef2f7; } .bar button.on, .pick button.on { background: #ffc94a; color: #1a1305; } .pick { display: flex; gap: 8px; margin: 0 0 18px; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 13px; } th, td { text-align: right; padding: 7px 4px; border-bottom: 1px solid #222c3b; vertical-align: top; } th:first-child, td:first-child { text-align: left; } th { color: #8f9bad; font-weight: 500; }
.stage { position: fixed; inset: 0; background: #000; display: none; } .stage.on { display: block; }
.stage canvas { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(100vw, calc(100vh * ${W} / ${H})); aspect-ratio: ${W} / ${H}; }
.stage div { position: absolute; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 10px); text-align: center; font-size: 13px; color: #fff; text-shadow: 0 1px 3px #000; }`;
document.head.appendChild(style);
const main = document.createElement('main'), stage = document.createElement('div'), glCanvas = document.createElement('canvas'), gpuCanvas = document.createElement('canvas'), note = document.createElement('div');
const line = document.createElement('div'), bar = document.createElement('div'); line.className = 'line'; bar.className = 'bar';
stage.className = 'stage'; stage.append(glCanvas, gpuCanvas, line, note, bar); document.body.append(main, stage);

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const rest = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const next = () => new Promise<number>((r) => requestAnimationFrame(r));

function home(): void {
  main.innerHTML = `<h1>WebGPU test</h1>
    <p>Draws one scene, about as heavy as Aural, the way the game draws today (WebGL) and the newer way (WebGPU), in turns. Turn off Low Power Mode, keep the screen on and don’t switch apps.</p>
    <h2>Does it bring its pictures on time?</h2>
    <p>Three minutes by itself, then a minute with your eyes and a finger. Hold the phone sideways.</p>
    <button id="late">Check for delay</button>
    <ul>${DELAY_RULE.map((r) => `<li>${r}</li>`).join('')}</ul>
    <h2>Does it lose fewer frames?</h2>
    <p>About four minutes by itself.</p>
    <button id="go" class="quiet">Count lost frames</button>
    <ul>${RULE.map((r) => `<li>${r}</li>`).join('')}</ul>`;
  document.getElementById('go')!.onclick = () => void run(); document.getElementById('late')!.onclick = () => void delay();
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

/** everything both tests need: the two drawers, checked, the screen's own beat, and one stretch of drawing; nothing if something is missing (and the page says what) */
async function prepare() {
  if (!(navigator as any).gpu && !q.has('lab')) { stop('No WebGPU in this browser', 'This browser doesn’t offer WebGPU, so there is nothing to compare. On an iPhone it needs iOS 26 or later.'); return null; }
  main.innerHTML = '<h1>Getting ready</h1><p>Building the scene and its paintings.</p>';
  void stayOn(); await rest(50);
  const scene = buildScene(), mips = paintTextures(); let gl: GlDraw, gpu: GpuDraw;
  try { gpu = await GpuDraw.make(gpuCanvas, scene, mips, frameAt(0, 0, scene.movers, true)); }
  catch (e) { const m = String((e as Error).message ?? e); if (q.has('lab')) gpu = null as any; else { stop(/^no WebGPU/.test(m) ? 'WebGPU isn’t available here' : 'WebGPU didn’t start', /^no WebGPU/.test(m) ? 'This browser knows WebGPU but gives no graphics chip for it, so there is nothing to compare.' : m); return null; } }
  try { gl = new GlDraw(glCanvas, scene, mips, frameAt(0, 0, scene.movers, false)); } catch (e) { stop('WebGL didn’t start', String((e as Error).message ?? e)); return null; }

  let shown = ''; const trouble = () => gl.trouble || gpu?.trouble || '';
  const draw = (id: WayId, t: number, load: number) => { const f = frameAt(t, load, scene.movers, id[1] === 'p'); if (id === 'gl4' || id === 'gl0') gl.draw(f, id === 'gl4'); else gpu.draw(f, id === 'gpu4' ? 'discard' : id === 'gpu0' ? 'none' : 'store'); };
  const show = (id: WayId) => { const g = id[1] === 'l'; if (shown !== (g ? 'gl' : 'gpu')) { shown = g ? 'gl' : 'gpu'; glCanvas.style.visibility = g ? 'visible' : 'hidden'; gpuCanvas.style.visibility = g ? 'hidden' : 'visible'; } };
  const lab = { frameAt, draw, show, gl, gpu, scene, WAYS, timePictures }; (window as any).__lab = lab;
  stage.classList.add('on'); note.textContent = 'Finding out how heavy your phone needs it';
  // every way once, unseen by the count: a chip builds what it needs the first time
  for (const w of WAYS) if (gpu || w.id[1] === 'l') { show(w.id); for (let i = 0; i < 12; i++) { await next(); draw(w.id, i * 0.5, 40); } }
  // and a look at what came out: something was drawn (a browser may still be building), and both sides drew the same
  const look = async (id: WayId) => { show(id); await next(); draw(id, 0, 40); const p = await (id[1] === 'l' ? gl : gpu).shot(); let lit = 0; for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] > 60) lit++; return { p, lit: lit / (p.length / 4) }; };
  let apart = -1;
  for (const id of gpu ? ['gl4', 'gpu4'] as const : ['gl4'] as const) { let l = await look(id); for (let i = 0; i < 40 && l.lit < 0.5 && !trouble(); i++) { await rest(500); l = await look(id); } if (l.lit < 0.5) { stop(`${id[1] === 'l' ? 'WebGL' : 'WebGPU'} drew nothing`, `Only ${Math.round(l.lit * 100)}% of its picture was lit. ${trouble()}`); return null; } }
  if (gpu) { const a = (await look('gl4')).p, b = (await look('gpu4')).p; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); apart = +(d / a.length).toFixed(2); if (apart > 6) { stop('The two sides drew different pictures', `They are ${apart} of 255 apart, so their frames can’t be compared.`); return null; } }
  if (q.has('lab')) { (window as any).__ready = { apart }; return null; }

  // what the screen does with nothing to draw
  let t0 = await next(); const idle: number[] = []; for (let i = 0; i < 90; i++) { const t = await next(); idle.push(t - t0); t0 = t; }
  const refresh = idle.sort((a, b) => a - b)[45];
  if (refresh > 25) { stop('Your phone is saving power', 'Its screen runs at half its speed now, so lost frames can’t be counted. Turn off Low Power Mode and start again.'); return null; }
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
  const lostIn = (dt: number[]) => shortfall(dt, dt.map(() => target)).missed;
  const perMinute = (lost: number, dt: number[]) => (60000 * lost) / Math.max(1, sum(dt));

  /** as heavy as it takes for WebGL's four samples to lose what the game loses with them */
  const tune = async () => {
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
  return { ...loads, onAMac: LOAD0, tries: tries.join(' ') };
  };
  const about = () => ({ screen: { refreshMs: +refresh.toFixed(2), every, picture: `${W}x${H}`, window: `${innerWidth}x${innerHeight}@${devicePixelRatio}` }, scene: { triangles: scene.triangles, draws: scene.parts.length }, samplesOnChipOnly: gpu.onChipOnly, picturesApart: apart, restarts, chip: { webgl: gl.chip, webgpu: [gpu.adapter.info?.vendor, gpu.adapter.info?.architecture].filter(Boolean).join(' ') }, browser: navigator.userAgent, at: new Date().toISOString() });
  return { gl, gpu, scene, draw, show, trouble, every, target, stretch, lostIn, perMinute, tune, about, again: () => { restarts++; } };
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const pct = (a: number[], p: number) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : -1);

/** the first test: frames lost a minute */
async function run(): Promise<void> {
  const env = await prepare(); if (!env) return;
  const { gl, gpu, draw, show, trouble, stretch, lostIn, perMinute } = env, loads = await env.tune();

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

  const rate = (k: 'game' | 'heavy') => Object.fromEntries(WAYS.map((w) => { const g = got[k][w.id]; return [w.id, +perMinute(sum(g.lost), g.dt).toFixed(1)]; })) as Lost;
  const game = rate('game'), heavy = rate('heavy'), v = judge(game, heavy);
  const ways = WAYS.map((w) => { const g = got.game[w.id], b = got.heavy[w.id]; return { id: w.id, what: w.what, lostPerMinute: game[w.id], byRound: g.lost.join(' '), 'frameMs p95 p99 max': [pct(g.dt, 0.95), pct(g.dt, 0.99), pct(g.dt, 1)], 'codeMs p50 p95': [pct(g.js, 0.5), pct(g.js, 0.95)], heavierLostPerMinute: heavy[w.id], heavierByRound: b.lost.join(' '), heavierP95: pct(b.dt, 0.95), pictureMs: ms[w.id] }; });
  const report = { test: 'webgpu', build: __BUILD_ID__, answer: v.answer, why: v.why, rule: RULE, ways, load: loads, ...env.about() };
  (window as any).__result = report;
  main.innerHTML = `<p class="big">${{ 'worth it': 'Worth planning a rewrite', 'drop it': 'Not worth a rewrite', 'no answer': 'No answer from this run' }[v.answer]}</p><p>${esc(v.why)}${v.answer === 'no answer' ? ' Let the phone cool down and run it once more.' : ''}</p>
    <button id="copy">Copy the figures</button>
    <table><tr><th></th><th>Frames lost a minute</th><th>95% of frames within</th><th>Lost in the heavier scene</th><th>One picture</th></tr>${ways.map((w) => `<tr><td>${w.what}</td><td>${Math.round(w.lostPerMinute)}</td><td>${w['frameMs p95 p99 max'][0]} ms</td><td>${Math.round(w.heavierLostPerMinute)}</td><td>${w.pictureMs} ms</td></tr>`).join('')}</table>
    <p>Both sides are written by hand for this test, so it shows what the chip and the browser can do. The game’s drawing library would add work of its own on WebGPU.</p>`;
  copies(JSON.stringify(report, null, 1));
}

/** What the chip does with each picture after the page has let go of it. Asked over and over between the turns, alike for both sides. */
class Watch {
  readonly age: number[] = []; readonly after: number[] = []; readonly done: number[] = []; readonly waiting: number[] = [];
  private readonly pending: { read: number; turn: number; is(): boolean }[] = [];
  private readonly ch = new MessageChannel();
  private asking = false;
  on = false;
  constructor() { this.ch.port1.onmessage = () => this.ask(); }
  /** a turn to draw begins: how many pictures the chip still has */
  turn(): void { if (this.on) this.waiting.push(this.pending.length); }
  /** read: when the view in it was read; turn: the refresh it was handed over in */
  add(read: number, turn: number, is: () => boolean): void { this.pending.push({ read, turn, is }); if (!this.asking) { this.asking = true; this.ch.port2.postMessage(0); } }
  private ask(): void {
    const t = performance.now();
    while (this.pending.length && (this.pending[0].is() || t - this.pending[0].turn > 400)) { const p = this.pending.shift()!; if (this.on) { this.age.push(t - p.read); this.after.push(t - p.turn); this.done.push(t); } }
    if (this.pending.length) this.ch.port2.postMessage(0); else this.asking = false;
  }
}

type PaceId = 'gl4' | 'glEarly' | 'gpu4';
const PACED: { id: PaceId; what: string }[] = [
  { id: 'gl4', what: 'WebGL, four samples (the game today)' },
  { id: 'glEarly', what: 'WebGL, drawn a turn early' },
  { id: 'gpu4', what: 'WebGPU, four samples' },
];

/** the second test: when the pictures are done, and what eyes and a finger say */
async function delay(): Promise<void> {
  const env = await prepare(); if (!env) return;
  const { gl, gpu, scene, show, trouble, every, target, lostIn, perMinute } = env, G = gl.gl, loads = await env.tune();
  /**
   * One turn to draw. Early: the picture drawn after the last turn goes up now, and the next is drawn once this turn is
   * over. Safari waits for the chip before it goes on, and then all it waits for is a copy.
   */
  let early: { read: number; mark: number } | null = null; const after = new MessageChannel(); let later: () => void = () => {}; after.port1.onmessage = () => later();
  const turn = (id: PaceId, now: number, load: number, see: (at: number) => { t: number; look?: number; mark?: number }, w: Watch | null) => {
    w?.turn(); const at = performance.now();
    const fence = (read: number) => { if (!w) { G.flush(); return; } const s = G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE, 0)!; G.flush(); let is = false; w.add(read, now, () => { if (!is && G.getSyncParameter(s, G.SYNC_STATUS) === G.SIGNALED) { is = true; G.deleteSync(s); } return is; }); };
    if (id === 'gpu4') {
      const v = see(at); gpu.draw(frameAt(v.t, load, scene.movers, true, v.look), 'discard', v.mark ?? -1);
      if (w) { let is = false; void gpu.done().then(() => { is = true; }); w.add(at, now, () => is); }
    } else if (id === 'gl4') { const v = see(at); gl.draw(frameAt(v.t, load, scene.movers, false, v.look), true, v.mark ?? -1); fence(at); }
    else {
      if (early) { gl.present(early.mark); fence(early.read); }
      later = () => { const r = performance.now(), v = see(r); busy(); gl.world(frameAt(v.t, load, scene.movers, false, v.look), true); G.flush(); early = { read: r, mark: v.mark ?? -1 }; };
      after.port2.postMessage(0);
    }
  };
  const paced = async (id: PaceId, load: number, from: number) => {
    for (;;) {
      show(id === 'gpu4' ? 'gpu4' : 'gl4'); away = false; early = null; later = () => {}; const w = new Watch(), dt: number[] = []; const start = await next(), p0 = performance.now(); let last = start, n = 0;
      for (;;) {
        const now = await next(); if (n++ % every) continue;
        w.on = now - start > SKIP_S * 1000; if (id !== 'glEarly') busy();
        turn(id, now, load, (at) => ({ t: from + (at - p0) / 1000 }), w);
        if (w.on) dt.push(now - last);
        last = now; if (away || trouble() || now - start > (SKIP_S + PART_S) * 1000) break;
      }
      w.on = false; await rest(120);
      if (trouble() || !away) return { dt, w };
      env.again(); while (document.hidden) await rest(300);
    }
  };
  const got: Record<string, { dt: number[]; turns: number[]; pics: number[]; age: number[]; after: number[]; waiting: number[] }> = {};
  const order: { id: PaceId; k: 'game' | 'heavy'; r: number }[] = [];
  for (let r = 0; r < 6; r++) for (let i = 0; i < 3; i++) order.push({ id: PACED[(r % 2 ? 5 - i + r : i + r) % 3].id, k: r % 3 === 2 ? 'heavy' : 'game', r });
  for (let i = 0; i < order.length && !trouble(); i++) {
    const o = order[i]; note.textContent = `Part ${i + 1} of ${order.length}`;
    const s = await paced(o.id, loads[o.k], o.r * 3), g = (got[o.id + o.k] ??= { dt: [], turns: [], pics: [], age: [], after: [], waiting: [] });
    g.dt.push(...s.dt); g.turns.push(lostIn(s.dt)); g.pics.push(lostIn(s.w.done.slice(1).map((d, j) => d - s.w.done[j]))); g.age.push(...s.w.age); g.after.push(...s.w.after); g.waiting.push(...s.w.waiting);
  }
  if (trouble()) { stop(gl.trouble ? 'WebGL stopped' : 'WebGPU stopped', trouble()); return; }
  const pace = (id: PaceId, k: 'game' | 'heavy'): Pace => { const g = got[id + k]; return { turnsLost: +perMinute(sum(g.turns), g.dt).toFixed(1), picturesLost: +perMinute(sum(g.pics), g.dt).toFixed(1), age: pct(g.age, 0.5), ageP95: pct(g.age, 0.95) }; };
  const v = judgeDelay(pace('gl4', 'game'), pace('gpu4', 'game'), pace('glEarly', 'game'));
  const rows = PACED.map((p) => { const g = got[p.id + 'game'], h = pace(p.id, 'heavy'); return { ...p, ...pace(p.id, 'game'), turnsByRound: g.turns.join(' '), picturesByRound: g.pics.join(' '), 'doneAfterTurnMs p50 p95 max': [pct(g.after, 0.5), pct(g.after, 0.95), pct(g.after, 1)], doneAfterNextTurnPct: +((100 * g.after.filter((a) => a > target).length) / g.after.length).toFixed(1), 'waitingAtTurn mean max': [+(sum(g.waiting) / g.waiting.length).toFixed(2), Math.max(...g.waiting)], heavier: h }; });

  const eyes = await look(turn, show, loads.game, every, trouble);
  void lock?.release(); stage.classList.remove('on');
  const report = { test: 'delay', build: __BUILD_ID__, answer: v.answer, why: v.why, cheap: v.cheap, rule: DELAY_RULE, ways: rows, eyes, load: loads, ...env.about() };
  (window as any).__result = report;
  main.innerHTML = `<p class="big">${{ real: 'WebGPU’s win looks real', 'not real': 'WebGPU’s win doesn’t hold', 'no answer': 'No answer from this run' }[v.answer]}</p><p>${esc(v.why)}</p><p>${esc(v.cheap)}</p>
    <button id="copy">Copy the figures</button>
    <table><tr><th></th><th>Turns lost a minute</th><th>Pictures missed a minute</th><th>View to finished picture</th><th>95% within</th></tr>${rows.map((w) => `<tr><td>${w.what}</td><td>${Math.round(w.turnsLost)}</td><td>${Math.round(w.picturesLost)}</td><td>${w.age} ms</td><td>${w.ageP95} ms</td></tr>`).join('')}</table>`;
  copies(JSON.stringify(report, null, 1));
}

/** The three ways as A, B and C in no order he knows: a turning view, a finger, and a white line whose lower half the page draws. */
async function look(turn: (id: PaceId, now: number, load: number, see: (at: number) => { t: number; look?: number; mark?: number }, w: Watch | null) => void, show: (id: WayId) => void, load: number, every: number, trouble: () => string): Promise<object> {
  const ids = PACED.map((p) => p.id); for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const names = ['A', 'B', 'C']; let on = 0, yaw = 0.9, yawAt = performance.now(), turning = false, finger: number | null = null, held = 0, over = false; const seen = [0, 0, 0];
  note.textContent = 'Try A, B and C. Watch the view turn and the white line, then drag to look around.'; note.style.bottom = 'auto'; note.style.top = 'calc(env(safe-area-inset-top) + 10px)';
  bar.innerHTML = `${names.map((n, i) => `<button data-i="${i}">${n}</button>`).join('')}<button data-i="9">Answer</button>`; bar.classList.add('on'); line.classList.add('on');
  const mark = () => [...bar.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('on', i === on)); mark();
  bar.onclick = (e) => { const i = Number((e.target as HTMLElement).dataset.i ?? -1); if (i === 9) over = true; else if (i >= 0) { on = i; mark(); } };
  stage.style.touchAction = 'none';
  stage.onpointerdown = (e) => { if (!(e.target as HTMLElement).closest('.bar')) { finger = e.clientX; stage.setPointerCapture(e.pointerId); } };
  stage.onpointermove = (e) => { if (finger === null) return; yaw += ((e.clientX - finger) / innerWidth) * 1.6; finger = e.clientX; held = performance.now(); };
  stage.onpointerup = stage.onpointercancel = () => { finger = null; };
  const t0 = performance.now(); let last = t0, n = 0;
  while (!over && !trouble()) {
    const now = await next(); if (n++ % every) continue;
    const id = ids[on], box = (id === 'gpu4' ? gpuCanvas : glCanvas).getBoundingClientRect(), at = performance.now(); show(id === 'gpu4' ? 'gpu4' : 'gl4'); seen[on] += Math.min(100, at - last); last = at;
    // across and back at an even pace, about nine points a refresh: a picture one refresh behind splits the line by that much
    const x = (tt: number) => { const u = ((tt - t0) / 1500) % 2; return 0.08 + 0.84 * (u < 1 ? u : 2 - u); };
    const see = (tt: number) => ({ t: (tt - t0) / 1000, look: turning ? yaw + (0.6 * (tt - yawAt)) / 1000 : yaw, mark: Math.round(x(tt) * W) });
    // by itself at an even pace, until a finger takes over
    if (turning) yaw += (0.6 * (at - yawAt)) / 1000; yawAt = at; turning = finger === null && at - held > 1500;
    if (id !== 'glEarly') busy(); const m = see(at); turn(id, now, load, (tt) => (id === 'glEarly' ? see(tt) : m), null);
    line.style.cssText = `left:${box.left}px;top:${box.top + box.height / 2}px;width:${(8 / W) * box.width}px;height:${box.height / 2}px;transform:translate3d(${((m.mark - 4) / W) * box.width}px,0,0)`;
  }
  bar.classList.remove('on'); line.classList.remove('on'); stage.classList.remove('on'); stage.onpointerdown = stage.onpointermove = stage.onpointerup = stage.onpointercancel = null; note.style.top = 'auto'; note.style.bottom = '';
  if (trouble()) return { stopped: trouble() };
  const ASK: [string, string][] = [['smoothest', 'Which looks smoothest?'], ['closest', 'Which follows your finger closest?'], ['split', 'Where is the white line split, its top half behind or ahead?']];
  const said: Record<string, Set<number>> = {}; main.innerHTML = `<h1>What did you see?</h1><p>Tap one or more, or none if they’re all alike.</p>${ASK.map(([k, text]) => `<h2>${text}</h2><div class="pick" data-k="${k}">${names.map((m, i) => `<button data-i="${i}">${m}</button>`).join('')}</div>`).join('')}<button id="done">Done</button>`;
  main.querySelectorAll<HTMLElement>('.pick').forEach((p) => { const set = (said[p.dataset.k!] = new Set()); p.onclick = (e) => { const b = e.target as HTMLElement, i = Number(b.dataset.i ?? -1); if (i < 0) return; if (set.has(i)) set.delete(i); else set.add(i); b.classList.toggle('on', set.has(i)); }; });
  await new Promise<void>((r) => { document.getElementById('done')!.onclick = () => r(); });
  return { were: Object.fromEntries(names.map((m, i) => [m, ids[i]])), ...Object.fromEntries(ASK.map(([k]) => [k, [...said[k]].map((i) => ids[i]).join(' ') || 'alike'])), secondsEach: Object.fromEntries(ids.map((id, i) => [id, Math.round(seen[i] / 1000)])) };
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

if (q.get('auto') === 'delay') void delay(); else if (q.has('auto') || q.has('lab')) void run(); else home();
