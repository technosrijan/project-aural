import './style.css';
import { Vector3 } from 'three';
import { registerSW } from 'virtual:pwa-register';
import { loadTuning } from './config/tuning';
import { Sim, TICK_DT, BTN_ADS, BTN_FIRE, BTN_JUMP, BTN_SPRINT, BTN_WALK, EYE_HEIGHT } from './sim/sim';
import { CameraFeel } from './game/cameraFeel';
import { ViewModel } from './render/viewmodel';
import { GameRenderer, ResolutionController } from './render/gameRenderer';
import { buildWorldMesh } from './render/worldMesh';
import { DummyView } from './render/dummies';
import { ImpactView } from './render/impacts';
import { MAP_BOXES } from './sim/map';
import { Controls } from './input/controls';
import { Hud } from './hud/hud';
import { FrameStats } from './debug/frameStats';
import { DebugOverlay, type OverlayInfo } from './debug/overlay';
import { TuningPanel } from './debug/panel';
import { Benchmark } from './game/bench';
import { aimSlowdown, HitZone, traceShot } from './game/targeting';
import { Audio } from './audio/audio';
import { isStandalone, pxPerCm, pxPerCmSource } from './platform/device';
import { rotateOverlay, startScreen, suppressGestures } from './platform/shell';

registerSW({ immediate: true });

// Any startup or frame error shows on screen, so a blank screen on a phone is never a mystery.
function showError(msg: string): void {
  let el = document.getElementById('fatal');
  if (!el) {
    el = document.createElement('pre');
    el.id = 'fatal';
    el.style.cssText = 'position:fixed;z-index:99;left:8px;right:8px;bottom:8px;max-height:45%;overflow:auto;margin:0;padding:8px;' +
      'background:rgba(120,0,0,0.85);color:#fff;font:11px/1.3 ui-monospace,Menlo,monospace;white-space:pre-wrap;pointer-events:none;';
    document.body.appendChild(el);
  }
  el.textContent += msg + '\n';
}
window.addEventListener('error', (e) => showError('Error: ' + (e.error?.stack || e.message)));
window.addEventListener('unhandledrejection', (e) => showError('Unhandled: ' + String((e.reason as Error)?.stack || e.reason)));

const params = new URLSearchParams(location.search);
const tuning = loadTuning();
suppressGestures();
rotateOverlay();

// ---------------------------------------------------------------- world
const canvas = document.createElement('canvas');
canvas.id = 'game';
document.body.appendChild(canvas);
const gfx = new GameRenderer(canvas, tuning);
gfx.scene.add(buildWorldMesh(MAP_BOXES, gfx.renderer.capabilities.getMaxAnisotropy()));
const sim = new Sim(tuning);
const dummies = new DummyView(sim.dummyCount);
gfx.scene.add(dummies.mesh);
const impacts = new ImpactView();
gfx.scene.add(impacts.mesh);
gfx.renderer.compile(gfx.scene, gfx.camera);
const feel = new CameraFeel(tuning);
const vm = new ViewModel(tuning);
const vmPass = { scene: vm.scene, camera: vm.camera };
gfx.renderer.compile(vm.scene, vm.camera);

// ---------------------------------------------------------------- input + UI
const layer = document.createElement('div');
layer.id = 'input-layer';
document.body.appendChild(layer);
const crosshair = document.createElement('div');
crosshair.id = 'crosshair';
document.body.appendChild(crosshair);
const hitText = document.createElement('div');
hitText.id = 'hit-text';
document.body.appendChild(hitText);

const hud = new Hud(tuning);
const controls = new Controls(layer, tuning, hud);
hud.requestGyro = () => controls.requestGyro();
const stats = new FrameStats();
const overlay = new DebugOverlay(stats);
overlay.setVisible(tuning.debug.overlay);
const audio = new Audio();
const bench = new Benchmark();
const drs = new ResolutionController();

