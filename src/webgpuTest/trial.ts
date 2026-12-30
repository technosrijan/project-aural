import { Vector3 } from 'three';
import { defaultTuning } from '../config/tuning';
import { shortfall } from '../debug/shortfall';
import { LEVELS } from '../game/graphics';
import { GpuDrawer, listen } from '../gpu/drawer';
import { GameRenderer } from '../render/gameRenderer';
import { Sky } from '../render/sky';
import { ViewModel } from '../render/viewmodel';
import { buildWorldMesh } from '../render/worldMesh';
import { BENCH_ROUTE } from '../sim/map';
import { judgeTrial, middle, TRIAL_RULE } from './trialVerdict';

/**
 * The real Hanabi with the gun in hand, on High, drawn the way the game draws it (WebGL) and through WebGPU, in turns, on
 * the phone itself. The camera walks the benchmark's route; there is no match. Its own page: the game doesn't know of it.
 */
type Way = 'gl' | 'gpu';
type Any = any;
const q = new URLSearchParams(location.search), PART_S = Number(q.get('part')) || 6, SKIP_S = Math.min(1, PART_S * 0.3), ROUNDS = 8, LAB = q.has('lab');
/** what the game's own code takes beside drawing (ms): stood in for, on both sides */
const GAME_MS = 1.2;

const style = document.createElement('style');
style.textContent = `
:root { color-scheme: dark; } * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { height: 100%; } body { margin: 0; background: #0b0e14; color: #eef2f7; font: 15px/1.45 -apple-system, system-ui, sans-serif; }
main { max-width: 640px; margin: 0 auto; padding: calc(env(safe-area-inset-top) + 16px) calc(env(safe-area-inset-right) + 16px) calc(env(safe-area-inset-bottom) + 24px) calc(env(safe-area-inset-left) + 16px); }
h1 { font-size: 21px; margin: 0 0 6px; } p { margin: 0 0 10px; color: #b8c3d2; } ul { margin: 14px 0; padding-left: 20px; color: #b8c3d2; } .big { font-size: 24px; font-weight: 700; color: #fff; margin: 0 0 4px; }
button { font: 600 16px/1 inherit; font-family: inherit; padding: 15px 24px; margin: 0 8px 8px 0; border-radius: 12px; border: 0; background: #ffc94a; color: #1a1305; } button.quiet { background: #18202d; color: #eef2f7; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 13px; } th, td { text-align: right; padding: 7px 4px; border-bottom: 1px solid #222c3b; } th:first-child, td:first-child { text-align: left; } th { color: #8f9bad; font-weight: 600; }
.stage { position: fixed; inset: 0; background: #000; visibility: hidden; touch-action: none; } .stage.on { visibility: visible; } .stage canvas { position: absolute; left: 0; top: 0; }
.note { position: absolute; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 10px); text-align: center; font-size: 13px; color: #fff; text-shadow: 0 1px 3px #000; }
.bar { position: absolute; display: none; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 10px); justify-content: center; gap: 8px; } .bar.on { display: flex; } .bar button { margin: 0; padding: 12px 18px; background: #18202de6; color: #eef2f7; } .bar button.on { background: #ffc94a; color: #1a1305; }`;
document.head.appendChild(style);
const main = document.createElement('main'), stage = document.createElement('div'), note = document.createElement('div'), bar = document.createElement('div'), glCanvas = document.createElement('canvas'), gpuCanvas = document.createElement('canvas');
stage.className = 'stage'; note.className = 'note'; bar.className = 'bar'; stage.append(glCanvas, gpuCanvas, note, bar); document.body.append(stage, main);

