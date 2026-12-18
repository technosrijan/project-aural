import { MAP } from './sim/map';
import './style.css';
import { Vector3 } from 'three';
import { registerSW } from 'virtual:pwa-register';
import { loadTuning } from './config/tuning';
import {
  Sim, TICK_DT, BTN_ADS, BTN_FIRE, BTN_JUMP, BTN_SPRINT, BTN_WALK, BTN_RELOAD, BTN_SWAP, BTN_ABILITY, EYE_HEIGHT, TICK_RATE,
  Ev, EVF_HEAD, EVF_KILL, EVF_WORLD, EVF_SHIELD, EVF_SELL, EVF_PELLET, DUMMY_BASE, Team,
} from './sim/sim';
import { ITEM_OF_GUN, Phase, RULES_DEFAULTS, itemDef, type Item } from './sim/match';
import { smokeTarget } from './sim/smoke';
import { SmokeView } from './render/smoke';
import { MatchHud } from './hud/matchHud';
import { CameraFeel } from './game/cameraFeel';
import { ViewModel } from './render/viewmodel';
import { GameRenderer, ResolutionController } from './render/gameRenderer';
import { buildWorldMesh } from './render/worldMesh';
import { Sky } from './render/sky';
import { DummyView } from './render/dummies';
import { BlobShadows, BotView } from './render/bots';
import { LOOK } from './render/look';
import { Effects } from './render/effects';
import { CombatHud } from './hud/combatHud';
import { Controls } from './input/controls';
import { Hud } from './hud/hud';
import { FrameStats } from './debug/frameStats';
import { DebugOverlay, type OverlayInfo } from './debug/overlay';
import { TuningPanel } from './debug/panel';
import { Benchmark } from './game/bench';
import { aimSlowdown, targetUnderCrosshair } from './game/targeting';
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
const vignette = document.createElement('div');
vignette.id = 'vignette';
document.body.appendChild(vignette);
const gfx = new GameRenderer(canvas, tuning);
const sky = new Sky();
gfx.scene.add(sky.mesh);
const world = buildWorldMesh(gfx.renderer);
gfx.scene.add(world.mesh);
let bakeMs = -1;
world.baked.then((ms) => { bakeMs = ms; });
let texturesReady = false;
void world.textures.then((ok) => { texturesReady = ok; });
const sim = new Sim(tuning);
const dummies = new DummyView(sim.dummyCount);
gfx.scene.add(dummies.mesh);
const sunO = new Vector3(), sunFar = 60;
const bots = new BotView(5, (x, y, z) => sim.world.raycast(sunO.set(x, y, z), LOOK.sunDir, sunFar) >= sunFar);
gfx.scene.add(bots.mesh);
const shadows = new BlobShadows(16);
gfx.scene.add(shadows.mesh);
const fx = new Effects();
for (const m of fx.meshes) gfx.scene.add(m);
const smokeView = new SmokeView(sim.smokes);
gfx.scene.add(smokeView.group);
smokeView.warm(() => gfx.renderer.compile(gfx.scene, gfx.camera));
gfx.renderer.compile(gfx.scene, gfx.camera);
for (const t of fx.textures) gfx.renderer.initTexture(t);
gfx.renderer.initTexture(shadows.texture);
const feel = new CameraFeel(tuning);
const vm = new ViewModel(tuning, gfx.renderer);
const vmPass = { scene: vm.scene, camera: vm.camera };
vm.warm(() => gfx.renderer.compile(vm.scene, vm.camera));