const panel = new TuningPanel(tuning, {
  layoutChanged: () => hud.layout(),
  renderChanged: () => gfx.resize(),
  requestGyro: () => controls.requestGyro(),
  editHud: () => hud.setEditing(true),
  runBenchmark: () => startBench(60),
  respawn: () => sim.respawn(),
  setOverlay: (v) => overlay.setVisible(v),
  pxPerCmInfo: () => `${pxPerCm(tuning).toFixed(1)} (${pxPerCmSource(tuning)})`,
});
controls.onAction = (id) => {
  if (id === 'settings') { controls.releaseAll(); panel.toggle(); }
  if (id === 'debug') { tuning.debug.overlay = !tuning.debug.overlay; overlay.setVisible(tuning.debug.overlay); }
};

const onResize = () => { gfx.resize(); hud.layout(); };
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

// ---------------------------------------------------------------- view state
let yaw = sim.player.yaw;
let pitch = 0;
const PITCH_LIMIT = (89 * Math.PI) / 180;
const DEG = Math.PI / 180;
const fwd = new Vector3();
const eye = new Vector3();
const dummyXZ = new Float32Array(sim.dummyCount * 2);
let acc = 0;
let lastFrame = 0;
let started = false;
let nextShotAt = 0;
let shots = 0, hits = 0, heads = 0;
let hitTextUntil = 0;
let lastLandTick = 0;
let wasSprinting = false;
let sprintEndAt = -1e9;
const camRight = new Vector3();
const overlayInfo: OverlayInfo = {
  renderScale: 1, dpr: 1, width: 1, height: 1, drawCalls: 0, triangles: 0, renderer: '', gpu: '',
  cpuMs: 0, inputAgeMs: -1, pointers: 0, speed: 0, grounded: false, accurate: false, pos: '', gyro: '',
  pxPerCm: '', build: __BUILD_ID__, standalone: isStandalone,
};

function startBench(seconds: number): void {
  controls.releaseAll();
  bench.start(sim, seconds);
  stats.dropped = 0; stats.totalFrames = 0;
  drs.reset(tuning.render.dynamicResolution ? 1 : tuning.render.renderScale);
}

function finishBench(): void {
  bench.running = false;
  const result = {
    ...bench.rec.summary(stats.intervalMs),
    rafHz: +(1000 / stats.intervalMs).toFixed(1),
    drawCalls: gfx.drawCalls,
    triangles: gfx.triangles,
    backing: `${gfx.width}x${gfx.height} @dpr ${gfx.dpr}`,
    renderer: gfx.rendererName,
    gpu: gfx.gpuName,
    userAgent: navigator.userAgent,
    standalone: isStandalone,
    build: __BUILD_ID__,
    dynamicResolution: tuning.render.dynamicResolution,
  };
  (window as any).__aural.bench = result;
  showBenchResult(result);
}

function showBenchResult(r: object): void {
  const m = document.createElement('div');
  m.className = 'bench-modal';
  const json = JSON.stringify(r, null, 1);
  m.innerHTML = '<h2>Benchmark result</h2><textarea readonly></textarea>' +
    '<div><button data-a="copy">Copy</button><button data-a="close">Close</button></div>';
  m.querySelector('textarea')!.value = json;
  m.addEventListener('click', async (e) => {
    const a = (e.target as HTMLElement).dataset.a;
    if (a === 'copy') { try { await navigator.clipboard.writeText(json); (e.target as HTMLElement).textContent = 'Copied'; } catch { m.querySelector('textarea')!.select(); } }
    if (a === 'close') m.remove();
  });
  document.body.appendChild(m);
}

function fire(now: number): void {
  shots++;
  audio.shot();
  vm.fire(now);
  const r = traceShot(eye, fwd, dummyXZ, sim.dummyCount, sim.world);
  crosshair.classList.remove('kick'); void crosshair.offsetWidth; crosshair.classList.add('kick');
  if (r.dummy >= 0) {
    hits++;
    if (r.zone === HitZone.Head) heads++;
    dummies.flash(r.dummy, now);
    hitText.textContent = r.zone === HitZone.Head ? 'HEAD' : r.zone === HitZone.Body ? 'BODY' : 'LEGS';
    hitText.className = r.zone === HitZone.Head ? 'head' : '';
    hitTextUntil = now + 350;
  } else if (r.dist < Infinity) {
    impacts.add(r.point);
  }
}