const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`), rest = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms)), next = () => new Promise<number>((r) => requestAnimationFrame(r));
const pct = (a: number[], p: number) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : -1);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
function copies(text: string): void {
  const b = document.getElementById('copy') as HTMLButtonElement;
  b.onclick = async () => { try { await navigator.clipboard.writeText(text); } catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } b.textContent = 'Copied'; };
}
function stop(title: string, why: string): null {
  stage.classList.remove('on'); (window as Any).__trial = { stopped: title, why };
  main.innerHTML = `<h1>${esc(title)}</h1><p>${esc(why)}</p><button id="copy">Copy this</button><button id="again" class="quiet">Start over</button>`;
  copies(`${title}. ${why} ${__BUILD_ID__} ${navigator.userAgent}`); document.getElementById('again')!.onclick = () => location.reload(); return null;
}
function home(): void {
  main.innerHTML = `<h1>Hanabi through WebGPU</h1>
    <p>Draws the real map with the gun in hand, the way the game does today (WebGL) and through WebGPU, in turns. It plays by itself for about four minutes. Turn off Low Power Mode, take the charger out, hold the phone sideways and then leave it be.</p>
    <button id="go">Start</button><ul>${TRIAL_RULE.map((r) => `<li>${r}</li>`).join('')}</ul>`;
  document.getElementById('go')!.onclick = () => void run().catch((e) => stop('The test broke off', String(e?.stack ?? e)));
}

// ---------------------------------------------------------------- the walk

const walk = (() => {
  const p: [number, number, number][] = []; let at = 0; const n = BENCH_ROUTE.length / 2;
  for (let i = 0; i <= n; i++) { const x = BENCH_ROUTE[(i % n) * 2], z = BENCH_ROUTE[(i % n) * 2 + 1]; if (i) at += Math.hypot(x - p[i - 1][1], z - p[i - 1][2]); p.push([at, x, z]); }
  return (d: number): [number, number] => { d = ((d % at) + at) % at; let i = 1; while (p[i][0] < d) i++; const k = (d - p[i - 1][0]) / Math.max(1e-6, p[i][0] - p[i - 1][0]); return [p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k, p[i - 1][2] + (p[i][2] - p[i - 1][2]) * k]; };
})();
const SPEED = 6;
/** where the eye is at t seconds, and which way it looks */
function eyeAt(t: number): { x: number; z: number; yaw: number; pitch: number } {
  let x = 0, z = 0, ax = 0, az = 0; for (let k = -2; k <= 2; k++) { const a = walk((t + k * 0.12) * SPEED), b = walk((t + 0.7 + k * 0.12) * SPEED); x += a[0] / 5; z += a[1] / 5; ax += b[0] / 5; az += b[1] / 5; }
  return { x, z, yaw: Math.atan2(x - ax, z - az) + 0.9 * Math.sin(t * 1.1), pitch: 0.12 * Math.sin(t * 0.7) };
}

// ---------------------------------------------------------------- both sides, built and checked

async function prepare() {
  if (!(navigator as Any).gpu && !LAB) return stop('No WebGPU in this browser', 'This browser doesn’t offer WebGPU, so there is nothing to compare. On an iPhone it needs iOS 26 or later.');
  main.innerHTML = '<h1>Getting ready</h1><p id="say">Building Hanabi.</p>'; const say = (s: string) => { document.getElementById('say')!.textContent = s; }; await rest(50);
  if (innerWidth < innerHeight) { say('Turn your phone sideways to begin.'); while (innerWidth < innerHeight) await rest(200); await rest(700); say('Building Hanabi.'); }
  listen();
  // as many pixels as the game has on this phone, though a browser's own bars leave the page less room
  const tuning = defaultTuning(), full = Math.max(screen.width, screen.height) * Math.min(screen.width, screen.height) * 4;
  let weight = 1; const dprFor = () => Math.sqrt((full * weight) / (innerWidth * innerHeight));
  tuning.render = { ...tuning.render, ...LEVELS[0].g, dynamicResolution: false, maxDpr: dprFor() };
  // (the game never asks for more than the screen has; a heavier round here may)
  const real = window.devicePixelRatio; Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => Math.max(real, 4) });
  const gfx = new GameRenderer(glCanvas, tuning), sky = new Sky(), world = buildWorldMesh(gfx.renderer, 4), vm = new ViewModel(tuning, gfx.renderer), gun = { scene: vm.scene, camera: vm.camera };
  gfx.scene.add(sky.mesh, world.mesh); vm.setArms(0); vm.want(0); world.sharpen();
  const uni = (world.mesh.children.find((o) => o.name === 'world') as Any).material.uniforms;
  const until = async (ok: () => boolean, ms: number) => { const t = performance.now(); while (!ok() && performance.now() - t < ms) await rest(100); return ok(); };
  if (!(await world.textures)) return stop('Hanabi’s textures didn’t load', 'Check the connection and start over.');
  await world.baked; await sky.ready; if (!(await until(() => uni.uHiOn.value === 1 && vm.has(0) && vm.armsTriangles > 0, 60_000))) return stop('Hanabi didn’t finish loading', 'Check the connection and start over.');
  await document.fonts?.ready; await rest(1500);

  // one moment of the walk, the same for both sides
  let last = 0, was = eyeAt(0); const eye = new Vector3();
  const pose = (t: number, now: number) => {
    const e = eyeAt(t), dt = Math.min(0.05, Math.max(0.001, t - last)); let turn = e.yaw - was.yaw; if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
    gfx.camera.position.copy(eye.set(e.x, 1.6, e.z)); gfx.camera.rotation.set(e.pitch, e.yaw, 0); gfx.updateProjection(0); vm.setAspect(gfx.width / gfx.height); vm.setShade(true, dt, e.x, 1.3, e.z);
    vm.update(now, dt, false, 0, -turn, -(e.pitch - was.pitch), t * 2, 1, 0); sky.update(gfx.camera.position); world.tick(now / 1000, gfx.camera); gfx.vignette = 1; last = t; was = e;
  };
  pose(0, 0);
  const copy = { scene: (gfx as Any).blitScene, camera: (gfx as Any).blitCamera }; copy.scene.children[0].userData.copy = true;

  let gpu: GpuDrawer | null = null;
  try {
    say('Handing the same map to WebGPU.'); await rest(30);
    gpu = await GpuDrawer.make(gpuCanvas, gfx.renderer); gpu.size(gfx.width, gfx.height); const d = gpu.device;
    d.pushErrorScope('validation'); d.pushErrorScope('out-of-memory');
    for (let i = 0; i < 12; i++) { pose(i * 2.5, i * 2500); gpu.learn([gfx.scene, vm.scene, copy.scene], () => gfx.render(gun)); }
    await gpu.ready();
    for (let i = 0; i < 12; i++) { pose(i * 2.5, i * 2500); gpu.render(gfx.scene, gfx.camera, gun, copy); await gpu.done(); }
    for (let i = 0; i < 2; i++) { const e = await d.popErrorScope(); if (e) throw new Error(e.message); }
    if (gpu.trouble) throw new Error(gpu.trouble);
  } catch (e) { if (!LAB) return stop('WebGPU didn’t start', String((e as Error)?.message ?? e)); (window as Any).__trouble = String((e as Error)?.stack ?? e); gpu = null; }

  const fit = () => { gfx.look = { ...gfx.look, maxDpr: dprFor() }; gfx.resize(); gpu?.size(gfx.width, gfx.height); gpuCanvas.style.width = glCanvas.style.width; gpuCanvas.style.height = glCanvas.style.height; }; fit();
  const draw = (w: Way) => { if (w === 'gl') gfx.render(gun); else gpu!.render(gfx.scene, gfx.camera, gun, copy); };
  const show = (w: Way) => { glCanvas.style.visibility = w === 'gl' ? 'inherit' : 'hidden'; gpuCanvas.style.visibility = w === 'gl' ? 'hidden' : 'inherit'; }; show('gl');
  /** both sides' picture of one moment, from the top down, with the clock held */
  const both = async (t: number) => {
    const clock = performance.now, G = gfx.renderer.getContext() as WebGL2RenderingContext, W = gfx.width, H = gfx.height; pose(t, t * 1000); pose(t + 1 / 60, t * 1000 + 16);
    performance.now = () => t * 1000 + 16;
    try {
      gfx.render(gun); const raw = new Uint8Array(W * H * 4), a = new Uint8Array(W * H * 4); G.bindFramebuffer(G.FRAMEBUFFER, null); G.readPixels(0, 0, W, H, G.RGBA, G.UNSIGNED_BYTE, raw); for (let y = 0; y < H; y++) a.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      gfx.renderer.resetState(); return { a, b: await gpu!.shot(gfx.scene, gfx.camera, gun, copy), w: W, h: H };
    } finally { performance.now = clock; }
  };
  const apart = (a: Uint8Array, b: Uint8Array) => { let d = 0, far = 0, lit = 0; const n = a.length / 4; for (let i = 0; i < a.length; i += 4) { const x = Math.abs(a[i] - b[i]), y = Math.abs(a[i + 1] - b[i + 1]), z = Math.abs(a[i + 2] - b[i + 2]); d += x + y + z; if (Math.max(x, y, z) > 24) far++; if (a[i] + a[i + 1] + a[i + 2] > 60) lit++; } return { mean: +(d / n / 3).toFixed(3), farPct: +((100 * far) / n).toFixed(3), litPct: +((100 * lit) / n).toFixed(1) }; };
  return { gfx, gpu, vm, world, gun, copy, pose, draw, show, both, apart, heavier: (k: number) => { weight *= k; fit(); }, get weight() { return weight; } };
}

// ---------------------------------------------------------------- the run

let away = false, lock: Any = null;
const stayOn = async () => { try { lock = await (navigator as Any).wakeLock?.request('screen'); } catch { /* the screen may dim, then */ } };
document.addEventListener('visibilitychange', () => { away = true; if (!document.hidden && stage.classList.contains('on')) void stayOn(); });
const busy = (ms: number) => { const t = performance.now(); while (performance.now() - t < ms) { /* the game's own code would be at work */ } };

async function run(): Promise<void> {
  void stayOn(); const env = await prepare(); if (!env) return; (window as Any).__lab = env;
  const { gfx, gpu, pose, draw, show } = env; if (LAB || !gpu) { (window as Any).__ready = true; return; }
  const same: { mean: number; farPct: number }[] = []; for (const t of [1, 9, 17, 25]) { const { a, b } = await env.both(t), d = env.apart(a, b); same.push({ mean: d.mean, farPct: d.farPct }); if (d.litPct < 5) { stop('WebGL drew nothing', JSON.stringify(d)); return; } if (env.apart(b, b).litPct < 5) { stop('WebGPU drew nothing', JSON.stringify(d)); return; } }
  const alike = same.every((d) => d.mean < 1.5 && d.farPct < 2);
  main.innerHTML = ''; stage.classList.add('on'); note.textContent = 'Checking the screen';
  let t0 = await next(); const idle: number[] = []; for (let i = 0; i < 90; i++) { const t = await next(); idle.push(t - t0); t0 = t; }
  const refresh = pct(idle, 0.5); if (refresh > 25) { stop('Your phone is saving power', 'Its screen runs at half its speed now, so lost frames can’t be counted. Turn off Low Power Mode and start again.'); return; }
  const every = Math.max(1, Math.round(16.7 / refresh)), target = Math.abs(refresh * every - 16.7) < 1.8 ? 1000 / 60 : refresh * every;

  let restarts = 0; const G = gfx.renderer.getContext() as WebGL2RenderingContext;
  /** one stretch of the walk. done: also when the chip had finished each picture (asked for only then, since asking keeps a phone awake) */
  const stretch = async (w: Way, from: number, seconds: number, done?: number[]): Promise<{ dt: number[]; js: number[] }> => {
    for (;;) {
      show(w); away = false; const dt: number[] = [], js: number[] = []; const start = await next(); let last = start, n = 0;
      for (;;) {
        const now = await next(); if (n++ % every) continue;
        const c = performance.now(); busy(GAME_MS); pose(from + (now - start) / 1000, now); draw(w); js.push(performance.now() - c);
        if (done && now - start > SKIP_S * 1000) {
          if (w === 'gpu') void gpu.done().then(() => done.push(performance.now() - now));
          else { const s = G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE, 0)!; G.flush(); const ask = () => { if (G.getSyncParameter(s, G.SYNC_STATUS) === G.SIGNALED || performance.now() - now > 200) { done.push(performance.now() - now); G.deleteSync(s); } else setTimeout(ask, 1); }; setTimeout(ask, 1); }
        }
        if (now - start > SKIP_S * 1000) dt.push(now - last); else js.pop();
        last = now; if (away || gpu.trouble || now - start > (SKIP_S + seconds) * 1000) break;
      }
      if (!away || gpu.trouble) return { dt, js };
      restarts++; while (document.hidden) await rest(300); await rest(1000);
    }
  };
  const rate = (dt: number[]) => (60000 * shortfall(dt, dt.map(() => target)).missed) / Math.max(1, sum(dt));

  // the phone wakes up and warms up first, and then it has to lose about what the game loses (the middle one of three goes, so one bad moment doesn't decide it; WebGPU gets the same warm-up): if it doesn't, both sides get more pixels
  note.textContent = 'Warming up'; await stretch('gl', 0, PART_S * 1.2); await stretch('gpu', 0, PART_S * 0.6); const tries: string[] = [], early: number[] = [];
  for (let i = 0; i < 4; i++) { note.textContent = 'Finding the weight that WebGL loses frames at'; const m: number[] = []; for (let k = 0; k < 3; k++) { m.push(rate((await stretch('gl', (i * 3 + k) * 4.5, PART_S * 0.8)).dt)); early.push(Math.round(rate((await stretch('gpu', (i * 3 + k) * 4.5, PART_S * 0.8)).dt))); } const x = middle(m); tries.push(`${env.weight.toFixed(2)}:${Math.round(x)}`); if (x >= 30 || i === 3) break; env.heavier(1.2); await rest(300); }

  const made = gpu.made;
  const got = { gl: { dt: [] as number[], js: [] as number[], lost: [] as number[] }, gpu: { dt: [] as number[], js: [] as number[], lost: [] as number[] } };
  for (let r = 0; r < ROUNDS && !gpu.trouble; r++) for (const w of (r % 2 ? ['gpu', 'gl'] : ['gl', 'gpu']) as Way[]) {
    note.textContent = `Round ${r + 1} of ${ROUNDS}`; const s = await stretch(w, r * 4.5, PART_S), g = got[w]; g.lost.push(+rate(s.dt).toFixed(1)); g.dt.push(...s.dt); g.js.push(...s.js);
  }
  const glDone: number[] = [], gpuDone: number[] = []; note.textContent = 'Last part: when each picture is ready';
  for (const w of ['gl', 'gpu', 'gpu', 'gl'] as Way[]) await stretch(w, 3, PART_S * 0.5, w === 'gl' ? glDone : gpuDone); await rest(200);
  // and how long the chip needs when nothing waits for the screen
  const px = new Uint8Array(4), flat = async (w: Way, n: number) => { pose(5, 5000); const wait = async () => { if (w === 'gl') { gfx.renderer.setRenderTarget(null); G.readPixels(0, 0, 1, 1, G.RGBA, G.UNSIGNED_BYTE, px); } else await gpu.done(); }; draw(w); await wait(); const t = performance.now(); for (let i = 0; i < n; i++) draw(w); await wait(); return +((performance.now() - t) / n).toFixed(2); };
  const flatOut = { gl: await flat('gl', 30), gpu: await flat('gpu', 30) };
  if (gpu.trouble) { stop('WebGPU stopped', gpu.trouble); return; }
  void lock?.release(); stage.classList.remove('on');

  const figure = (w: Way, done: number[]) => { const g = got[w]; return { lostPerMinute: +middle(g.lost).toFixed(1), inAll: +(sum(g.lost) / g.lost.length).toFixed(1), byRound: g.lost.map((x) => Math.round(x)).join(' '), 'frameMs p95 p99 max': [pct(g.dt, 0.95), pct(g.dt, 0.99), pct(g.dt, 1)], 'codeMs p50 p95': [pct(g.js, 0.5), pct(g.js, 0.95)], 'codeMs max': pct(g.js, 1), 'doneMs p50 p95': [pct(done, 0.5), pct(done, 0.95)], pictureMs: flatOut[w] }; };
  const gl = figure('gl', glDone), g2 = figure('gpu', gpuDone);
  const v = judgeTrial({ gl: got.gl.lost, gpu: got.gpu.lost, glCode: gl['codeMs p50 p95'][0], gpuCode: g2['codeMs p50 p95'][0], glDone: gl['doneMs p50 p95'][1], gpuDone: g2['doneMs p50 p95'][1], glMid: gl['doneMs p50 p95'][0], gpuMid: g2['doneMs p50 p95'][0], same: alike });
  const report = { test: 'hanabi through WebGPU', build: __BUILD_ID__, answer: v.answer, why: v.why, webgl: gl, webgpu: g2, 'pictures apart mean far%': same.map((d) => `${d.mean} ${d.farPct}`), picture: `${gfx.width}x${gfx.height}`, weight: +env.weight.toFixed(2), tries: tries.join(' '), 'webgpu while warming up': early.join(' '), screen: { refreshMs: refresh, every, window: `${innerWidth}x${innerHeight}` }, draws: gpu.draws, triangles: Math.round(gpu.triangles), 'pipes made late': gpu.made - made, leftOut: [...gpu.missed], restarts, rule: TRIAL_RULE, agent: navigator.userAgent };
  (window as Any).__trial = report;
  const result = () => {
    main.innerHTML = `<p class="big">${{ 'WebGPU wins': 'WebGPU wins on Hanabi', 'drop it': 'Not worth it: High stays as it is', 'no answer': 'No answer from this run' }[v.answer]}</p><p>${esc(v.why)}</p>
      <button id="copy">Copy the figures</button><button id="look" class="quiet">Compare the pictures</button>
      <table><tr><th></th><th>Lost a minute, typical round</th><th>By round</th><th>95% of frames within</th><th>Picture ready within</th></tr>${([['WebGL (today)', gl], ['WebGPU', g2]] as const).map(([n, x]) => `<tr><td>${n}</td><td>${Math.round(x.lostPerMinute)}</td><td>${x.byRound}</td><td>${x['frameMs p95 p99 max'][0]} ms</td><td>${x['doneMs p50 p95'][1]} ms</td></tr>`).join('')}</table>`;
    copies(JSON.stringify(report, null, 1)); document.getElementById('look')!.onclick = () => void look();
  };
  const look = async () => {
    main.innerHTML = ''; stage.classList.add('on'); note.textContent = ''; bar.classList.add('on'); bar.innerHTML = '<button data-w="gl" class="on">WebGL (today)</button><button data-w="gpu">WebGPU</button><button data-w="">Back</button>';
    let w: Way = 'gl', on = true; bar.onclick = (e) => { const k = (e.target as HTMLElement).dataset.w; if (k === '') on = false; else if (k) { w = k as Way; for (const b of bar.children) b.classList.toggle('on', (b as HTMLElement).dataset.w === k); } };
    const start = await next(); let n = 0; while (on) { const now = await next(); if (n++ % every) continue; pose(((now - start) / 1000) * 0.25, now); draw(w); show(w); }
    bar.classList.remove('on'); stage.classList.remove('on'); result();
  };
  result();
}
if (LAB) void run().catch((e) => { (window as Any).__trouble = String(e?.stack ?? e); (window as Any).__ready = true; }); else home();