// ---------------------------------------------------------------- input + UI
const layer = document.createElement('div');
layer.id = 'input-layer';
document.body.appendChild(layer);
const crosshair = document.createElement('div');
crosshair.id = 'crosshair';
document.body.appendChild(crosshair);
const combat = new CombatHud();
const matchHud = new MatchHud();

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
  respawn: () => { if (!sim.match) sim.respawn(); },
  startMatch: () => startMatch(),
  practice: () => startPractice(),
  setOverlay: (v) => overlay.setVisible(v),
  pxPerCmInfo: () => `${pxPerCm(tuning).toFixed(1)} (${pxPerCmSource(tuning)})`,
});
// one-tick button presses (reload, swap, ability) and a buy waiting for the next sim tick
let pendingButtons = 0;
let pendingBuy = 0;
matchHud.onBuy = (code) => { pendingBuy = code; };
matchHud.onShop = () => controls.releaseAll();
matchHud.onPlayAgain = () => startMatch();
matchHud.onPractice = () => startPractice();
controls.onAction = (id) => {
  if (id === 'ability') pendingButtons |= BTN_ABILITY;
  if (id === 'shop' && sim.match?.phase === Phase.Buy) matchHud.setShop(!matchHud.shopShowing);
  if (id === 'settings') { controls.releaseAll(); panel.toggle(); }
  if (id === 'debug') { tuning.debug.overlay = !tuning.debug.overlay; overlay.setVisible(tuning.debug.overlay); }
  if (id === 'reload') pendingButtons |= BTN_RELOAD;
  if (id === 'swap') pendingButtons |= BTN_SWAP;
  if ((id === 'slot0' || id === 'slot1') && sim.you.w.slot !== (id === 'slot0' ? 0 : 1)) pendingButtons |= BTN_SWAP;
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
// everything you can aim at this frame, as drawn: dummies first, then living bots (feet x, y, z)
const MAX_TARGETS = sim.dummyCount + 5;
const targets = new Float32Array(MAX_TARGETS * 3);
let targetCount = 0;
let acc = 0;
let lastFrame = 0;
let started = false;
let lastEvent = 0;
let shots = 0, hits = 0, heads = 0;
let killedBy = '';
let killedByHead = false;
let deathEye = 0;
let botsInView = 0;
let lastClock = -1;
// per bot: distance walked since its last footstep, and last position
const stepDist = new Float32Array(6);
const aimAt = new Vector3();
// what happened this frame, for the benchmark's slow-frame log
let fShots = 0, fHits = 0, fKills = 0, fRespawns = 0, fMarks = 0;
let prevNote = 'start', prevCpu = 0;
const muzzle = new Vector3();
const toPoint = new Vector3();
let lastLandTick = 0;
const camRight = new Vector3();
const overlayInfo: OverlayInfo = {
  renderScale: 1, dpr: 1, width: 1, height: 1, drawCalls: 0, triangles: 0, renderer: '', gpu: '',
  cpuMs: 0, inputAgeMs: -1, pointers: 0, speed: 0, grounded: false, accurate: false, pos: '', gyro: '',
  pxPerCm: '', build: __BUILD_ID__, standalone: isStandalone,
};

function startMatch(): void {
  controls.releaseAll();
  matchHud.hideOver();
  const m = tuning.match;
  sim.startMatch(m.bots, m.difficulty, { ...RULES_DEFAULTS, buyS: m.buyS, roundS: m.roundS });
  matchHud.setMatch(true);
  killedBy = '';
  lastClock = -1;
}

function startPractice(): void {
  controls.releaseAll();
  matchHud.hideOver();
  sim.startPractice();
  matchHud.setMatch(false);
  matchHud.showBanner(performance.now(), 'PRACTICE RANGE', 'Dummies behind spawn · bots on the map · smokes recharge', 'info');
}

function startBench(seconds: number): void {
  if (sim.match) startPractice();
  controls.releaseAll();
  bench.start(sim, seconds);
  lastEvent = sim.events.written;
  prevNote = 'bench start: settings closed, 5 bots placed';
  stats.dropped = 0; stats.totalFrames = 0;
  drs.reset(tuning.render.dynamicResolution ? 1 : tuning.render.renderScale);
}

function finishBench(): void {
  bench.running = false;
  bench.restore(sim);
  const result = {
    ...bench.rec.summary(stats.intervalMs),
    shots: bench.shots,
    botKills: bench.kills,
    maxBotsInView: bench.maxBotsInView,
    slowFrames: bench.rec.spikes,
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

/** Left/right position of a world point relative to where you look, -1..1. */
function panOf(x: number, z: number): number {
  toPoint.set(x - eye.x, 0, z - eye.z);
  const d = toPoint.length() || 1;
  return (toPoint.x * camRight.x + toPoint.z * camRight.z) / d;
}

/**
 * Reads what the sim did since last frame and shows it now: tracers, marks,
 * hit markers, sounds, the kill feed. Runs right after the ticks, before drawing.
 */
function handleEvents(now: number): void {
  const ev = sim.events;
  if (ev.written - lastEvent > ev.cap) lastEvent = ev.written - ev.cap;
  const ads = controls.ads ? 1 : 0;
  for (; lastEvent < ev.written; lastEvent++) {
    const e = lastEvent % ev.cap;
    const who = ev.actor[e];
    const type = ev.type[e];
    if (type === Ev.Shot) {
      fShots++;
      const v = ev.v, o = e * 9;
      const mine = who === 0;
      const bx = v[o + 3], by = v[o + 4], bz = v[o + 5];
      const pellet = (ev.flags[e] & EVF_PELLET) !== 0;
      if (mine && !pellet) {
        shots++;
        if (!bench.running) audio.gun(ev.slot[e]); else bench.shots++;
        vm.fire(now);
        feel.shot(ev.slot[e], controls.ads);
        crosshair.animate(KICK, 90);
        if (sim.gunDef(ev.slot[e]).zoom > 2) controls.dropAds();
        // tracer from roughly where the muzzle is on screen
        muzzle.copy(eye).addScaledVector(fwd, 0.7).addScaledVector(camRight, 0.13 * (1 - ads));
        muzzle.y -= 0.1 * (1 - ads) + 0.02;
        fx.tracers.add(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 0.55);
      } else if (mine) {
        fx.tracers.add(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 0.35);
      } else {
        const a = sim.actors[who];
        if (a) {
          const yw = a.s.yaw;
          muzzle.set(v[o] - Math.sin(yw) * 0.55 + Math.cos(yw) * 0.1, v[o + 1] - 0.3, v[o + 2] - Math.cos(yw) * 0.55 - Math.sin(yw) * 0.1);
          fx.tracers.add(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 1);
          if (!bench.running && !pellet) audio.gunAt(ev.slot[e], Math.hypot(v[o] - eye.x, v[o + 2] - eye.z), panOf(v[o], v[o + 2]));
        }
      }
      const tgt = ev.target[e];
      if (ev.flags[e] & EVF_WORLD) {
        fMarks++;
        fx.decals.add(bx, by, bz, v[o + 6], v[o + 7], v[o + 8], 0.07 + Math.random() * 0.03);
        fx.puffs.add(bx + v[o + 6] * 0.03, by + v[o + 7] * 0.03, bz + v[o + 8] * 0.03, 0.9, 0.8, 0.62, now);
        if (Math.hypot(bx - eye.x, bz - eye.z) < 45) fx.sparks.add(bx, by, bz, v[o + 6], v[o + 7], v[o + 8], mine ? 3 : 2);
      } else if (tgt >= 0) {
        fx.puffs.add(bx, by, bz, 1.0, 0.18, 0.12, now);
        fHits++;
        const head = (ev.flags[e] & EVF_HEAD) !== 0;
        if (mine) {
          hits++; if (head) heads++;
          if ((ev.flags[e] & EVF_SHIELD) && !bench.running) audio.shield();
          const kill = (ev.flags[e] & EVF_KILL) !== 0;
          combat.hitMarker(now, kill ? 2 : head ? 1 : 0, ev.dmg[e], tuning.game.damageNumbers);
          if (!bench.running) audio.hit(head);
          if (tgt >= DUMMY_BASE) dummies.flash(tgt - DUMMY_BASE, now);
          else bots.flash(tgt - 1, now, head);
        }
        if (tgt === 0) {
          const a = sim.actors[who];
          if (a) {
            combat.hurt(now, a.s.pos.x, a.s.pos.z);
            feel.hurt();
            if (!bench.running) audio.hurt(panOf(a.s.pos.x, a.s.pos.z));
          }
        }
      }
    } else if (type === Ev.Kill) {
      fKills++;
      const victim = ev.target[e];
      const head = (ev.flags[e] & EVF_HEAD) !== 0;
      const k = sim.actors[who], vi = sim.actors[victim];
      if (k && vi) combat.kill(now, k.name, vi.name, head, who === 0 || victim === 0);
      if (who === 0) { if (!bench.running) audio.kill(); else bench.kills++; }
      if (victim === 0) { killedBy = k ? k.name : '?'; killedByHead = head; }
    } else if (who === 0 && !bench.running) {
      if (type === Ev.Reload) audio.reload(sim.gunDef(ev.slot[e]).reloadMs / 1000);
      else if (type === Ev.Swap) audio.swap();
      else if (type === Ev.Dry) audio.dry();
    }
    else if (type === Ev.Phase) onPhase(now, ev.zone[e], ev.target[e], ev.slot[e]);
    else if (type === Ev.Cast) {
      if (!bench.running) { const a = sim.actors[who]; if (a) audio.smokeThrow(who === 0 ? 0 : panOf(a.s.pos.x, a.s.pos.z)); }
    } else if (type === Ev.Land) {
      const i = ev.target[e], sm = sim.smokes;
      if (!bench.running) audio.smokePop(Math.hypot(sm.x[i] - eye.x, sm.z[i] - eye.z), panOf(sm.x[i], sm.z[i]));
    } else if (type === Ev.Buy && who === 0) audio.buy((ev.flags[e] & EVF_SELL) !== 0);
    else if (type === Ev.Ability && who === 0 && !bench.running) audio.swap();
    if (type === Ev.Respawn) fRespawns++;
    if (type === Ev.Respawn && who === 0 && !bench.running) {
      yaw = sim.player.yaw; pitch = 0; deathEye = 0;
    }
  }
}
/** Round flow: banners and sounds when the match changes phase. */
function onPhase(now: number, phase: Phase, winner: number, reason: number): void {
  const m = sim.match;
  if (!m) return;
  if (phase === Phase.Buy) {
    const r = m.round, last = m.rules.winRounds * 2 - 1;
    const sub = m.score[0] === m.rules.winRounds - 1 && m.score[1] === m.rules.winRounds - 1 ? 'Last round decides it'
      : r === 1 ? 'Buy in spawn, then take the site' : `${m.score[0]} – ${m.score[1]}`;
    matchHud.showBanner(now, r === last ? 'FINAL ROUND' : `ROUND ${r}`, sub, 'round');
    killedBy = '';
    if (!bench.running) audio.buy(false);
    // the shop opens itself at the start of each buy phase
    matchHud.setShop(true);
  } else if (phase === Phase.Live) {
    matchHud.showBanner(now, 'GO', `Eliminate ${sim.actors.length - 1} defenders`, 'go', 1200);
    if (!bench.running) audio.roundStart();
  } else if (phase === Phase.End || phase === Phase.Over) {
    const won = winner === Team.Attack;
    const why = reason === 1 ? 'Time ran out' : won ? 'All defenders down' : 'You were eliminated';
    matchHud.showBanner(now, won ? 'ROUND WON' : 'ROUND LOST', why, won ? 'won' : 'lost', phase === Phase.Over ? 2000 : 3800);
    if (!bench.running) audio.roundEnd(won);
    if (phase === Phase.Over) {
      setTimeout(() => {
        if (sim.match === m) matchHud.matchOver(m.winner === Team.Attack, m.score, sim.you.kills, sim.you.deaths);
      }, 2000);
    }
  }
}

const KICK: Keyframe[] = [{ transform: 'scale(1.45)' }, { transform: 'scale(1)' }];

// ---------------------------------------------------------------- frame
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dtMs = lastFrame ? now - lastFrame : 16.67;
  lastFrame = now;
  if (!started) return;
  const cpu0 = performance.now();

  // 1. view: input that arrived since the last frame is applied now
  controls.sampleGyro(now);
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
      ? aimSlowdown(eye, fwd, targets, targetCount, sim.world, tuning) : 1;
    yaw += (controls.lookYaw * slow + controls.gyroYaw) * DEG;
    pitch += (controls.lookPitch * slow + controls.gyroPitch) * DEG;
    controls.lookYaw = controls.lookPitch = controls.gyroYaw = controls.gyroPitch = 0;
  }
  if (pitch > PITCH_LIMIT) pitch = PITCH_LIMIT; else if (pitch < -PITCH_LIMIT) pitch = -PITCH_LIMIT;
  if (yaw > Math.PI) yaw -= 2 * Math.PI; else if (yaw < -Math.PI) yaw += 2 * Math.PI;

  // 2. fixed-tick sim (bots, movement, and every shot resolve here)
  sim.syncBots();
  acc += Math.min(dtMs, 100) / 1000;
  let ticks = 0;
  const firing = bench.running ? bench.fire : controls.fireHeld && !panel.open && !matchHud.shopShowing;
  const buttons = (controls.jumpHeld ? BTN_JUMP : 0) | (controls.walk || controls.walkKey ? BTN_WALK : 0) |
    (controls.ads ? BTN_ADS : 0) | (firing ? BTN_FIRE : 0) | (controls.sprint ? BTN_SPRINT : 0);
  while (acc >= TICK_DT && ticks < 4) {
    const cmd = sim.commands.write(sim.tick + 1, moveX, moveY, yaw, pitch, buttons | pendingButtons, pendingBuy);
    pendingButtons = 0; pendingBuy = 0;
    sim.step(cmd);
    acc -= TICK_DT;
    ticks++;
  }
  if (ticks === 4 && acc > TICK_DT) acc = TICK_DT * 0.5; // can't keep up: drop time rather than spiral
  const alpha = acc / TICK_DT;

  // 3. interpolate positions; the camera uses this frame's view angles directly
  const p = sim.player;
  const you = sim.you;
  eye.set(
    p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha,
    p.prevPos.y + (p.pos.y - p.prevPos.y) * alpha + EYE_HEIGHT,
    p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha,
  );
  // camera life (bob, landing dip, sprint FOV): the render camera only; shots use `eye`
  const dtSec = Math.min(dtMs, 100) / 1000;
  if (p.landTick !== lastLandTick) { lastLandTick = p.landTick; feel.land(p.landSpeed); }
  const speedH = Math.hypot(p.vel.x, p.vel.z);
  const lateral = p.vel.x * Math.cos(yaw) - p.vel.z * Math.sin(yaw);
  feel.update(dtSec, speedH, p.grounded, p.sprinting, controls.ads, lateral);
  if (feel.stepThisFrame > 0 && tuning.feel.footsteps) audio.step(feel.stepThisFrame);
  camRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  if (!you.alive) {
    // dead: the view sinks toward the floor where you fell
    deathEye += (1.2 - deathEye) * (1 - Math.exp(-6 * dtSec));
    eye.y -= deathEye;
  }
  gfx.camera.position.copy(eye).addScaledVector(camRight, feel.offsetX);
  gfx.camera.position.y += feel.offsetY;
  // recoil: the view follows the bullets (viewKick 1 = the crosshair is where they go)
  const kick = tuning.weapons.viewKick * DEG;
  // blended between ticks, so the climb reads as a smooth punch at any frame timing
  const recP = you.w.prevRecoilP + (you.w.recoilP - you.w.prevRecoilP) * alpha;
  const recY = you.w.prevRecoilY + (you.w.recoilY - you.w.prevRecoilY) * alpha;
  gfx.camera.rotation.set(pitch + recP * kick + feel.shakePitch, yaw + recY * kick + feel.shakeYaw, feel.roll);
  const gdef = sim.gunDef(you.w.current);
  controls.zoom = gdef.zoom;
  // the zoom eases in with the gun coming up, instead of jumping on the first frame
  gfx.updateProjection(vm.adsWeight, feel.fovAdd * (1 - 0.55 * vm.adsWeight), gdef.zoom);
  vm.setAspect(gfx.width / gfx.height);
  let dYaw = yaw - yaw0;
  if (dYaw > Math.PI) dYaw -= 2 * Math.PI; else if (dYaw < -Math.PI) dYaw += 2 * Math.PI;
  const w = you.w;
  const reloadP = w.reloadT > 0 ? 1 - w.reloadT / w.reloadTotal : -1;
  const equipP = w.equipT > 0 ? w.equipT / w.equipTotal : 0;
  vm.setShade(sim.world.raycast(sunO.set(eye.x, eye.y - 0.2, eye.z), LOOK.sunDir, sunFar) >= sunFar, dtSec);
  vm.update(now, dtSec, controls.ads, feel.sprintWeight, -dYaw, -(pitch - pitch0),
    feel.stepPhase, feel.bobWeight, feel.landDip, w.current, reloadP, equipP, lateral / tuning.movement.runSpeed);
  fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

  // 4. what this frame draws: dummies and bots at their interpolated positions
  targetCount = 0;
  for (let i = 0; i < sim.dummyCount; i++) {
    const k = targetCount++ * 3;
    targets[k] = sim.dummyPrev[i * 2] + (sim.dummyPos[i * 2] - sim.dummyPrev[i * 2]) * alpha;
    targets[k + 1] = 0;
    targets[k + 2] = sim.dummyPrev[i * 2 + 1] + (sim.dummyPos[i * 2 + 1] - sim.dummyPrev[i * 2 + 1]) * alpha;
  }
  bots.update(sim.actors, alpha, sim.tick, now);
  for (let i = 0; i < bots.visibleCount; i++) {
    const bx = bots.xyz[i * 3], by = bots.xyz[i * 3 + 1], bz = bots.xyz[i * 3 + 2];
    // a bot inside or behind smoke can't be aimed at: no aim slowdown, no red crosshair
    if (sim.smokes.blocks(sim.tick, eye.x, eye.y, eye.z, bx, by + 1.3, bz)) continue;
    const k = targetCount++ * 3;
    targets[k] = bx; targets[k + 1] = by; targets[k + 2] = bz;
  }
  // tracers, marks, hit markers and sounds for this frame's shots
  handleEvents(now);
  fx.update(now, gfx.camera.quaternion);
  const simT = sim.tick - 1 + alpha;
  matchHud.smokeVeil(smokeView.update(simT, now, eye));
  if (you.alive && you.abilityOut) {
    smokeView.aim(smokeTarget(sim.world, eye.x, eye.y, eye.z, yaw, pitch, sim.smokes.def.range, aimAt));
  } else smokeView.aim(null);
  matchHud.smokeHint(you.alive && you.abilityOut);
  hud.setToggled('ability', you.abilityOut);
  hud.setBadge('ability', String(you.load.smokes));
  hud.setDisabled('ability', you.load.smokes === 0 && !you.abilityOut);
  enemySteps(dtSec);
  matchTick(now);
  const hover = bench.running ? -1 : targetUnderCrosshair(eye, fwd, targets, targetCount, sim.world);
  dummies.update(targets, 0, hover < sim.dummyCount ? hover : -1, now);
  shadows.begin();
  for (let i = 0; i < sim.dummyCount; i++) shadows.add(targets[i * 3], targets[i * 3 + 1], targets[i * 3 + 2], 0.42);
  for (let i = 0; i < bots.feetCount; i++) shadows.add(bots.feet[i * 4], bots.feet[i * 4 + 1], bots.feet[i * 4 + 2], bots.feet[i * 4 + 3]);
  shadows.end();
  botsInView = 0;
  for (let i = 1; i < sim.actors.length; i++) {
    const a = sim.actors[i];
    if (!a.alive) continue;
    toPoint.set(a.s.pos.x - eye.x, a.s.pos.y + 1 - eye.y, a.s.pos.z - eye.z);
    if (toPoint.dot(fwd) > toPoint.length() * Math.cos((gfx.camera.fov * gfx.camera.aspect * DEG) / 2)) botsInView++;
  }
  if (bench.running && botsInView > bench.maxBotsInView) bench.maxBotsInView = botsInView;

  // fight HUD
  combat.status(you.hp, w.mag[w.slot], w.reserve[w.slot], w.current, you.kills, you.deaths);
  const scoped = controls.ads && gdef.zoom > 2 && w.equipT <= 0 && w.reloadT <= 0 && you.alive;
  combat.scope(scoped);
  combat.reloading(reloadP);
  combat.dead(!you.alive, killedBy, killedByHead, sim.match ? -1 : (you.respawnAt - sim.tick) / TICK_RATE);
  const spreadPx = tuning.game.spreadCircle && you.alive
    ? (Math.tan(w.spread * DEG) / Math.tan((gfx.camera.fov * DEG) / 2)) * (window.innerHeight / 2) : 0;
  combat.update(now, yaw, eye.x, eye.z, spreadPx > 6 ? spreadPx : 0);

  const speed = speedH;
  const accurate = p.grounded && speed <= tuning.movement.accurateBelow;
  crosshair.classList.toggle('moving', !accurate);
  crosshair.classList.toggle('on-target', hover >= 0);
  crosshair.classList.toggle('ads', controls.ads && tuning.feel.viewmodel);
  crosshair.style.visibility = you.alive ? '' : 'hidden';

  // 5. resolution, then draw
  if (tuning.render.dynamicResolution) gfx.scale = drs.update(dtMs, stats.intervalMs, tuning.render.minScale, stats.warm);
  else { gfx.scale = tuning.render.renderScale; drs.reset(gfx.scale); }
  sky.update(gfx.camera.position, now / 1000);
  world.tick(now / 1000);
  gfx.render(tuning.feel.viewmodel && you.alive && !scoped ? vmPass : null);
  const cpuMs = performance.now() - cpu0;
  stats.push(dtMs, cpuMs);
  prevCpu = cpuMs;
  prevNote = (fShots + fKills + fRespawns + fMarks) === 0 ? '-'
    : `shots ${fShots} hits ${fHits} marks ${fMarks} kills ${fKills} respawns ${fRespawns}`;
  fShots = fHits = fKills = fRespawns = fMarks = 0;
  if (bench.running) {
    if (dtMs > 25) bench.rec.spike(bench.elapsed, dtMs, prevCpu, prevNote);
    bench.rec.push(dtMs, gfx.scale);
    if (bench.done) finishBench();
  }

  if (overlay.due(now)) {
    const o = overlayInfo;
    o.renderScale = gfx.scale; o.dpr = gfx.dpr; o.width = gfx.width; o.height = gfx.height;
    o.drawCalls = gfx.drawCalls; o.triangles = gfx.triangles; o.renderer = gfx.rendererName; o.gpu = gfx.gpuName;
    o.cpuMs = cpuMs; o.inputAgeMs = controls.lastLookEventT ? now - controls.lastLookEventT : -1;
    o.pointers = controls.activePointers; o.speed = speed; o.grounded = p.grounded; o.accurate = accurate;
    o.pos = `${p.pos.x.toFixed(1)} ${p.pos.y.toFixed(2)} ${p.pos.z.toFixed(1)}  yaw ${(yaw / DEG).toFixed(0)}  shots ${shots} hits ${hits} head ${heads}  bots ${sim.actors.length - 1} in view ${botsInView}  spread ${w.spread.toFixed(2)}°`;
    o.gyro = `${tuning.gyro.mode}${controls.gyroActive ? '' : ' (no access yet)'}  a ${controls.gyroRawA.toFixed(0)} b ${controls.gyroRawB.toFixed(0)} g ${controls.gyroRawG.toFixed(0)} deg/s`;
    o.pxPerCm = `${pxPerCm(tuning).toFixed(1)} (${pxPerCmSource(tuning)})`;
    overlay.update(now, o);
  }
}

/** Footsteps of running enemies, by distance and side. Walking is silent, like in a tactical shooter. */
function enemySteps(dt: number): void {
  if (bench.running) return;
  for (let i = 1; i < sim.actors.length && i < stepDist.length; i++) {
    const a = sim.actors[i];
    if (!a.alive || !a.s.grounded) { stepDist[i] = 0; continue; }
    const sp = Math.hypot(a.s.vel.x, a.s.vel.z);
    if (sp <= tuning.movement.walkSpeed + 0.3) { stepDist[i] = 0; continue; }
    stepDist[i] += sp * dt;
    if (stepDist[i] >= 1.9) {
      stepDist[i] = 0;
      audio.stepAt(Math.hypot(a.s.pos.x - eye.x, a.s.pos.z - eye.z), panOf(a.s.pos.x, a.s.pos.z), Math.min(1, sp / 5));
    }
  }
}

/** Match HUD, the clock ticks of the last ten seconds. */
function matchTick(now: number): void {
  const m = sim.match;
  let aliveA = 0, aliveB = 0;
  for (const a of sim.actors) if (a.alive) { if (a.team === Team.Attack) aliveA++; else aliveB++; }
  const you = sim.you;
  matchHud.update(now, m, sim.tick, aliveA, aliveB, sim.actors.length - 1, {
    credits: you.load.credits, primary: you.w.has(0) ? ITEM_OF_GUN[you.w.gun[0]] : 0, shield: you.load.shield, smokes: you.load.smokes, bought: you.load.bought,
  });
  if (m && m.phase === Phase.Live) {
    const left = Math.ceil((m.phaseEnd - sim.tick) / TICK_RATE);
    if (left !== lastClock) { lastClock = left; if (left <= 10 && left > 0 && !bench.running) audio.clockTick(left <= 5); }
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { lastFrame = 0; acc = 0; audio.resume(); }
});

function begin(mode: 'match' | 'practice' = 'practice'): void {
  audio.unlock();
  started = true;
  lastFrame = 0;
  hud.layout();
  if (mode === 'match') startMatch(); else startPractice();
  // gyro set to on in a saved tuning: ask now, while we are inside the tap
  if (tuning.gyro.mode !== 'off') void controls.requestGyro();
}

(window as any).__aural = {
  sim, controls, hud, tuning, stats, gfx, bench: null, ready: true, startBench, pxPerCm: () => pxPerCm(tuning),
  bakeMs: () => bakeMs,
  mapId: MAP.id,
  texturesReady: () => texturesReady,
  setView: (y: number, p: number) => { yaw = y; pitch = p; },
  combat: () => ({ shots, hits, heads, botsInView, kills: sim.you.kills, deaths: sim.you.deaths, hp: sim.you.hp }),
  startMatch, startPractice, matchHud,
  buy: (code: number) => { pendingBuy = code; },
  ability: () => { pendingButtons |= BTN_ABILITY; },
  match: () => {
    const m = sim.match, you = sim.you;
    return m ? { phase: m.phase, round: m.round, score: [...m.score], credits: you.load.credits, shield: you.load.shield,
      smokes: you.load.smokes, rifle: you.w.has(0), winner: m.winner, left: (m.phaseEnd - sim.tick) / TICK_RATE } : null;
  },
  itemName: (i: Item) => itemDef(i).name,
};

requestAnimationFrame(frame);
if (params.get('bench') === 'auto') {
  started = true;
  overlay.setVisible(true);
  startBench(Number(params.get('seconds')) || 60);
} else if (params.has('autostart')) {
  begin(params.get('autostart') === 'match' ? 'match' : 'practice');
} else {
  startScreen(begin);
}