// ---------------------------------------------------------------- frame
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dtMs = lastFrame ? now - lastFrame : 16.67;
  lastFrame = now;
  if (!started) return;
  const cpu0 = performance.now();

  // 1. view: input that arrived since the last frame is applied now
  const yaw0 = yaw, pitch0 = pitch;
  fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  eye.set(sim.player.pos.x, sim.player.pos.y + EYE_HEIGHT, sim.player.pos.z);
  let moveX = controls.moveX, moveY = controls.moveY;
  if (bench.running) {
    bench.drive(sim, dtMs / 1000);
    yaw = bench.yaw; pitch = bench.pitch;
    moveX = bench.moveX; moveY = bench.moveY;
    controls.lookYaw = controls.lookPitch = controls.gyroYaw = controls.gyroPitch = 0;
  } else {
    const slow = (controls.lookYaw !== 0 || controls.lookPitch !== 0)
      ? aimSlowdown(eye, fwd, dummyXZ, sim.dummyCount, sim.world, tuning) : 1;
    yaw += (controls.lookYaw * slow + controls.gyroYaw) * DEG;
    pitch += (controls.lookPitch * slow + controls.gyroPitch) * DEG;
    controls.lookYaw = controls.lookPitch = controls.gyroYaw = controls.gyroPitch = 0;
  }
  if (pitch > PITCH_LIMIT) pitch = PITCH_LIMIT; else if (pitch < -PITCH_LIMIT) pitch = -PITCH_LIMIT;
  if (yaw > Math.PI) yaw -= 2 * Math.PI; else if (yaw < -Math.PI) yaw += 2 * Math.PI;

  // 2. fixed-tick sim
  acc += Math.min(dtMs, 100) / 1000;
  let ticks = 0;
  const buttons = (controls.jumpHeld ? BTN_JUMP : 0) | (controls.walk || controls.walkKey ? BTN_WALK : 0) |
    (controls.ads ? BTN_ADS : 0) | (controls.fireHeld ? BTN_FIRE : 0) | (controls.sprint ? BTN_SPRINT : 0);
  while (acc >= TICK_DT && ticks < 4) {
    const cmd = sim.commands.write(sim.tick + 1, moveX, moveY, yaw, pitch, buttons);
    sim.step(cmd);
    acc -= TICK_DT;
    ticks++;
  }
  if (ticks === 4 && acc > TICK_DT) acc = TICK_DT * 0.5; // can't keep up: drop time rather than spiral
  const alpha = acc / TICK_DT;

  // 3. interpolate positions; the camera uses this frame's view angles directly
  const p = sim.player;
  eye.set(
    p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha,
    p.prevPos.y + (p.pos.y - p.prevPos.y) * alpha + EYE_HEIGHT,
    p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha,
  );
  // camera life (bob, landing dip, sprint FOV): the render camera only; shots use `eye`
  const dtSec = Math.min(dtMs, 100) / 1000;
  if (p.landTick !== lastLandTick) { lastLandTick = p.landTick; feel.land(p.landSpeed); }
  if (wasSprinting && !p.sprinting) sprintEndAt = now;
  wasSprinting = p.sprinting;
  const speedH = Math.hypot(p.vel.x, p.vel.z);
  feel.update(dtSec, speedH, p.grounded, p.sprinting, controls.ads);
  if (feel.stepThisFrame > 0 && tuning.feel.footsteps) audio.step(feel.stepThisFrame);
  camRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  gfx.camera.position.copy(eye).addScaledVector(camRight, feel.offsetX);
  gfx.camera.position.y += feel.offsetY;
  gfx.camera.rotation.set(pitch, yaw, feel.roll);
  gfx.updateProjection(controls.ads, controls.ads ? 0 : feel.fovAdd);
  vm.setAspect(gfx.width / gfx.height);
  let dYaw = yaw - yaw0;
  if (dYaw > Math.PI) dYaw -= 2 * Math.PI; else if (dYaw < -Math.PI) dYaw += 2 * Math.PI;
  vm.update(now, dtSec, controls.ads, feel.sprintWeight, -dYaw, -(pitch - pitch0),
    feel.stepPhase, feel.bobWeight, feel.landDip);
  fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  for (let i = 0; i < sim.dummyCount * 2; i++) {
    dummyXZ[i] = sim.dummyPrev[i] + (sim.dummyPos[i] - sim.dummyPrev[i]) * alpha;
  }

  // 4. shots resolve against exactly what this frame draws, so feedback lands this frame
  const ready = !p.sprinting && now - sprintEndAt >= tuning.fire.sprintToFireMs;
  if (controls.fireHeld && ready && !bench.running && !panel.open && now >= nextShotAt) {
    fire(now);
    nextShotAt = now + 95; // ~10 shots/s at 60 Hz (placeholder until weapons in M2)
  }
  const hover = bench.running ? -1 : traceShot(eye, fwd, dummyXZ, sim.dummyCount, sim.world, 80).dummy;
  dummies.update(dummyXZ, hover, now);
  if (now > hitTextUntil && hitText.textContent) hitText.textContent = '';

  const speed = speedH;
  const accurate = p.grounded && speed <= tuning.movement.accurateBelow;
  crosshair.classList.toggle('moving', !accurate);
  crosshair.classList.toggle('on-target', hover >= 0);
  crosshair.classList.toggle('ads', controls.ads && tuning.feel.viewmodel);

  // 5. resolution, then draw
  if (tuning.render.dynamicResolution) gfx.scale = drs.update(dtMs, stats.intervalMs, tuning.render.minScale, stats.warm);
  else { gfx.scale = tuning.render.renderScale; drs.reset(gfx.scale); }
  gfx.render(tuning.feel.viewmodel ? vmPass : null);
  const cpuMs = performance.now() - cpu0;
  stats.push(dtMs, cpuMs);
  if (bench.running) {
    bench.rec.push(dtMs, gfx.scale);
    if (bench.done) finishBench();
  }

  if (overlay.due(now)) {
    const o = overlayInfo;
    o.renderScale = gfx.scale; o.dpr = gfx.dpr; o.width = gfx.width; o.height = gfx.height;
    o.drawCalls = gfx.drawCalls; o.triangles = gfx.triangles; o.renderer = gfx.rendererName; o.gpu = gfx.gpuName;
    o.cpuMs = cpuMs; o.inputAgeMs = controls.lastLookEventT ? now - controls.lastLookEventT : -1;
    o.pointers = controls.activePointers; o.speed = speed; o.grounded = p.grounded; o.accurate = accurate;
    o.pos = `${p.pos.x.toFixed(1)} ${p.pos.y.toFixed(2)} ${p.pos.z.toFixed(1)}  yaw ${(yaw / DEG).toFixed(0)}  shots ${shots} hits ${hits} head ${heads}`;
    o.gyro = `${tuning.gyro.mode}${controls.gyroActive ? '' : ' (no access yet)'}  a ${controls.gyroRawA.toFixed(0)} b ${controls.gyroRawB.toFixed(0)} g ${controls.gyroRawG.toFixed(0)} deg/s`;
    o.pxPerCm = `${pxPerCm(tuning).toFixed(1)} (${pxPerCmSource(tuning)})`;
    overlay.update(now, o);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { lastFrame = 0; acc = 0; audio.resume(); }
});

function begin(): void {
  audio.unlock();
  started = true;
  lastFrame = 0;
  hud.layout();
  // gyro set to on in a saved tuning: ask now, while we are inside the tap
  if (tuning.gyro.mode !== 'off') void controls.requestGyro();
}

(window as any).__aural = { sim, controls, hud, tuning, stats, gfx, bench: null, ready: true, startBench, pxPerCm: () => pxPerCm(tuning) };

requestAnimationFrame(frame);
if (params.get('bench') === 'auto') {
  started = true;
  overlay.setVisible(true);
  startBench(Number(params.get('seconds')) || 60);
} else if (params.has('autostart')) {
  begin();
} else {
  startScreen(begin);
}
