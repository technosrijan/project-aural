import { firstRun, needsFirstRun } from './ui/firstRun';
import { welcomeBack } from './ui/saveUi';
import { rectOf, setPromptDelay, updateViewport } from './platform/viewport';
import { MAP } from './sim/map';
import './style.css';
import './ui/theme.css';
import { Color, Vector3 } from 'three';
import { offlineState, updater } from './platform/offline';
import { loadTuning, mergeKnown, saveTuningSoon } from './config/tuning';
import {
  Sim, TICK_DT, BTN_ACT, BTN_ADS, BTN_FIRE, BTN_JUMP, BTN_SPRINT, BTN_WALK, BTN_RELOAD, BTN_SWAP, BTN_ABILITY, EYE_HEIGHT, TICK_RATE,
  BTN_CROUCH, BTN_LEAN_L, BTN_LEAN_R, CROUCH_DROP,
  Ev, EVF_HEAD, EVF_KILL, EVF_WORLD, EVF_SHIELD, EVF_SELL, EVF_PELLET, EVF_CONFIRM, DUMMY_BASE, PICK_AMMO, PICK_SWAP, Team, Actor, SQUAD_PLAN } from './sim/sim';
import { ChargeState, EndReason, ITEM_OF_GUN, Phase, READY, gunOf, hasCharge, isFfaKind, isRoundMode, type Item, RULES_DEFAULTS, type MatchKind, type MatchRules } from './sim/match';
import { MODE_INFO, DUEL_CARDS, LOADOUT_CARDS, matchName, setupMode, type ModeId } from './sim/modes';
import { ArenaFence } from './render/arenaFence';
import { ModeUi } from './ui/modeUi';
import './ui/play.css';
import { gunMarkStyles } from './ui/gunMark';
import { ChargeView } from './render/charge';
import { DropView } from './render/drops';
import { ALLY } from './render/soldier';
import type { RoundView } from './hud/matchHud';
import { smokeTarget } from './sim/smoke';
import { SmokeView } from './render/smoke';
import { MatchHud } from './hud/matchHud';
import { CameraFeel } from './game/cameraFeel';
import { ViewModel } from './render/viewmodel';
import { gunLibrary } from './render/gunLibrary';
import { GunPreview } from './render/gunPreview';
import { CATALOG } from './arsenal/catalog';
import { finishOf, pickLobby } from './arsenal/finishPick';
import { GameRenderer, ResolutionController } from './render/gameRenderer';
import { buildWorldMesh } from './render/worldMesh';
import { Sky } from './render/sky';
import { DummyView } from './render/dummies';
import { BlobShadows, BotView } from './render/bots';
import { AgentView, loadAgents } from './render/agents';
import { HeldGun } from './render/heldGun';
import { LOOK } from './render/look';
import { lightState } from './render/light';
import { Effects } from './render/effects';
import { setSkin, stood, surfaceAt } from './render/surface';
import { CombatHud } from './hud/combatHud';
import { Controls } from './input/controls';
import type { GunNow } from './input/fireAim';
import { Hud } from './hud/hud';
import { FrameStats } from './debug/frameStats';
import { DebugOverlay, type OverlayInfo } from './debug/overlay';
import { SettingsScreen } from './ui/settings';
import { Benchmark } from './game/bench';
import { PerfLab } from './game/perfLab';
import { Pacer } from './game/pacer';
import { AutoTune, dueNow, RefreshMeter, type Saved } from './game/autoTune';
import { drawnAs, firstPick, type Graphics, LEVELS, levelOf, lookOf, pickFor, qualityOf } from './game/graphics';
import type { GpuDrawer } from './gpu/drawer';
import { Engine } from './gpu/engine';
import { fullScreen } from './platform/fullscreen';
import { watchGraphics, watchTrouble } from './platform/trouble';
import { FrameProbe } from './debug/frameProbe';
import { DOING } from './debug/lossCause';
import { verdict } from './debug/shortfall';
import { PlayLog } from './game/playLog';
import { lines, mark, markLate, watch } from './debug/glitchLog';
import { aimSlowdown, targetUnderCrosshair } from './game/targeting';
import { Audio } from './audio/audio';
import { applyPlayInsets, isAndroid, isIOS, isStandalone, pxPerCm, pxPerCmSource, watchInsets } from './platform/device';
import { keepAwake, tapTick } from './platform/feel';
import { Radar } from './ui/radar';
import { GUN_NAMES } from './sim/weapons';
import { clearIntro, showIntro } from './ui/intro';
import type { ScoreRow } from './ui/scoreboard';
import { AGENTS } from './render/agentDefs';
import { base, showing } from './ui/screen';
import { GUNS, loadChoice, rotateOverlay, suppressGestures, type MenuChoice, type MenuHooks, type ModeKind } from './platform/shell';
import { acrossFor, AHEAD, backFor, EYE, LINEUP, STAGE_LENS, TILT } from './render/lineup';
import { LobbyShadow } from './render/lobbyShadow';
import { closeLobby, lobbyFrost, lobbyGun, lobbyGunRect, lobbyPlates, lobbyTab, setParty, startScreen } from './ui/lobby';
import { profile, recordMatch } from './ui/profile';

import type { Held, HostStartConfig, NetController } from './net/controller';
import type { FriendsScreen } from './net/lobbyUi';

// A newer version is asked about before the game begins (src/platform/update.ts). One that comes up later waits for the lobby:
// never under a match or in a friend's room, unless it is the very thing that keeps you out of that room
const offDoor = () => net?.role === 'guest' && !net.admitted && net.step === 'version';
if (updater) { updater.free = () => !hud.editing && !panel.open && !needsFirstRun() && (offDoor() || (base() === 'lobby' && !net)); updater.restart = () => startAgain(); }
// where earlier versions kept what they had saved of each map: the whole game is saved together now (vite.config.ts)
for (const old of ['aural-sharp', 'aural-sharp-v', 'aural-maps', 'aural-light']) void globalThis.caches?.delete(old).catch(() => false);

/** a guest finds the way back into the friend's room */
function startAgain(): void {
  const u = new URL(location.href); if (net?.role === 'guest') { u.searchParams.set('map', MAP.id); u.searchParams.set('join', net.code); }
  location.replace(u.toString());
}
watchTrouble(() => !!(window as unknown as { __boot?: Boot }).__boot?.finished, startAgain);

const params = new URLSearchParams(location.search);
const tuning = loadTuning();
// a graphics change that took the page down within its first seconds is not tried again: back to what was on before it
const TRY_KEY = 'aural:trying';
try {
  const before = localStorage.getItem(TRY_KEY);
  if (before) { localStorage.removeItem(TRY_KEY); mergeKnown(tuning.render, JSON.parse(before)); saveTuningSoon(tuning); }
} catch { /* private mode */ }
suppressGestures();
rotateOverlay();
document.documentElement.classList.toggle('android', isAndroid);

// ---------------------------------------------------------------- world
const canvas = document.createElement('canvas');
canvas.id = 'game';
document.body.appendChild(canvas);
watch(canvas);
const graphicsGone = watchGraphics(canvas, () => !!gfx.gpu, () => base() === 'lobby' && !net);
// WebGPU where the phone can run it, unless the player picked WebGL: decided here, before anything is built, so that only one
// of the two is loaded (src/gpu/engine.ts). ?webgpu=0 or 1 for one visit; late: start on WebGL and change over (checks)
const engine = new Engine(__BUILD_ID__.split(' ')[0]), sayEngine = params.get('webgpu');
if (sayEngine) tuning.render.webgl = sayEngine === '0';
if (sayEngine === '1') engine.why = '';
const askedAt = performance.now(), chip = !tuning.render.webgl && engine.wanted && sayEngine !== 'late' ? await engine.ask() : null;
mark(chip ? `WebGPU it is, asked in ${Math.round(performance.now() - askedAt)} ms` : `WebGL it is${tuning.render.webgl ? ', as picked' : engine.why ? `: ${engine.why}` : ''}`);
const gfx = new GameRenderer(canvas, tuning, !!chip);
// (the building of the town below takes a second or two of this thread: what comes from outside is on its way meanwhile)
const agentFiles = loadAgents(profile().agent);
for (const gun of [0, 1, lobbyGun()]) void gunLibrary.load(gun).catch(() => undefined);
const sky = new Sky();
gfx.scene.add(sky.mesh);
const world = buildWorldMesh(gfx.renderer, tuning.render.maxDpr >= 3 ? 8 : 4, (...a) => gfx.gpu?.array(...a) ?? null, !!chip);
setSkin(world.skin, world.parts);
gfx.scene.add(world.mesh);
// what this phone was found to hold. Not under `aural.`: it belongs to the phone, not to a save file
const AUTO_KEY = 'aural:auto';
const auto = new AutoTune(gfx.gpuName, __BUILD_ID__.split(' ')[0], (() => { try { return JSON.parse(localStorage.getItem(AUTO_KEY) ?? 'null') as Saved | null; } catch { return null; } })(),
  !matchMedia('(pointer: coarse)').matches && !isIOS);
/** Graphics for a phone that has none picked yet: what was found for it before, or a first guess. measurePhone checks a guess. */
const phonePick = () => ({ ...pickFor(Math.max(0, phoneLevel)), renderScale: 1, dynamicResolution: false, minScale: 0.85, fps: phoneFps });
let phoneLevel = auto.first.level, phoneFps = auto.first.fps;
if (!tuning.render.picked) { const { fps, ...g } = phonePick(); Object.assign(tuning.render, g); tuning.render.picked = auto.known; tuning.render.fps ||= fps; if (auto.known) saveTuningSoon(tuning); } // (a guess isn't saved: a phone with nothing saved is a new one, and gets the first-time setup)
else tuning.render.fps ||= phoneFps;
/** WebGPU draws, or is being made ready to */
let onGpu = !!chip;
/** the pick as this engine draws it */
const pickNow = () => drawnAs(tuning.render, onGpu);
const choose = () => auto.choose({ adjust: tuning.render.adjust, level: levelOf(pickNow()), fps: tuning.render.fps });
choose();
/** what the renderer is given: the pick itself, or as far below it as auto-adjust has gone */
const lookNow = (): Graphics => { const r = pickNow(); return r.adjust && auto.level > levelOf(r) ? auto.graphics : lookOf(r, r.adjust); };
// decided before anything is built, so only one set of the map's shaders is
if (lookNow().light) world.setLight(true);
let bakeMs = -1;
world.baked.then((ms) => { bakeMs = ms; });
let texturesReady = false;
// the loading screen in index.html: the script has arrived, now the map's paint and the agents
type Boot = { set(f: number, label?: string): void; done(then?: () => void): void; finished: boolean };
const boot = (window as unknown as { __boot?: Boot }).__boot;
const bootGot = { tex: false, agents: false };
const bootStep = () => {
  if (!boot || boot.finished) return;
  boot.set(0.4 + (bootGot.tex ? 0.3 : 0) + (bootGot.agents ? 0.22 : 0), !bootGot.tex ? 'Painting the map' : !bootGot.agents ? 'Waking the agents' : 'Lighting the scene');
};
bootStep();
// the notice after a restore waits until the loading screen has gone: a slow phone would miss it behind that
// (and it stays until the engine is ready: nobody sees one picture go and another come)
let engineReady = !chip, bootAsked = false, lobbyAfter = 0;
const bootDone = () => { if (!engineReady) { bootAsked = true; return; } if (boot && !boot.finished) lobbyAfter = Math.round(performance.now()); boot?.done(() => { welcomeBack(); updater?.loaded(); }); };
setTimeout(bootDone, 9000);
void world.textures.then((ok) => { texturesReady = ok; }).finally(() => { bootGot.tex = true; bootStep(); });
const sim = new Sim(tuning);
const dummies = new DummyView(sim.dummyCount);
gfx.scene.add(dummies.mesh);
const sunO = new Vector3(), sunFar = 60;
const sunTest = (x: number, y: number, z: number) => sim.world.raycast(sunO.set(x, y, z), LOOK.sunDir, sunFar) >= sunFar;
// enemies and your squad: two instanced draws, each in its own colours
const bots = new BotView(9, sunTest);
gfx.scene.add(bots.mesh);
const allyView = new BotView(4, sunTest, ALLY, 0xbff4ff);
gfx.scene.add(allyView.mesh);
// the animated agents take over from the simple soldiers once their files are in:
// enemies with a red edge glow, your squad with a cyan one
const enemyAgents = new AgentView(sunTest, 0.95, 0xff3b30);
const allyAgents = new AgentView(sunTest, 0.6, 0x39d6ff);
// a falling body slides no further than a wall, and stays off ledges
const roomO = new Vector3(), roomD = new Vector3();
enemyAgents.roomFor = allyAgents.roomFor = (x, y, z, dx, dz, far) => {
  const r = sim.world.raycast(roomO.set(x, y + 0.5, z), roomD.set(dx, 0, dz), far);
  const floor = sim.world.raycast(roomO.set(x + dx * (far - 0.4), y + 0.5, z + dz * (far - 0.4)), roomD.set(0, -1, 0), 1.2);
  return floor > 0.8 || floor < 0.2 ? 0 : r;
};
// the main menu's stage: you, alone or with the friends in your room, in the middle of the map's vista under a soft rim light
const menuAgents = new AgentView(sunTest, 0.75, -1);
menuAgents.relaxed = true;
menuAgents.armourer = () => new HeldGun(gfx.renderer);
const menuSquad: Actor[] = [0, ...LINEUP.map((_, k) => k + 1)].map((i) => new Actor(i, Team.Attack, 'Menu', 0));
let menuSquadPlaced = false;
// your agent stands on the stage (the Agents tab puts whoever you're looking at there)
let menuLead = profile().agent;
/** the agents of the friends in your room, in the places beside you; none while you play alone */
const menuFriends: number[] = [];
/** what each friend's agent holds (gun -1: an older version that doesn't say) */
const menuFriendGuns: Held[] = [];
/** what yours holds */
const heldNow = (): Held => { const gun = lobbyGun(); return { gun, finish: finishOf(gun) }; };
menuAgents.finish = (i, gun) => (i === 1 ? finishOf(gun) : menuFriendGuns[i - 2]?.gun === gun ? menuFriendGuns[i - 2].finish : 0);
menuAgents.pin = (i) => (i === 1 ? menuLead : menuFriends[i - 2] ?? 0);
gfx.scene.add(enemyAgents.mesh, allyAgents.mesh, menuAgents.mesh);
// how agents' poses reach the graphics chip (posesAsNumbers in charMat.ts): beside the draw, except on a few old phones without room for that many numbers
const poseRoom = (gfx.renderer.getContext().getParameter(gfx.renderer.getContext().MAX_VERTEX_UNIFORM_VECTORS) as number) >= 512;
for (const v of [enemyAgents, allyAgents, menuAgents]) v.poses(poseRoom);
let agentsReady = false;
void agentFiles.then((lib) => {
  enemyAgents.setLibrary(lib); allyAgents.setLibrary(lib); menuAgents.setLibrary(lib);
  enemyAgents.warm(() => allyAgents.warm(() => gfx.compile(gfx.scene, gfx.camera)));
  bots.mesh.visible = false; allyView.mesh.visible = false;
  dropView.setGuns(lib.guns);
  agentsReady = true;
}).catch((e) => console.warn('agents', e)).finally(() => { bootGot.agents = true; bootStep(); });
const foeView = () => (agentsReady ? enemyAgents : bots);
const allyViewNow = () => (agentsReady ? allyAgents : allyView);
const isFoe = (a: Actor) => a.squad !== sim.you.squad;
const isAlly = (a: Actor) => a.squad === sim.you.squad;
const chargeView = new ChargeView();
gfx.scene.add(chargeView.mesh, chargeView.blast);
const fence = new ArenaFence();
gfx.scene.add(fence.mesh);
// guns on the floor (Strike, Retake)
const dropView = new DropView(sim.drops.cap);
gfx.scene.add(dropView.group);
const shadows = new BlobShadows(16);
gfx.scene.add(shadows.mesh);
const fx = new Effects();
/** how big a mark each kind of gun leaves (a shotgun's pellets are small, a sniper's bullet isn't) */
const IMPACT_SIZE: Partial<Record<string, number>> = { sniper: 1.6, shotgun: 0.75, sidearm: 0.85, smg: 0.85, heavy: 1.15 };
const shotD = new Vector3(), hitColour = new Color();
let sprayHeat = 0, sprayAt = 0;
fx.sunny = sunTest;
for (const m of fx.meshes) gfx.scene.add(m);
const smokeView = new SmokeView(sim.smokes);
gfx.scene.add(smokeView.group);
smokeView.warm(() => gfx.compile(gfx.scene, gfx.camera));
gfx.compile(gfx.scene, gfx.camera);
if (!chip) for (const t of [...fx.textures, shadows.texture]) gfx.renderer.initTexture(t);
const feel = new CameraFeel(tuning);
const vm = new ViewModel(tuning, gfx.renderer);
// the sidearm and your chosen primary come down with the game; the rest once a match is under way
vm.want(1);
// a reload's sounds come with the picture: a reload that is cut short falls silent
vm.onBeat = (b) => { if (b.sfx && !bench.running) audio.handle(b.sfx, b.vol); };
vm.setArms(profile().agent);
const vmPass = { scene: vm.scene, camera: vm.camera };
{ const own = vm.build; vm.build = () => (gfx.gpu || gfx.dark ? gfx.compile(vm.scene, vm.camera) : own()); }
vm.warm(() => gfx.compile(vm.scene, vm.camera, true));

// ---------------------------------------------------------------- input + UI
const layer = document.createElement('div');
layer.id = 'input-layer';
document.body.appendChild(layer);
const crosshair = document.createElement('div');
crosshair.id = 'crosshair';
document.body.appendChild(crosshair);
const combat = new CombatHud();
const matchHud = new MatchHud();
matchHud.gunDefs = () => CATALOG.map((_, i) => sim.gunDef(i));
// the lobby armory's turning gun, drawn into the hole in its panel
const shopGun = new GunPreview(gfx);

gunMarkStyles(CATALOG.length);
const hud = new Hud(tuning);
const controls = new Controls(layer, tuning, hud);
hud.requestGyro = () => controls.requestGyro();
const stats = new FrameStats();
const overlay = new DebugOverlay(stats);
overlay.setVisible(tuning.debug.overlay);
const audio = new Audio();
const uiSound = (k: Parameters<Audio['ui']>[0]): void => { audio.ui(k); if (tuning.audio.tapFeel) tapTick(); };
audio.setMap(MAP.id);
function audioSettings(): void {
  const a = tuning.audio;
  audio.setVolumes(a.master, a.ui);
  audio.setWorld(a.ambient !== false, !!a.around);
}
const bench = new Benchmark();
const drs = new ResolutionController();
const pacer = new Pacer(), playLog = new PlayLog();
// (the chip itself is not asked in play: in the test browser that crashed the page now and then)
const playProbe = new FrameProbe(() => gfx.renderer.getContext() as WebGL2RenderingContext, (ms) => playLog.went(ms), () => {}, () => gfx.gpu?.done() ?? null);
/** what is going on in this frame, for the record of play (debug/lossCause.ts) */
const doingBits = DOING.map((_, i) => 1 << i);
let fingersWas = 0, draggedWas = 0;
function doingNow(speed: number): number {
  const f = controls.activePointers, w = sim.you.w, on = (i: number, v: boolean) => (v ? doingBits[i] : 0);
  let smoke = false; for (let i = 0; i < sim.smokes.cap; i++) if (sim.smokes.endTick[i] >= sim.tick) smoke = true;
  const d = on(0, f > 0) | on(1, f > 1) | on(2, f !== fingersWas) | on(3, controls.lookCount !== draggedWas) | on(4, controls.gyroActive && Math.abs(controls.gyroRate) > 60)
    | on(5, firingPrev) | on(6, fShots > 0) | on(7, fHits + fKills > 0) | on(8, enemyAgents.visibleCount + allyAgents.visibleCount > 2)
    | on(9, controls.ads) | on(10, w.reloadT > 0) | on(11, speed > 1) | on(12, smoke);
  fingersWas = f; draggedWas = controls.lookCount;
  return d;
}
let lastShown = 0;

// ---------------------------------------------------------------- graphics and frame rate to suit the phone
const refreshMeter = new RefreshMeter();
/** refreshes still to leave empty, to time the screen itself, and how many of them are timed */
let probing = 0, probeOf = 0;
let probed = false, drewLast = false, lastBeat = 0;
// a test browser draws a frame a second on its processor, which says nothing about a phone: tests switch it on themselves
let autoOn = !navigator.webdriver;
function probeScreen(n: number): void { probing = n + 2; probeOf = n; probed = true; refreshMeter.clear(); }
function keepAuto(): void { try { localStorage.setItem(AUTO_KEY, JSON.stringify(auto.save())); } catch { /* private mode */ } }
/** The renderer takes on what was picked. (New buffers cost a frame or so; it only ever goes up at a calm moment, and down on a phone that is late anyway.) */
function useAuto(): void {
  const g = lookNow(), was = gfx.look;
  const heavy = g.msaa !== was.msaa || g.maxDpr !== was.maxDpr;
  gfx.fineDpr = g.maxDpr < 2 ? 2 : 3;
  gfx.look = g;
  world.setLight(!!g.light, (m) => gfx.ready(m));
  if (heavy) gfx.resize();
  // Ultra's sharper far floors
  world.setAnisotropy(g.maxDpr >= 3 ? 8 : 4);
}
/** Settings, or a restored save, changed the graphics or the frame rate. */
function renderPicked(): void {
  choose();
  drs.reset(1); pacer.reset();
  useAuto();
  gfx.resize();
}
/** The other engine is about to be made ready: what it is to draw, settled before anything is built for it. */
function paintFor(webgpu: boolean): void {
  if (onGpu === webgpu) return;
  onGpu = webgpu; choose(); gfx.look = lookNow(); void world.setLight(!!gfx.look.light);
}
/** the performance check draws the same run as another graphics level would, then as before (-1) */
async function lookAs(level: number): Promise<void> {
  if (level < 0) { useAuto(); return; }
  const g = LEVELS[level].g;
  gfx.look = g; const ready = world.setLight(!!g.light, (m) => gfx.ready(m)); gfx.resize();
  await ready;
}

let drawnWith = JSON.stringify(tuning.render), tryFor = 0;
const tried = () => { clearTimeout(tryFor); try { localStorage.removeItem(TRY_KEY); } catch { /* private mode */ } };
addEventListener('pagehide', tried);
/** The player changed something in Settings. On at once, and kept once the page has lived with it for a few seconds. */
function renderChanged(): void {
  const now = JSON.stringify(tuning.render);
  if (now !== drawnWith) {
    tuning.render.picked = true; saveTuningSoon(tuning);
    try { if (!localStorage.getItem(TRY_KEY)) localStorage.setItem(TRY_KEY, drawnWith); } catch { /* private mode */ }
    clearTimeout(tryFor); tryFor = window.setTimeout(tried, 6000);
    drawnWith = JSON.stringify(tuning.render);
  }
  renderPicked(); keepAuto();
  // (a save, an Undo or a Reset can change the engine too)
  if (tuning.render.webgl !== webglWas) enginePicked();
}

/** set while a phone's first pick is being measured: what the next lobby frame does before it is drawn */
let measureNext: (() => void) | null = null, measuring = false;
/**
 * A new phone's first pick is a guess by its graphics chip, so once the lobby stands a few pictures are timed at match
 * size, and the pick goes down until they fit. A fast phone is done after the first few (a tenth of a second); after
 * that the pick is the player's and nothing moves it.
 */
async function measurePhone(): Promise<void> {
  measuring = true;
  const lookAt = (level: number) => LEVELS[onGpu ? level : Math.max(1, level)].g; // (High with WebGL is High without anti-aliasing)
  const pick = await firstPick(auto.rates, Math.max(0, phoneLevel), async (level) => {
    gfx.look = lookAt(level);
    await world.setLight(!!gfx.look.light, (m) => gfx.ready(m));
    if (gfx.gpu) { // (behind the loading screen: see menuFrame)
      holding = true; gfx.look = lookAt(level); gfx.setFine(false); await gfx.takenOn();
      const time = async (n: number) => gfx.timePicture(n); await time(2);
      const ms = Math.min(await time(4), await time(4), await time(4)); mark(`level ${level}: ${ms.toFixed(1)} ms a picture, WebGPU`);
      return ms;
    }
    return new Promise<number>((done) => { measureNext = () => {
      const scale = gfx.scale, time = (n: number) => gfx.timePicture(n) as number; gfx.look = lookAt(level); gfx.scale = 1; gfx.setFine(false); time(2);
      const ms = Math.min(time(4), time(4), time(4));
      gfx.setFine(true); gfx.scale = scale; mark(`level ${level}: ${ms.toFixed(1)} ms a picture`); done(ms);
    }; });
  });
  measuring = false;
  if (gfx.gpu) { gfx.setFine(true); holding = false; lastFrame = 0; }
  if (!tuning.render.picked) {
    phoneLevel = pick.level; if (pick.fps < 59) phoneFps = pick.fps; auto.first = { level: phoneLevel, fps: phoneFps };
    Object.assign(tuning.render, phonePick()); tuning.render.picked = true; saveTuningSoon(tuning); drawnWith = JSON.stringify(tuning.render);
    mark(`first pick: ${LEVELS[pick.level].name}, ${tuning.render.fps} fps`);
  }
  renderPicked(); keepAuto();
  if (gfx.gpu) await gfx.takenOn();
}
/** a phone that is new here and draws through WebGPU is measured before the loading screen goes */
const toMeasure = () => !!gfx.gpu && !tuning.render.picked && autoOn && texturesReady && agentsReady;

// ---------------------------------------------------------------- WebGL or WebGPU
let gpuBusy = false;
/** nothing is drawn, and a match alone stands still: an engine is being loaded behind the loading screen or the one below */
let holding = !!chip, uncover = 0;
/** how long the last change of engine took, step by step (ms) */
let changed: Record<string, number> = {};
const changing = document.createElement('div');
changing.id = 'changing'; changing.innerHTML = '<div><i></i><b>Switching graphics</b><span></span></div>'; changing.hidden = true; document.body.appendChild(changing);
const GAVE_UP = 35_000;
/** WebGPU takes the drawing on: everything is made ready for it, and the first picture drawn, before anyone sees it. */
async function startGpu(given: { device: any } | null): Promise<void> {
  engine.starting();
  const t0 = performance.now(), step = (k: string) => { changed[k] = Math.round(performance.now() - t0); };
  const c = given ?? await engine.ask(); if (!c) throw new Error(engine.why);
  paintFor(true);
  let g: GpuDrawer | null = null, over = false;
  const work = async () => {
    const mod = await import('./gpu/drawer'); step('asked');
    g = new mod.GpuDrawer(document.createElement('canvas'), gfx.renderer, c.device, (why) => gfx.leaveGpu(why));
    const d = g; d.onMade = (n, of) => { if (boot && !boot.finished && !engineReady && bootGot.tex && bootGot.agents) boot.set(0.92 + 0.07 * (n / of), 'Lighting the scene'); };
    const first = gfx.headStart(d, [shopGun]); first.catch(() => {});
    // (on a slow line the lobby comes without all of its paint, as it always has)
    await Promise.race([Promise.all([world.textures, world.baked, agentsIn]), new Promise((r) => setTimeout(r, boot?.finished === false ? 9000 : 0))]); step('files'); if (over) return;
    await first; if (over) return;
    world.shade((target, scene, camera, first) => d.sun(target, scene, camera, first)); step('shadows');
    await gfx.handOver(d, [{ ...vmPass, both: gfx.look.dynamicResolution || gfx.look.renderScale < 1 }, shopGun]); step('ready');
  };
  try {
    await Promise.race([work(), new Promise((_, no) => setTimeout(() => no(new Error('WebGPU took too long')), GAVE_UP))]);
  } catch (e) { over = true; gfx.leaveGpu(); (g as GpuDrawer | null)?.close(); throw e; }
  const d = g! as GpuDrawer; mark(`WebGPU ready after ${changed.ready} ms: ${d.made} ways of painting (${d.took.join(' + ')} ms)`);
  engine.drawing(performance.now());
}
/** WebGL takes the drawing on. Only on a phone without WebGPU is it there from the start, so it is loaded now. */
async function startGl(): Promise<void> {
  const t0 = performance.now(); paintFor(false);
  await gfx.takeBack(() => world.forWebGL(), [{ ...vmPass, both: true }, shopGun]);
  changed = { webgl: Math.round(performance.now() - t0) }; mark(`WebGL ready after ${changed.webgl} ms`);
}
/**
 * A change of engine with the game up: a plain screen covers it, a match alone waits, and both go on once the other engine has
 * drawn its first pictures. With friends the match can't wait for one phone: it runs on underneath, and you stand still.
 */
async function changeEngine(work: () => Promise<void>, say: string): Promise<void> {
  const t0 = performance.now(), seen = engineReady && boot?.finished !== false;
  gpuBusy = holding = true; panel.refresh(); controls.releaseAll();
  if (seen) { uncover = 0; changing.querySelector('span')!.textContent = say; changing.hidden = false; changing.classList.remove('out'); await new Promise<void>((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 120); }); }
  try { await work(); await firstPictures(seen); } catch (e) { console.warn('engine', e); }
  gpuBusy = holding = false; lastFrame = 0; controls.releaseAll(); panel.refresh();
  if (seen) uncover = 4;
  mark(`engine changed in ${Math.round(performance.now() - t0)} ms`);
  if (gfx.dark) { changing.hidden = true; graphicsGone(); } // neither of them draws: a word, and a button that starts again
}
/** The engine that is there now draws everything once, out of sight. If WebGPU breaks even at that, WebGL is loaded after all. */
async function firstPictures(shown = false): Promise<void> {
  for (let i = 0; i < 2; i++) {
    pacer.reset(); drs.reset(1); gfx.resize(); if (base() === 'play') warmPlay();
    if (shown && !gfx.dark) await gfx.settle();
    if (!gfx.dark || gfx.renderer.getContext().isContextLost()) return;
    engine.failed(engine.why || 'the first pictures failed'); await startGl();
  }
}
const toGl = (say: string) => changeEngine(async () => { if (gfx.renderer.getContext().isContextLost()) return; await startGl(); }, say);
const STOPPED = 'WebGPU stopped on this phone, so WebGL takes over.';
let webglWas = tuning.render.webgl;
function enginePicked(): void { const was = webglWas; webglWas = tuning.render.webgl; if (was !== webglWas) renderChanged(); void drawSystem(); }
/** Takes on what Settings says. */
async function drawSystem(): Promise<void> {
  if (gpuBusy || !engineReady) return;
  if (tuning.render.webgl) { engine.left(); if (gfx.gpu) { gfx.leaveGpu(); await toGl('Getting WebGL ready.'); } return; }
  if (gfx.gpu || !('gpu' in navigator)) return;
  engine.again();
  await changeEngine(async () => { try { await startGpu(null); } catch (e) { console.warn('WebGPU', e); engine.failed(String((e as Error)?.message ?? e)); await startGl(); } }, 'Getting WebGPU ready.');
}
/** while the game opens: the engine this phone has */
async function firstEngine(): Promise<void> {
  if (chip) {
    gpuBusy = true;
    try { await startGpu(chip); } catch (e) { console.warn('WebGPU', e); engine.failed(String((e as Error)?.message ?? e)); await startGl().catch((x) => console.warn('WebGL', x)); }
    await firstPictures().catch((x) => console.warn('WebGL', x));
    gpuBusy = false; if (gfx.dark) graphicsGone();
  }
  engineReady = true; holding = false; lastFrame = 0; if (bootAsked) bootDone();
  if (sayEngine === 'late') void drawSystem();
}
gfx.onGpuLost = (why) => {
  // (still starting: whoever starts it sees to it)
  if (gpuBusy) { engine.why ||= why; return; }
  // (taken away while the game was put aside: the phone wanted the memory, and that says nothing against WebGPU here)
  if (document.hidden) { engine.left(); engine.why = why; } else engine.failed(why);
  void toGl(STOPPED);
};
document.addEventListener('visibilitychange', () => engine.put(document.hidden, performance.now(), !!gfx.gpu));
addEventListener('pagehide', () => engine.put(true, performance.now(), false));
const agentsIn = new Promise<void>((done) => { const look = () => (bootGot.agents ? done() : setTimeout(look, 60)); look(); });

renderPicked();
audioSettings();
const panel = new SettingsScreen(tuning, {
  layoutChanged: () => hud.layout(),
  renderChanged: () => renderChanged(),
  phonePick,
  offline: offlineState,
  frameRates: () => auto.bestRates,
  topRate: () => auto.best,
  ultra: () => ((window.devicePixelRatio || 1) <= 2 ? 'Ultra looks the same as High on this screen.' : auto.guess > 0 ? 'Ultra is too heavy for this phone.' : ''),
  graphicsNow: () => {
    const m = gfx.matchPicture, down = tuning.render.adjust && auto.level > levelOf(pickNow()), q = down ? LEVELS[auto.level].name : qualityOf(tuning.render);
    return { is: [q ? q[0].toUpperCase() + q.slice(1) : 'Custom', `${auto.fps} fps`, `Anti-aliasing ${m.smooth ? 'on' : 'off'}`, `${m.width} × ${m.height}`, ...(gfx.gpu ? ['WebGPU'] : [])], why: auto.say() };
  },
  antiAliased: () => pickNow().msaa,
  enginePicked: () => enginePicked(),
  webgpu: () => ({
    off: 'gpu' in navigator ? '' : isIOS ? 'WebGPU needs iOS 26 or newer.' : 'This browser doesn’t have WebGPU.',
    on: gfx.gpu ? true : gpuBusy && !tuning.render.webgl && !engine.why,
    say: gpuBusy ? 'Getting ready.' : engine.why && !tuning.render.webgl && 'gpu' in navigator ? (engine.given ? 'WebGPU went wrong on this phone, so WebGL draws until the next version of Aural. Pick WebGPU to try it again.' : 'WebGPU went wrong on this phone, so WebGL draws. The next time Aural opens it tries again.') : '',
  }),
  audioChanged: () => audioSettings(),
  requestGyro: () => controls.requestGyro(),
  // from the lobby, Done comes back here; in a match, back to the fight
  editHud: () => { controls.releaseAll(); hud.setEditing(true, base() === 'play' ? null : () => panel.show()); },
  runBenchmark: () => { fromLobby(); startBench(60); },
  runCheck: () => { fromLobby(); void startLab(); },
  lastMinute: () => { if (playLog.ready) showPlayLog(); },
  connection: () => showConnection(),
  glitchReport: () => showGlitches(),
  credits: () => void fetch(`${import.meta.env.BASE_URL}licences.txt`).then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
    .then((t) => showText('Credits and licences', '', t), () => showText('Credits and licences', '<p>They couldn’t be loaded. Connect to the internet and try again.</p>', '')),
  setOverlay: (v) => overlay.setVisible(v),
  pxPerCmInfo: () => `${pxPerCm(tuning).toFixed(1)}, ${pxPerCmSource(tuning)}`,
  playing: () => base() === 'play',
  inPractice: () => base() === 'play' && !sim.match && !net,
  respawn: () => { if (!sim.match) sim.respawn(); },
  toMenu: () => { if (net) { void openFriends(); return; } startPractice(); showMenu(); },
  sound: (k) => uiSound(k),
});
// one-tick button presses (reload, swap, ability) and a buy waiting for the next sim tick
let pendingButtons = 0;
let pendingBuy = 0;
matchHud.onBuy = (code) => { pendingBuy = code; };
const modeUi = new ModeUi();
modeUi.onPick = (code) => { pendingBuy = code; vm.want(gunOf(code as Item)); };
modeUi.onReady = () => { pendingBuy = READY; };
matchHud.onShop = () => controls.releaseAll();
matchHud.onPlayAgain = () => {
  if (net) {
    if (net.role === 'host') net.start();
    else matchHud.showBanner(performance.now(), 'WAITING FOR THE HOST', 'The host starts the next match', 'info');
    return;
  }
  startMatch();
};
matchHud.onPractice = () => { if (!net) startPractice(); };
matchHud.withFriends = () => !!net;
matchHud.onMenu = () => { if (net) { void openFriends(); return; } startPractice(); showMenu(); };
matchHud.onBoard = () => {
  const m = sim.match;
  if (!m) return;
  audio.ui('tap');
  matchHud.showBoard(performance.now(), scoreRows(), isFfaKind(m.kind), isRoundMode(m.kind) ? `Round ${m.round + 1}` : MODE_TITLE[m.kind] ?? 'Scoreboard',
    `${MAP.name} · ${isRoundMode(m.kind) ? `first to ${m.rules.winRounds}` : m.kind === 'ladder' ? `${sim.ladder.length} guns` : `first to ${m.rules.killTarget}`}`, isFfaKind(m.kind) ? null : [m.score[0], m.score[1]]);
};
// the minimap, and what it shows this frame
const radar = new Radar(MAP);
const radarDots = new Float32Array(16 * 3);
const spottedUntil = new Float64Array(16);
let streak = 0, streakAt = 0;
// a red flash over the picture when you're hit; fades in the frame loop
let hurtFlash = 0;
let firingPrev = false;
// the view's tilt into a peek, eased
let leanRoll = 0;
// the latest muzzle flash lighting the map: where, and how bright (fades in a few frames)
let flashI = 0;
const flashP = new Vector3();
let heartAt = 0;
controls.onAction = (id) => {
  if (id === 'ability') pendingButtons |= BTN_ABILITY;
  if (id === 'shop' && sim.match?.phase === Phase.Buy) matchHud.setShop(!matchHud.shopShowing);
  if (id === 'settings') { controls.releaseAll(); panel.toggle(); }
  if (id === 'debug') { tuning.debug.overlay = !tuning.debug.overlay; overlay.setVisible(tuning.debug.overlay); }
  if (id === 'reload') pendingButtons |= BTN_RELOAD;
  if (id === 'swap') pendingButtons |= BTN_SWAP;
  if ((id === 'slot0' || id === 'slot1') && sim.you.w.slot !== (id === 'slot0' ? 0 : 1)) pendingButtons |= BTN_SWAP;
};

const onResize = () => { updateViewport(); applyPlayInsets(); gfx.resize(); hud.layout(); radar.resize(); combat.placeFeed(); };
applyPlayInsets();
// the controls can move (layout editor, presets): keep the minimap clear of them
setInterval(() => { if (!hud.editing) { radar.place(); combat.placeFeed(); } keepAwake(base() !== 'lobby'); }, 2000);
window.addEventListener('resize', onResize);
// Android: the status bar goes. Coming out of it (the back gesture) lets go of every finger, so nobody runs on by themselves
fullScreen(() => { controls.releaseAll(); lastFrame = 0; setTimeout(onResize, 250); });
if (isAndroid) watchInsets(onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
onResize(); // the phone may have been turned while all of the above was being built

// ---------------------------------------------------------------- view state
let yaw = sim.player.yaw;
let pitch = 0;
const PITCH_LIMIT = (89 * Math.PI) / 180;
const DEG = Math.PI / 180;
const fwd = new Vector3();
const eye = new Vector3();
// everything you can aim at this frame, as drawn: dummies first, then living bots (feet x, y, z)
const MAX_TARGETS = sim.dummyCount + 9;
const targets = new Float32Array(MAX_TARGETS * 3);
let targetCount = 0;
let acc = 0;
/** what is left of the knock the last hits gave your aim (rad) */
let flinchP = 0, flinchY = 0;
let lastFrame = 0;
let lastEvent = 0;
let shots = 0, hits = 0, heads = 0;
/** damage you've done to each player since they last came back, for the death screen */
const dealt = new Map<number, number>();
/** the scoreboard's title in the modes without rounds */
const MODE_TITLE: Record<string, string> = { tdm: 'Team deathmatch', ffa: 'Deathmatch', ladder: 'Gun ladder' };
let deathEye = 0;
// round modes: the teammate you watch after you die (-1 none), and the fire button last frame (a tap moves on)
let specIdx = -1;
let specFirePrev = false;
let botsInView = 0;
let lastClock = -1;
// the menu hid the characters and props; they come back when play starts
let menuHidden = false;
let menuFrames = 0;
/** when the start screen was last seen over the lobby */
let lobbySince = performance.now();
/** how much of the screen's sharpness the lobby is drawn at (see lobbyPace) */
let lobbyScale = 1, lobbySlow = 0, lobbyAt = 0;
let stageShadow: LobbyShadow | null = null;
let menuRest = false, menuSkip = 0, lastTouchAt = 0;
window.addEventListener('pointerdown', () => { lastTouchAt = performance.now(); audio.wake(); }, { capture: true, passive: true });
// iOS lets sound begin only as a finger lifts from a tap, and a call, another app or a page opened by itself can have it off: see
// audio/keeper.ts. A swipe or a long press doesn't count as a tap; where the browser says which it was, go by that
for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(ev, () => audio.check(navigator.userActivation?.isActive ?? true), { capture: true, passive: true });
setInterval(() => audio.check(false), 1000);
/**
 * Android only: going between the lobby and a match changes the size of the picture, and some phones' GPUs show bits of
 * old memory while the new one fills. The picture waits behind the lobby's own dark for the first few frames, then fades in.
 */
const veil = isAndroid ? document.createElement('div') : null;
if (veil) { veil.id = 'veil'; document.body.appendChild(veil); }
let curtainFor = 0;
function curtain(): void { if (veil) { veil.classList.add('on'); curtainFor = 6; } }

function restoreAfterMenu(): void {
  if (!menuHidden) return;
  menuHidden = false; audio.wake();
  dummies.mesh.visible = true; shadows.mesh.visible = true; chargeView.mesh.visible = true; dropView.setVisible(true);
  bots.mesh.visible = !agentsReady; allyView.mesh.visible = !agentsReady;
  enemyAgents.mesh.visible = true; allyAgents.mesh.visible = true;
  menuAgents.mesh.visible = false;
  if (stageShadow) stageShadow.mesh.visible = false;
  if (gfx.setFine(false)) curtain();
  gfx.scale = lobbyScale = 1;
}

/**
 * Stands the squad in the street its map names for the lobby, with the best thing on that map behind them: your
 * agent in front, up to four friends behind (render/lineup.ts), each with their own gun. The camera
 * is low, the way a poster is shot, so there is room above their heads for a tower.
 */
const STAGE = MAP.look.lobby ?? [MAP.look.menuView[0], 0, MAP.look.menuView[2], MAP.look.menuView[3]] as const;
const stageYaw = STAGE[3], stageX = -Math.sin(stageYaw), stageZ = -Math.cos(stageYaw);
/** how much further off the squad stands, to make room for friends */
let stageBack = 0;
function placeMenuSquad(): void {
  const guns = [0, 2, 4, 1, 3], first = !menuSquadPlaced;
  LINEUP.forEach(([side, back, turn], k) => {
    const a = menuSquad[k + 1], d = AHEAD + back + stageBack;
    menuShow[k + 1] = true;
    a.alive = true; a.acting = false;
    a.s.pos.set(STAGE[0] + stageX * d - stageZ * side, STAGE[1], STAGE[2] + stageZ * d + stageX * side);
    a.s.prevPos.copy(a.s.pos); a.s.vel.set(0, 0, 0);
    a.s.yaw = a.s.prevYaw = stageYaw + Math.PI + turn; a.s.pitch = -0.05; a.s.grounded = true;
    if (first) a.w.gun[a.w.slot] = guns[k];
  });
  menuSquadPlaced = true;
}
const menuShow: boolean[] = [];
// per bot: distance walked since its last footstep, and last position
const stepDist = new Float32Array(16);
// what the menu picked: Play again repeats it
let choice: MenuChoice = loadChoice();
const view: RoundView = { sA: 0, sB: 0, aliveA: 0, totalA: 0, aliveB: 0, totalB: 0, label: '', obj: '', planted: false };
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

/**
 * Clears away everything a match has on: panels, lines and marks on the screen, held buttons and aim, picks on
 * their way to the sim, sounds still to come, and how hurt you looked. Called on every way out of a match and
 * into one, because the frame loop that keeps these up to date stops the moment the lobby is up.
 */
function clearPlay(): void {
  controls.releaseAll(); controls.dropAds(); controls.rescopePending = controls.relockPending = false;
  matchHud.clear(); combat.clear(); modeUi.clear(); clearIntro();
  audio.hush();
  pendingButtons = pendingBuy = 0;
  hurtFlash = 0; gfx.hurt = 0; gfx.lowHealth = 0; flinchP = flinchY = 0; deathEye = 0; leanRoll = 0;
  flashI = 0; world.flash(0, 0, 0, 0);
  unscopeAt = 0; scopedNow = false; swayX = swayY = scopeHeld = 0;
  specIdx = -1; specFirePrev = firingPrev = false; streak = 0; dealt.clear(); spottedUntil.fill(0);
  crosshair.style.visibility = '';
  lastEvent = sim.events.written; // nothing the old match still had to say is told in the next one
  acc = 0;
}

function startMatch(): void {
  world.sharpen();
  auto.matchStart(); useAuto();
  if (choice.kind === 'practice') { startPractice(); return; }
  clearPlay();
  // a new match: everyone may play a different agent
  enemyAgents.seed = allyAgents.seed = Math.floor(Math.random() * AGENTS.length);
  const m = tuning.match;
  const setup = setupMode(choice.kind as ModeId, { size: choice.kind === 'duel' ? choice.duelSize : choice.size, length: choice.length, primary: choice.primary, buyS: m.buyS, roundS: m.roundS });
  const kind = setup.kind;
  sim.startMatch(setup.bots, m.difficulty, setup.rules, { kind, allies: setup.allies, primary: setup.primary });
  afterMatchStart(kind, setup.rules);
}

/** What every match start shows, on your own or with friends: HUD, intro, sounds. */
function afterMatchStart(kind: MatchKind, rules: MatchRules): void {
  mark(`match: ${kind}`);
  const setup = { rules };
  matchHud.economy = kind === 'strike';
  sim.you.look = profile().agent;
  matchHud.setMatch(true);
  vm.want(sim.you.w.gun[0]);
  setTimeout(() => gunLibrary.prefetchAll(), 6000);
  dealt.clear(); yaw = sim.player.yaw; pitch = 0; flinchP = flinchY = 0;
  lastClock = -1;
  streak = 0;
  const who = (a: Actor) => ({ name: a.index === 0 ? 'You' : a.name, you: a.index === 0,
    agent: a.index === 0 ? AGENTS[profile().agent].name : AGENTS[(isAlly(a) ? allyAgents : enemyAgents).agentOf(a.index, a.look)].name });
  showIntro({
    mode: matchName(kind, setup.rules), map: MAP.name,
    side: kind === 'duel' ? `Arena around ${sim.match!.arenaSite === 0 ? 'A' : 'B'} · same guns for both · first to ${setup.rules.winRounds}`
      : kind === 'retake' ? `${sim.you.team === Team.Attack ? 'You guard the charge first' : 'You retake first'} · first to ${setup.rules.winRounds}`
      : kind === 'strike' ? `${sim.you.team === Team.Attack ? 'You attack first' : 'You defend first'} · first to ${setup.rules.winRounds}`
      : kind === 'ladder' ? `${sim.ladder.length} guns · first kill with the ${GUN_NAMES[sim.ladder[sim.ladder.length - 1]]} wins`
        : kind === 'ffa' ? `Everyone for themselves · first to ${setup.rules.killTarget}` : `First team to ${setup.rules.killTarget}`,
    allies: isFfaKind(kind) ? [] : sim.actors.filter((a) => isAlly(a)).map(who),
    foes: sim.actors.filter((a) => isFoe(a)).map(who),
  });
  audio.ui('whoosh');
}

function startPractice(): void {
  mark('practice');
  clearPlay();
  sim.startPractice();
  matchHud.setMatch(false);
  matchHud.showBanner(performance.now(), 'PRACTICE RANGE', 'Dummies behind spawn · bots on the map · smokes recharge', 'info');
}

function startBench(seconds: number): void {
  if (sim.match) startPractice();
  controls.releaseAll();
  world.sharpen();
  bench.start(sim, seconds);
  lastEvent = sim.events.written;
  prevNote = 'bench start: settings closed, 5 bots placed';
  stats.late = 0; stats.totalFrames = 0;
  drs.reset(gfx.look.dynamicResolution ? 1 : gfx.look.renderScale);
  warmPlay();
}

/** The full performance check (game/perfLab.ts): the benchmark's route, once per part. */
const lab = new PerfLab({
  gfx,
  hud: (v) => document.body.classList.toggle('lab-nohud', !v),
  radar: (v) => radar.show(v),
  agents: (v) => { labAgents = v; },
  gun: (v) => { labGun = v; },
  look: (level) => { void lookAs(level); },
});
let labAgents = true, labGun = true;
/** the performance check draws every how many-th refresh */
const labEvery = () => Math.max(1, Math.round(auto.refresh / 60));
async function startLab(): Promise<void> {
  if (sim.match) startPractice();
  bench.lab = true;
  startBench(1e9);
  // everything a later part draws with is built before the first: another graphics level has no anti-aliasing, so every surface is
  // set up again. Built at the switch, it showed as dropped frames in that part
  while (gpuBusy) await new Promise((r) => setTimeout(r, 100));
  await lookAs(1); warmPlay(); await lookAs(-1); warmPlay();
  await gfx.gpu?.prepare([{ ...vmPass, both: true }]).catch(() => {}); // (one part draws the gun straight to the screen)
  lab.start(() => { bench.elapsed = 0; bench.toStart(sim); }, (parts) => {
    bench.lab = false;
    bench.running = false;
    bench.restore(sim);
    const r = { check: 1, build: __BUILD_ID__, map: MAP.id, backing: `${gfx.width}x${gfx.height}`, gpu: gfx.gpuName, ...picked(Math.round(auto.refresh / labEvery())), standalone: isStandalone,
      msInRange: '<15.5 | 15.5-18.5 | 18.5-21.5 | 21.5-25.5 | 25.5-34.5 | over', parts };
    if (__TESTING__) dev.lab = r;
    const n = parts[0] as { avgFps: number; missed: number; frames: number };
    showFigures('Full performance check', `<p>With everything drawn: ${n.avgFps.toFixed(1)} frames a second on average, aiming for ${r.aimFps}, and ${n.missed} of ${n.frames + n.missed} never came. Copy the figures and send them on.</p>`, r);
  });
}

/** a check picked in Settings over the lobby: the lobby goes first, or it runs unseen and never ends */
function fromLobby(): void { if (base() === 'lobby') enterPlay(); }

/** what the game was set to and after, for every set of figures: nothing here is measured but the screen's own speed. (aimFps was called lockedFps) */
function picked(aimFps = auto.fps) {
  return { drawnWith: gfx.rendererName, startMs: { ...changed, lobby: lobbyAfter }, ...(gfx.gpu?.late ? { madeLate: gfx.gpu.late, lateOnes: gfx.gpu.lateOnes.slice(0, 12) } : {}), ...(engine.why ? { webgpuStopped: engine.why } : {}), aimFps, screenHz: auto.refresh, ...(auto.saving ? { savingPower: true } : {}), graphics: qualityOf(tuning.render) ?? 'custom', antiAliasing: gfx.look.msaa, autoAdjust: tuning.render.adjust ? (auto.level > levelOf(pickNow()) ? `on, now ${LEVELS[auto.level].name}` : 'on') : 'off', fpsPicked: tuning.render.fps };
}

function finishBench(): void {
  bench.running = false;
  bench.restore(sim);
  const result = {
    ...bench.rec.summary(auto.lateMs),
    shots: bench.shots,
    botKills: bench.kills,
    maxBotsInView: bench.maxBotsInView,
    slowFrames: bench.rec.spikes,
    ...picked(),
    // the most drawn in any one frame of the run, and the average
    drawCalls: bench.rec.mostDraws,
    triangles: bench.rec.mostTris,
    trianglesMean: bench.rec.meanTris,
    backing: `${gfx.width}x${gfx.height} @dpr ${gfx.dpr}`,
    renderer: gfx.rendererName,
    gpu: gfx.gpuName,
    userAgent: navigator.userAgent,
    standalone: isStandalone,
    build: __BUILD_ID__,
    dynamicResolution: gfx.look.dynamicResolution,
    warmMs: Math.round(lastWarmMs),
  };
  if (__TESTING__) dev.bench = result;
  showFigures('Benchmark result', runSummary({ ...result, sharpness: result.avgRenderScale }), result);
}

/** The run in a sentence and four numbers, above the full figures: the same for the benchmark and for real play. */
function runSummary(r: { avgFps: number; aimFps: number; frames: number; missedFrames: number; missedPct: number; p99Ms: number; maxMs: number; sharpness: number; savingPower?: boolean }): string {
  const cell = (v: string, n: string) => `<span><b>${v}</b>${n}</span>`;
  return `<p>${verdict(r, !!r.savingPower)}</p><div class="bench-nums">${cell(r.avgFps.toFixed(1), `average, aim ${Math.round(r.aimFps)}`)}${cell(String(r.missedFrames), `missed of ${r.frames + r.missedFrames}`)}${cell(`${Math.round(r.p99Ms)} ms`, 'slowest 1%')}${cell(`${Math.round(r.sharpness * 100)}%`, 'sharpness')}</div>`;
}

function showPlayLog(): void {
  const s = playLog.summary(auto.lateMs), r = { play: true, build: __BUILD_ID__, map: MAP.id, ...s, ...picked(), standalone: isStandalone };
  const [, , p99Ms, maxMs] = s.frameMs['p50 p95 p99 max'];
  showFigures('Your last minute of play', runSummary({ ...r, p99Ms, maxMs, sharpness: s.sharpness }), r);
}
/** How the link ran in the last match with friends: from a file that is only there once Play with friends has been open. */
function showConnection(): void {
  const r = netReport?.();
  if (!r) { showFigures('Connection report', '<p>Nothing yet. Play a match with friends first, then open this.</p>', { connection: 'no match with friends since the game was opened' }); return; }
  showFigures('Connection report', '<p>How your last match with friends ran. Copy it and send it on, from both phones if you can. It holds no names, codes or addresses.</p>',
    { ...r, build: __BUILD_ID__, on: (navigator as { connection?: { type?: string; effectiveType?: string } }).connection?.type, userAgent: navigator.userAgent });
}
/** For a glitch: what happened in the last minutes, and on what phone. The GPU's error flag is only read here, because asking stalls it. */
function showGlitches(): void {
  const gl = gfx.renderer.getContext(), mem = gfx.renderer.info.memory;
  showFigures('Glitch report', '<p>Open this right after a glitch, copy it and send it on. It holds nothing about your friends or your room.</p>', {
    glitch: 1, build: __BUILD_ID__, sound: audio.report(), map: MAP.id, gpu: gfx.gpuName, picture: `${gfx.width}x${gfx.height}`, screen: `${screen.width}x${screen.height} at ${devicePixelRatio}`, standalone: isStandalone,
    ...picked(), glError: gl.getError(), contextLost: gl.isContextLost(), textures: mem.textures, geometries: mem.geometries, userAgent: navigator.userAgent, now: `${base()}${net ? `, with friends as ${net.role}` : ''}`, log: lines(),
  });
}


const showFigures = (title: string, say: string, r: object): void => showText(title, say, JSON.stringify(r, null, 1));
function showText(title: string, say: string, text: string): void {
  const m = document.createElement('div');
  m.className = 'bench-modal';
  m.innerHTML = `<h2>${title}</h2>` + say + '<textarea readonly></textarea>' +
    '<div><button data-a="copy">Copy</button><button data-a="close">Close</button></div>';
  m.querySelector('textarea')!.value = text;
  m.addEventListener('click', async (e) => {
    const a = (e.target as HTMLElement).dataset.a;
    if (a === 'copy') { try { await navigator.clipboard.writeText(text); (e.target as HTMLElement).textContent = 'Copied'; } catch { m.querySelector('textarea')!.select(); } }
    if (a === 'close') m.remove();
  });
  document.body.appendChild(m);
}

/** Which way a world point is from you, as you face. One object, reused: read it at once. */
const dirHere = { pan: 0, front: 1 };
function dirOf(x: number, z: number): typeof dirHere {
  const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz) || 1;
  dirHere.pan = (dx * camRight.x + dz * camRight.z) / d;
  dirHere.front = (dx * camRight.z - dz * camRight.x) / d;
  return dirHere;
}
/** Left/right position of a world point relative to where you look, -1..1. */
function panOf(x: number, z: number): number {
  toPoint.set(x - eye.x, 0, z - eye.z);
  const d = toPoint.length() || 1;
  return (toPoint.x * camRight.x + toPoint.z * camRight.z) / d;
}

/**
 * How a sound at a world point reaches you, as a low-pass cutoff in Hz (0: untouched). A wall in
 * between muffles it a lot, coming from behind you a little, which is what tells front from back
 * when left and right sound the same.
 */
function cutOf(x: number, y: number, z: number): number {
  toPoint.set(x - eye.x, y - eye.y, z - eye.z);
  const d = toPoint.length();
  if (d < 1) return 0;
  toPoint.multiplyScalar(1 / d);
  if (sim.world.raycast(eye, toPoint, d) < d - 0.4) return 1100;
  const front = toPoint.x * -Math.sin(yaw) + toPoint.z * -Math.cos(yaw);
  return front < -0.2 ? 2600 : 0;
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
      // with friends: the host saying what your shot (already drawn) hit
      const confirm = (ev.flags[e] & EVF_CONFIRM) !== 0;
      if (confirm) { /* only the hit below */ } else if (mine && !pellet) {
        hud.pulse('fire'); hud.pulse('fireLeft');
        shots++;
        if (!bench.running) audio.gun(ev.slot[e]); else bench.shots++;
        vm.fire(now);
        const sdef = sim.gunDef(ev.slot[e]), sniper = CATALOG[ev.slot[e]]?.cls === 'sniper';
        feel.shot(SHAKE_CLASS[CATALOG[ev.slot[e]]?.cls ?? 'rifle'] ?? 0, controls.ads);
        hud.crosshairKick(sdef.zoom > 2 ? 10 : 5 + sdef.recoilScale * 3);
        flashI = 1.7; flashP.copy(eye).addScaledVector(fwd, 0.9); flashP.y -= 0.1;
        if (sniper && !bench.running) audio.bolt(ev.slot[e]);
        if (sdef.zoom > 2) {
          // the shot lands in the scope first: the reticle jumps and the view punches up, then
          // the scope comes off for the bolt (instead of vanishing on the very frame you fired)
          if (combat.scoped) { combat.scopeKick(); unscopeAt = now + 140; } else controls.dropAds(tuning.hudOpts.rescope);
        }
        // tracer from roughly where the muzzle is on screen
        muzzle.copy(eye).addScaledVector(fwd, 0.7).addScaledVector(camRight, 0.13 * (1 - ads));
        muzzle.y -= 0.1 * (1 - ads) + 0.02;
        const quiet = CATALOG[ev.slot[e]]?.sound.quiet;
        fx.tracer(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, quiet ? 0.3 : 0.7);
        if (sniper) fx.beam(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 0.55, 0.7, 0.9);
        // smoke off the barrel, thicker the longer you spray; none in the way of a scope or a careful first shot
        sprayHeat = Math.min(1, sprayHeat * Math.exp(-(now - sprayAt) / 500) + 0.16); sprayAt = now;
        if (sprayHeat > 0.3 && ads < 1) fx.wisp(muzzle.x + fwd.x * 0.25, muzzle.y + 0.02, muzzle.z + fwd.z * 0.25, sprayHeat, now);
      } else if (mine) {
        fx.tracer(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 0.4);
      } else {
        const a = sim.actors[who];
        if (a) {
          const yw = a.s.yaw;
          muzzle.set(v[o] - Math.sin(yw) * 0.55 + Math.cos(yw) * 0.1, v[o + 1] - 0.3, v[o + 2] - Math.cos(yw) * 0.55 - Math.sin(yw) * 0.1);
          const view = isFoe(a) ? foeView() : allyViewNow();
          if ('muzzleOf' in view) (view as AgentView).muzzleOf(who, muzzle);
          const g = CATALOG[ev.slot[e]], quiet = !!g?.sound.quiet;
          shotD.set(bx - v[o], by - v[o + 1], bz - v[o + 2]).normalize();
          if (!pellet) fx.muzzle(muzzle.x, muzzle.y, muzzle.z, shotD.x, shotD.y, shotD.z, Math.min(1.5, g?.pose.flashSize ?? 1), quiet, now);
          if (!quiet) fx.tracer(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 1);
          // an enemy bullet that just missed: you hear it go past, on its own side
          if (!bench.running && sim.you.alive && ev.target[e] !== 0 && isFoe(a)) {
            const L = Math.hypot(bx - v[o], by - v[o + 1], bz - v[o + 2]), t = Math.max(0, Math.min(L, (eye.x - v[o]) * shotD.x + (eye.y - v[o + 1]) * shotD.y + (eye.z - v[o + 2]) * shotD.z));
            const px = v[o] + shotD.x * t, py = v[o + 1] + shotD.y * t, pz = v[o + 2] + shotD.z * t, miss = Math.hypot(px - eye.x, py - eye.y, pz - eye.z);
            if (t > 4 && t < L - 0.05 && miss < 2.2) audio.whiz(miss, dirOf(px, pz));
          }
          if (g?.cls === 'sniper') fx.beam(muzzle.x, muzzle.y, muzzle.z, bx, by, bz, now, 0.9, 0.6, 0.4);
          // a bot's flash lights its surroundings too, if it's near and brighter than what's lit now
          const fd = Math.hypot(muzzle.x - eye.x, muzzle.z - eye.z);
          if (fd < 35 && flashI < 0.9) { flashI = 1.1; flashP.copy(muzzle); }
          if (!bench.running && !pellet) audio.gunAt(ev.slot[e], Math.hypot(v[o] - eye.x, v[o + 2] - eye.z), dirOf(v[o], v[o + 2]), cutOf(v[o], v[o + 1], v[o + 2]));
        }
      }
      const tgt = ev.target[e];
      if (ev.flags[e] & EVF_WORLD) {
        fMarks++;
        const far = Math.hypot(bx - eye.x, by - eye.y, bz - eye.z);
        const surf = surfaceAt(sim.world, bx, by, bz, v[o + 6], v[o + 7], v[o + 8], hitColour);
        fx.impact(bx + v[o + 6] * stood.off, by + v[o + 7] * stood.off, bz + v[o + 8] * stood.off, v[o + 6], v[o + 7], v[o + 8], surf, hitColour, far, IMPACT_SIZE[CATALOG[ev.slot[e]]?.cls ?? 'rifle'] ?? 1, now);
        if (!bench.running) audio.impact(surf, far, dirOf(bx, bz), far > 6 ? cutOf(bx + v[o + 6] * 0.1, by + v[o + 7] * 0.1, bz + v[o + 8] * 0.1) : 0);
      } else if (tgt >= 0) {
        fHits++;
        const head = (ev.flags[e] & EVF_HEAD) !== 0;
        shotD.set(bx - v[o], by - v[o + 1], bz - v[o + 2]).normalize();
        // not on yourself: a burst in your own face would only blind you
        if (tgt !== 0) fx.body(bx, by, bz, shotD.x, shotD.y, shotD.z, head, (ev.flags[e] & EVF_SHIELD) !== 0, (ev.flags[e] & EVF_KILL) !== 0, Math.hypot(bx - eye.x, bz - eye.z), now);
        if (mine) {
          hits++; if (head) heads++;
          if ((ev.flags[e] & EVF_SHIELD) && !bench.running) audio.shield();
          const kill = (ev.flags[e] & EVF_KILL) !== 0;
          combat.hitMarker(now, kill ? 2 : head ? 1 : 0, ev.dmg[e], tuning.game.damageNumbers, head);
          // a kill has its own sound: the plain hit under it would only blur the knock
          if (!bench.running && !(kill && tgt < DUMMY_BASE)) audio.hit(head);
          if (kill) feel.kill(head);
          if (tgt >= DUMMY_BASE) dummies.flash(tgt - DUMMY_BASE, now);
          else { (isFoe(sim.actors[tgt]) ? foeView() : allyViewNow()).flash(tgt, now, head, kill); dealt.set(tgt, kill ? 0 : (dealt.get(tgt) ?? 0) + ev.dmg[e]); }
        }
        if (tgt === 0) {
          const a = sim.actors[who];
          if (a) {
            combat.hurt(now, a.s.pos.x, a.s.pos.z);
            // where the shot came from, relative to where you look: -1 left .. 1 right
            const bearing = Math.atan2(-(a.s.pos.x - eye.x), -(a.s.pos.z - eye.z)) - yaw;
            const side = Math.max(-1, Math.min(1, -Math.sin(bearing)));
            const heavy = Math.min(1, ev.dmg[e] / 60);
            feel.hurt(side, heavy);
            // the hit knocks your aim a little (up, and away from the shooter), the same for everyone, and
            // it settles back within a third of a second: being shot first must not cost you your aim for good
            if (!bench.running) { const fp = Math.min(0.8 * DEG - flinchP, (0.25 + 0.35 * heavy) * DEG), fy = side * 0.2 * DEG; if (fp > 0) { pitch += fp; flinchP += fp; } yaw += fy; flinchY += fy; }
            hurtFlash = Math.min(1, hurtFlash + 0.45 + heavy * 0.5);
            if (!bench.running) audio.hurt(panOf(a.s.pos.x, a.s.pos.z));
          }
        }
      }
    } else if (type === Ev.Kill) {
      fKills++;
      const victim = ev.target[e];
      const head = (ev.flags[e] & EVF_HEAD) !== 0;
      const k = sim.actors[who], vi = sim.actors[victim];
      const fell = who === victim && (ev.flags[e] & EVF_WORLD) !== 0; // fell out of the map
      const blast = who === victim; // the charge went off (or a fall)
      if (k && vi) combat.kill(now, fell ? 'Fall' : blast ? 'Charge' : k.name, vi.name, head, who === 0 || victim === 0, !blast && isAlly(k), isAlly(vi), blast ? -1 : k.w.current);
      if (who === 0 && !blast) {
        // kill streaks: within 4 s of each other, or all in one Strike round
        streak = now - streakAt < 4000 || (sim.match?.kind === 'strike' && streak > 0) ? streak + 1 : 1;
        streakAt = now;
        if (!bench.running) audio.kill(head, streak); else bench.kills++;
        combat.callout(now, streak, head, vi?.name ?? '');
        if (tuning.audio.tapFeel && !bench.running) tapTick();
      }
      if (victim === 0) {
        combat.killedBy({ killer: fell ? 'a fall' : blast ? 'the blast' : k ? k.name : '?', agent: blast || !k ? '' : AGENTS[(isAlly(k) ? allyAgents : enemyAgents).agentOf(k.index, k.look)].name, gun: blast || !k ? -1 : k.w.current, head,
          left: k ? Math.ceil(k.hp) : 0, dealt: Math.round(dealt.get(who) ?? 0) });
        streak = 0; specIdx = -1;
      }
    } else if (who === 0 && !bench.running) {
      if (type === Ev.Swap) audio.swap();
      else if (type === Ev.Dry) audio.dry();
      else if (type === Ev.OutOfAmmo) combat.notice(now, `Out of ammo · ${GUN_NAMES[ev.slot[e]] ?? ''} out`, true);
      else if (type === Ev.Pickup) {
        const f = ev.flags[e], name = GUN_NAMES[ev.slot[e]] ?? '';
        combat.notice(now, f & PICK_AMMO ? `+ ${name} ammo` : f & PICK_SWAP ? `Swapped for ${name}` : `Picked up ${name}`);
        audio.ui('select');
      }
    }
    else if (type === Ev.Phase) onPhase(now, ev.zone[e], ev.target[e], ev.slot[e]);
    else if (type === Ev.Charge) onCharge(now, who, ev.zone[e], ev.target[e]);
    else if (type === Ev.Cast) {
      if (!bench.running) { const a = sim.actors[who]; if (a) audio.smokeThrow(who === 0 ? 0 : panOf(a.s.pos.x, a.s.pos.z)); }
    } else if (type === Ev.Land) {
      const i = ev.target[e], sm = sim.smokes;
      if (!bench.running) audio.smokePop(Math.hypot(sm.x[i] - eye.x, sm.z[i] - eye.z), panOf(sm.x[i], sm.z[i]));
    } else if (type === Ev.Buy && who === 0) {
      audio.buy((ev.flags[e] & EVF_SELL) !== 0);
      // Gun Ladder: you moved up a rung
      const st = ev.slot[e];
      if (sim.match?.kind === 'ladder' && (st & 0x40) && !bench.running) {
        const n = sim.ladder.length, g = sim.ladder[Math.min(st & 0x3f, n - 1)];
        matchHud.showBanner(performance.now(), (st & 0x3f) === n - 1 ? 'LAST GUN' : 'NEXT GUN', `${GUN_NAMES[g]} · ${(st & 0x3f) + 1} of ${n}`, 'go', 1400);
      }
    }
    else if (type === Ev.Ability && who === 0 && !bench.running) audio.swap();
    if (type === Ev.Respawn) fRespawns++;
    if (type === Ev.Respawn && who === 0 && !bench.running) {
      yaw = sim.player.yaw; pitch = 0; flinchP = flinchY = 0; deathEye = 0; specIdx = -1;
    }
  }
}
/** Round flow: banners and sounds when the match changes phase. winner: squad (actor in free-for-all). */
function onPhase(now: number, phase: Phase, winner: number, reason: number): void {
  const m = sim.match;
  if (!m) return;
  const you = sim.you, attacking = you.team === Team.Attack;
  squadSite = -1;
  if (phase === Phase.Buy && m.kind === 'duel') {
    streak = 0;
    const card = DUEL_CARDS[m.cards[0]], last = m.rules.winRounds * 2 - 1;
    const level = m.score[0] === m.rules.winRounds - 1 && m.score[1] === m.rules.winRounds - 1;
    matchHud.showBanner(now, m.round === last ? 'FINAL ROUND' : `ROUND ${m.round}`,
      `${level ? 'Last round decides it · ' : ''}Everyone has the ${GUN_NAMES[card.gun]}`, 'round', 2200);
    if (!bench.running) audio.buy(false);
  } else if (phase === Phase.Buy && m.kind === 'retake') {
    streak = 0;
    const site = m.charge.site === 0 ? 'A' : 'B', last = m.rules.winRounds * 2 - 1;
    const level = m.score[0] === m.rules.winRounds - 1 && m.score[1] === m.rules.winRounds - 1;
    matchHud.showBanner(now, m.round === last ? 'FINAL ROUND' : `ROUND ${m.round}`,
      level ? 'Last round decides it' : attacking ? `Charge down on ${site} · you guard it` : `Charge down on ${site} · retake and defuse`, 'round', 2200);
    if (!bench.running) audio.buy(false);
  } else if (phase === Phase.Buy) {
    streak = 0;
    const r = m.round, last = m.rules.winRounds * 2 - 1;
    const swapNow = m.rules.swapAfter > 0 && r === m.rules.swapAfter + 1;
    const sub = swapNow ? `You ${attacking ? 'attack' : 'defend'} now · money resets`
      : m.score[0] === m.rules.winRounds - 1 && m.score[1] === m.rules.winRounds - 1 ? 'Last round decides it'
        : r === 1 ? (attacking ? 'Buy, then plant the charge on A or B' : 'Buy, then hold A and B') : `${m.score[0]} – ${m.score[1]}`;
    matchHud.showBanner(now, swapNow ? 'SWITCHING SIDES' : r === last ? 'FINAL ROUND' : `ROUND ${r}`, sub, 'round', swapNow ? 3000 : 2200);
    if (!bench.running) audio.buy(false);
    // the shop opens itself at the start of each buy phase
    matchHud.setShop(true);
  } else if (phase === Phase.Live) {
    if (m.kind === 'duel') matchHud.showBanner(now, 'FIGHT', 'Last one standing takes the round', 'go', 1200);
    else if (m.kind === 'retake') matchHud.showBanner(now, 'GO', attacking ? 'Hold the site until it goes off' : `Retake ${m.charge.site === 0 ? 'A' : 'B'} · defuse it`, 'go', 1400);
    else if (m.kind === 'strike') matchHud.showBanner(now, 'GO', attacking ? 'Plant the charge on A or B' : 'Hold A and B · defuse if they plant', 'go', 1400);
    else matchHud.showBanner(now, matchName(m.kind).toUpperCase(),
      m.kind === 'tdm' ? `First team to ${m.rules.killTarget} kills` : m.kind === 'ladder' ? `${m.rules.ladderKills} kills move you to the next gun`
        : `First to ${m.rules.killTarget} kills`, 'go', 2000);
    if (!bench.running) audio.roundStart();
  } else if (!isRoundMode(m.kind)) {
    // team deathmatch and free-for-all end straight to the results
    const won = winner === 0;
    const draw = winner < 0;
    matchHud.showBanner(now, 'MATCH OVER', draw ? 'Level on kills' : won ? 'You win' : isFfaKind(m.kind) ? `${sim.actors[winner]?.name ?? '?'} wins` : 'They win',
      draw ? 'round' : won ? 'won' : 'lost', 1800);
    if (!bench.running) audio.roundEnd(won);
    setTimeout(() => { if (sim.match === m) showResults(); }, 1800);
  } else if (reason === EndReason.Draw) {
    matchHud.showBanner(now, 'ROUND DRAWN', 'Level on health · nobody scores', 'round', 3000);
  } else {
    const won = winner === 0;
    const why = reason === EndReason.Health ? (won ? 'Time: your side had more health left' : 'Time: their side had more health left')
      : reason === EndReason.Detonated ? 'The charge went off'
      : reason === EndReason.Defused ? 'The charge was defused'
        : reason === EndReason.Time ? (won ? 'Time ran out: sites held' : 'Time ran out')
          : won ? 'Enemy team eliminated' : 'Your team was eliminated';
    matchHud.showBanner(now, won ? 'ROUND WON' : 'ROUND LOST', why, won ? 'won' : 'lost', phase === Phase.Over ? 2000 : 3800);
    if (!bench.running) audio.roundEnd(won);
    if (phase === Phase.Over) setTimeout(() => { if (sim.match === m) showResults(); }, 2000);
  }
}

/** End screen for whatever mode just finished. */
function showResults(): void {
  mark('match over');
  const m = sim.match, you = sim.you;
  if (!m) return;
  const rows = scoreRows(), ffa = isFfaKind(m.kind);
  if (isRoundMode(m.kind)) matchHud.matchOver(m.winner === 0 ? 1 : 0, `${m.score[0]} – ${m.score[1]}`, you.kills, you.deaths, '', rows);
  else if (m.kind === 'tdm') matchHud.matchOver(m.winner === 0 ? 1 : m.winner < 0 ? -1 : 0, `${m.score[0]} – ${m.score[1]}`, you.kills, you.deaths, '', rows);
  else if (m.kind === 'ladder') {
    const sc = (a: Actor) => a.ladderStep * 100 + a.ladderKills;
    const order = [...sim.actors].sort((a, b) => sc(b) - sc(a) || a.deaths - b.deaths);
    const rank = order.indexOf(you) + 1, top = order[0], n = sim.ladder.length;
    matchHud.matchOver(m.winner === 0 ? 1 : m.winner < 0 ? -1 : 0, `#${rank} of ${order.length}`, you.kills, you.deaths,
      m.winner === 0 ? 'First to the top of the ladder' : m.winner < 0 ? `Level at the top on gun ${top.ladderStep + 1} of ${n}`
        : `${top.name} won on gun ${top.ladderStep + 1} of ${n}`, rows, ffa);
  } else {
    const order = [...sim.actors].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const rank = order.indexOf(you) + 1, top = order[0];
    matchHud.matchOver(m.winner === 0 ? 1 : m.winner < 0 ? -1 : 0, `#${rank} of ${order.length}`, you.kills, you.deaths,
      m.winner < 0 ? `Level at the top on ${top.kills} kills` : m.winner === 0 ? 'Most kills in the match' : `${top.name} won with ${top.kills}`, rows, ffa);
  }
  audio.ui('whoosh');  // career, level and the day's challenges (bots-only matches and friends' matches both count; the benchmark doesn't)
  if (!bench.running) {
    const top = rows.length ? [...rows].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths)[0] : null;
    const won = m.winner === 0 ? 1 : m.winner < 0 ? -1 : 0;
    const res = recordMatch({ kind: m.kind, map: MAP.id, won, kills: you.kills, deaths: you.deaths, heads: you.heads,
      rounds: isRoundMode(m.kind) ? m.score[0] : 0, mvp: !!top && top.you && you.kills > 0 });
    matchHud.overXp(res);
  }
}

/** Everyone in the match, for the scoreboard: callsign, agent, kills, deaths. */
function scoreRows(): ScoreRow[] {
  return sim.actors.map((a) => ({
    name: a.index === 0 ? 'You' : a.name,
    agent: a.index === 0 ? AGENTS[profile().agent].name : AGENTS[(a.squad === sim.you.squad ? allyAgents : enemyAgents).agentOf(a.index, a.look)].name,
    kills: a.kills, deaths: a.deaths, alive: a.alive, squad: a.index === 0 ? 0 : a.squad === sim.you.squad ? 0 : 1, you: a.index === 0,
    gun: a.squad === sim.you.squad && a.alive ? a.w.current : -1,
  }));
}

/** the site your squad's bots are going to this round (-1 not settled): shown while you carry the charge */
let squadSite = -1;
/** The charge: banners and sounds. what: ChargeState, or 9 picked up, 10 plant started, 11 defuse started, SQUAD_PLAN. */
function onCharge(now: number, who: number, what: number, site: number): void {
  const m = sim.match;
  if (!m) return;
  const you = sim.you, mine = who >= 0 && sim.actors[who]?.squad === you.squad;
  const siteName = site === 0 ? 'A' : site === 1 ? 'B' : '';
  if (what === SQUAD_PLAN) { if (mine) squadSite = site; return; }
  if (what === ChargeState.Planted) {
    matchHud.showBanner(now, 'CHARGE PLANTED', `Site ${siteName} · ${m.rules.fuseS} s to the blast` + (you.team === Team.Defend ? ' · defuse it' : ''), mine ? 'go' : 'lost', 2200);
    if (!bench.running) audio.armed();
  } else if (what === ChargeState.Defused) {
    if (!bench.running) audio.safe();
  } else if (what === ChargeState.Detonated) {
    const ch = m.charge;
    chargeView.explode(now, ch.x, ch.y, ch.z);
    fx.blast(ch.x, ch.y, ch.z, now);
    feel.hurt();
    if (!bench.running) audio.blast(Math.hypot(ch.x - eye.x, ch.z - eye.z), dirOf(ch.x, ch.z));
  } else if (what === 9 && who === 0) {
    matchHud.showBanner(now, 'YOU HAVE THE CHARGE', 'Plant it on A or B', 'info', 1600);
  } else if (what === 10 || what === 11) {
    const a = who >= 0 ? sim.actors[who] : null;
    if (a && !bench.running) audio.work(what === 11, who === 0 ? 0 : Math.hypot(a.s.pos.x - eye.x, a.s.pos.z - eye.z), dirOf(a.s.pos.x, a.s.pos.z), who === 0 ? 0 : cutOf(a.s.pos.x, a.s.pos.y + 0.6, a.s.pos.z));
  }
}


// ---------------------------------------------------------------- frame
/** what a fire button that aims needs to know of the gun in your hand (input/fireAim.ts) */
const gunIs: GunNow = { gun: 0, kind: 'hip', able: false, empty: false };
function gunNow(): GunNow {
  const you = sim.you, w = you.w, spec = CATALOG[w.current], scope = sim.gunDef(w.current).zoom > 2, loaded = w.mag[w.slot] > 0;
  gunIs.gun = w.current;
  // a smoke in hand, planting, the shop: the button is only a button
  gunIs.kind = !you.alive || you.abilityOut || you.acting || matchHud.shopShowing || spec?.cls === 'shotgun' ? 'hip' : scope ? 'scope' : 'aim';
  gunIs.able = loaded && w.reloadT <= 0 && (!scope || w.cooldown <= 0);
  gunIs.empty = !loaded && w.reloadT <= 0;
  gunIs.due = w.tapBuf > 0 || w.burstLeft > 0;
  return gunIs;
}

// tests can turn the crank themselves: so many frames, so far apart, however slow the machine draws them
let byHand = false, handing = false;
function stepFrames(n: number, ms = 1000 / 60): void {
  if (!n) { byHand = false; requestAnimationFrame(frame); return; }
  byHand = handing = true;
  let t = lastFrame;
  // in the lobby only the last of them is drawn: nobody sees the others, and at full sharpness they take the test machine minutes
  const quiet = base() === 'lobby';
  for (let i = 0; i < n; i++) { t += ms; gfx.idle = quiet && i < n - 1; frame(t); }
  handing = gfx.idle = false;
}

function frame(now: number): void {
  if (byHand && !handing) return;
  if (!byHand) requestAnimationFrame(frame);
  // how fast the screen itself runs, read off refreshes nothing was drawn on
  if (!byHand) {
    const hz = refreshMeter.tick(now, !drewLast, probing > 0 ? probeOf : 24, probing > 0), news = autoOn && auto.beat(now - lastBeat);
    lastBeat = now;
    if (hz) probing = 0;
    // (what went before was judged by the wrong speed: the resolution starts afresh too)
    if ((hz && auto.setRefresh(hz)) || news) { pacer.reset(); drs.reset(1); useAuto(); keepAuto(); mark(`screen ${auto.refresh} Hz, ${auto.fps} fps`); }
    if (gfx.stale) probing = 0; // nothing on the canvas: this one is needed
    if (probing > 0) { drewLast = false; if (--probing > 0) return; auto.probeDone(); }
  }
  // an engine is being loaded: nothing is drawn, and the game waits, unless friends are in it
  if (holding && !(engineReady && net?.inMatch)) { drewLast = false; lastFrame = 0; return; }
  // the frame rate it aims for: the refreshes in between are left out, evenly
  // (the performance check aims for 60 or as near as the screen has it, so its figures compare from phone to phone)
  if (lastFrame && !gfx.stale && !dueNow(now, lastFrame, lab.running ? labEvery() : auto.every, auto.refresh)) { drewLast = false; return; }
  drewLast = true;
  const dtMs = lastFrame ? now - lastFrame : 16.67;
  lastFrame = now;
  if (dtMs > 2.5 * auto.targetMs && dtMs > 60 && !byHand) markLate(dtMs);
  if (curtainFor > 0 && --curtainFor === 0) veil!.classList.remove('on');
  if (uncover > 0 && --uncover === 0) { changing.classList.add('out'); setTimeout(() => { if (!holding) changing.hidden = true; }, 260); }
  // a friends' room can be open over a match that goes on
  const inMenu = base() === 'lobby' || (base() === 'friends' && !net?.inMatch);
  // in a match a quick tilt upright doesn't throw up the turn-sideways screen
  setPromptDelay(inMenu ? 0 : 450);
  audio.setPlaying(!inMenu && !bench.running);
  if (inMenu && now - lastTouchAt > 20_000 && !net) audio.rest();
  if (inMenu) {
    controls.lookYaw = controls.lookPitch = controls.gyroYaw = controls.gyroPitch = 0; // turning the phone here aims nothing later
    menuFrame(now);
    auto.pause();
    // once the lobby stands: a blink of empty refreshes, to learn the screen's own speed
    if ((!probed || (auto.wantProbe && !probing)) && (boot?.finished !== false ? menuFrames > 20 : toMeasure() && menuFrames > 2)) probeScreen(12);
    // and on a phone that is new here, once: what a picture costs it
    else if (toMeasure() && !measuring && auto.timed && !auto.saving && boot?.finished === false) void measurePhone().catch((e) => { console.warn('measure', e); measuring = holding = false; autoOn = false; });
    else if (!tuning.render.picked && !measuring && autoOn && !gfx.gpu && !gpuBusy && auto.timed && !auto.saving && texturesReady && agentsReady && menuFrames > 60 && !panel.open && !needsFirstRun()) void measurePhone();
    return;
  }
  const cpu0 = performance.now();
  // even steps in time with the screen, drawing as close to the newest tick as it can (see Pacer)
  const stepMs = pacer.step(dtMs, auto.targetMs, stats.warm, acc * 1000);
  // a knock from being hit wears off by itself, back to where you were aiming
  if (flinchP !== 0 || flinchY !== 0) {
    const k = 1 - Math.exp(-11 * Math.min(dtMs, 100) / 1000), dp = flinchP * k, dy = flinchY * k;
    pitch -= dp; yaw -= dy; flinchP -= dp; flinchY -= dy;
    if (Math.abs(flinchP) + Math.abs(flinchY) < 1e-5) { pitch -= flinchP; yaw -= flinchY; flinchP = flinchY = 0; }
  }

  // 1. view: input that arrived since the last frame is applied now
  // for the even beat the screen shows frames on, not for the uneven moment this one was called at
  // (and never earlier than the last frame stood for: nothing on screen may run backwards)
  const shown = lastShown = Math.max(lastShown, now - pacer.behind);
  controls.sampleGyro(shown);
  const gyroTurn = controls.gyroYaw;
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
  scopeSway(stepMs / 1000);
  if (pitch > PITCH_LIMIT) pitch = PITCH_LIMIT; else if (pitch < -PITCH_LIMIT) pitch = -PITCH_LIMIT;
  if (yaw > Math.PI) yaw -= 2 * Math.PI; else if (yaw < -Math.PI) yaw += 2 * Math.PI;

  // 2. fixed-tick sim (bots, movement, and every shot resolve here)
  sim.syncBots();
  acc += Math.min(stepMs, 100) / 1000;
  let ticks = 0;
  // after a burst on a pushed stick, sprint again once the gun has fired (a tap waits out the sprint-to-fire delay)
  if (controls.relockPending && !controls.fireHeld) { const yw = sim.you.w; if (yw.tapBuf <= 0 && yw.sprintBlock <= 0) controls.relockSprint(); }
  // a tap that came and went between frames still pulls the trigger for a tick
  const trigger = controls.trigger(now, gunNow());
  const firing = bench.running ? bench.fire : trigger && !panel.open && !matchHud.shopShowing;
  const buttons = (controls.jumpHeld ? BTN_JUMP : 0) | (controls.walk || controls.walkKey ? BTN_WALK : 0) |
    (controls.ads ? BTN_ADS : 0) | (firing ? BTN_FIRE : 0) | (controls.sprint && !firing ? BTN_SPRINT : 0) |
    (controls.crouching ? BTN_CROUCH : 0) | (controls.leanLeft ? BTN_LEAN_L : 0) | (controls.leanRight ? BTN_LEAN_R : 0) |
    (!bench.running && (controls.actKey || matchHud.actHeld) ? BTN_ACT : 0);
  while (acc >= TICK_DT && ticks < 4) {
    const cmd = sim.commands.write(sim.tick + 1, moveX, moveY, yaw, pitch, buttons | pendingButtons, pendingBuy);
    pendingButtons = 0; pendingBuy = 0;
    net?.preTick();
    sim.step(cmd);
    net?.postTick(cmd);
    acc -= TICK_DT;
    ticks++;
  }
  if (ticks === 4 && acc > TICK_DT) acc = TICK_DT * 0.5; // can't keep up: drop time rather than spiral
  // a fresh trigger pull never waits a frame for the clock: run the next tick now and let the
  // following frame make up the time, so the shot shows on the frame your thumb lands
  if (ticks === 0 && firing && !firingPrev && acc > -TICK_DT * 0.5) {
    const cmd = sim.commands.write(sim.tick + 1, moveX, moveY, yaw, pitch, buttons | pendingButtons, pendingBuy);
    pendingButtons = 0; pendingBuy = 0;
    net?.preTick();
    sim.step(cmd);
    net?.postTick(cmd);
    acc -= TICK_DT;
  }
  firingPrev = firing;
  const alpha = Math.max(0, acc / TICK_DT);
  // what this frame shows is what the next shot is judged against: you hit what you saw. (With friends,
  // the host works out what a guest saw of others; a guest only says how far behind it drew itself.)
  sim.you.selfAt = sim.tick - 1 + alpha;
  sim.you.seenAt = net?.isClient ? NaN : sim.you.selfAt;

  // with friends: the other players between the host's last two updates
  net?.beforeRender(now);
  // 3. interpolate positions; the camera uses this frame's view angles directly
  const p = sim.player;
  const you = sim.you;
  // crouch lowers the eye and a peek moves it sideways (and tilts the view into the lean)
  const crI = p.prevCrouch + (p.crouch - p.prevCrouch) * alpha, leanI = p.prevLeanOff + (p.leanOff - p.prevLeanOff) * alpha;
  eye.set(
    p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha + Math.cos(yaw) * leanI,
    p.prevPos.y + (p.pos.y - p.prevPos.y) * alpha + EYE_HEIGHT - CROUCH_DROP * crI - 0.05 * Math.abs(p.lean),
    p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha - Math.sin(yaw) * leanI,
  );
  leanRoll += (-p.lean * 0.16 - leanRoll) * Math.min(1, (Math.min(dtMs, 100) / 1000) * 14);
  // camera life (bob, landing dip, sprint FOV): the render camera only; shots use `eye`
  const dtSec = Math.min(stepMs, 100) / 1000;
  if (p.landTick !== lastLandTick) { lastLandTick = p.landTick; feel.land(p.landSpeed); if (p.landSpeed > 4 && you.alive) fx.thud(p.pos.x, p.pos.y, p.pos.z, Math.min(1.5, p.landSpeed / 6), now); }
  const speedH = Math.hypot(p.vel.x, p.vel.z);
  const lateral = p.vel.x * Math.cos(yaw) - p.vel.z * Math.sin(yaw);
  feel.update(dtSec, speedH, p.grounded, p.sprinting, controls.ads, lateral);
  if (feel.stepThisFrame > 0 && tuning.feel.footsteps) audio.step(feel.stepThisFrame, groundAt(p.pos.x, p.pos.y, p.pos.z));
  camRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  const spec = spectateTarget(alpha);
  if (spec) {
    // out for the round in Strike: see the round through a teammate's eyes
    eye.copy(specEye);
  } else if (!you.alive) {
    // dead: the view sinks toward the floor where you fell
    deathEye += (1.2 - deathEye) * (1 - Math.exp(-6 * dtSec));
    eye.y -= deathEye;
  }
  gfx.camera.position.copy(eye);
  if (!spec) { gfx.camera.position.addScaledVector(camRight, feel.offsetX); gfx.camera.position.y += feel.offsetY; }
  // recoil: the view follows the bullets (viewKick 1 = the crosshair is where they go)
  const kick = tuning.weapons.viewKick * DEG;
  // blended between ticks, so the climb reads as a smooth punch at any frame timing
  const recP = you.w.prevRecoilP + (you.w.recoilP - you.w.prevRecoilP) * alpha;
  const recY = you.w.prevRecoilY + (you.w.recoilY - you.w.prevRecoilY) * alpha;
  if (spec) gfx.camera.rotation.set(specPitch, specYaw, 0);
  else gfx.camera.rotation.set(pitch + recP * kick + feel.shakePitch, yaw + recY * kick + feel.shakeYaw, feel.roll + leanRoll);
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
  vm.setShade(sim.world.raycast(sunO.set(eye.x, eye.y - 0.2, eye.z), LOOK.sunDir, sunFar) >= sunFar, dtSec, eye.x, eye.y - 0.3, eye.z);
  vm.drawn = you.alive && !scopedNow && !controls.ads && tuning.feel.viewmodel;
  vm.update(now, dtSec, controls.ads, feel.sprintWeight, -dYaw, -(pitch - pitch0),
    feel.stepPhase, feel.bobWeight, feel.landDip, w.current, reloadP, equipP, lateral / tuning.movement.runSpeed,
    { seconds: w.reloadTotal, empty: w.shellsOf > 0 ? w.reloadEmpty : w.mag[w.slot] <= 0, need: w.shellsOf || Math.min(gdef.mag - w.mag[w.slot], w.reserve[w.slot]), cut: w.reloadCut }, w.mag[w.slot] <= 0);
  fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

  // 4. what this frame draws: dummies and bots at their interpolated positions
  targetCount = 0;
  for (let i = 0; i < sim.dummyCount; i++) {
    const k = targetCount++ * 3;
    targets[k] = sim.dummyPrev[i * 2] + (sim.dummyPos[i * 2] - sim.dummyPrev[i * 2]) * alpha;
    targets[k + 1] = 0;
    targets[k + 2] = sim.dummyPrev[i * 2 + 1] + (sim.dummyPos[i * 2 + 1] - sim.dummyPrev[i * 2 + 1]) * alpha;
  }
  const foes = foeView(), mates = allyViewNow();
  enemyAgents.from(gfx.camera); allyAgents.from(gfx.camera);
  foes.update(sim.actors, alpha, sim.tick, shown, isFoe);
  // the teammate you're watching isn't drawn (you're looking out of their eyes)
  mates.update(sim.actors, alpha, sim.tick, shown, spec ? (a) => isAlly(a) && a.index !== specIdx : isAlly);
  for (let i = 0; i < foes.visibleCount; i++) {
    const bx = foes.xyz[i * 3], by = foes.xyz[i * 3 + 1], bz = foes.xyz[i * 3 + 2];
    // a bot inside or behind smoke can't be aimed at: no aim slowdown, no red crosshair
    if (sim.smokes.blocks(sim.tick, eye.x, eye.y, eye.z, bx, by + 1.3, bz)) continue;
    const k = targetCount++ * 3;
    targets[k] = bx; targets[k + 1] = by; targets[k + 2] = bz;
  }
  // tracers, marks, hit markers and sounds for this frame's shots
  handleEvents(now);
  fx.update(now);
  const simT = sim.tick - 1 + alpha;
  matchHud.smokeVeil(smokeView.update(simT, now, eye));
  if (you.alive && you.abilityOut) {
    smokeView.aim(smokeTarget(sim.world, eye.x, eye.y, eye.z, yaw, pitch, sim.smokes.def.range, aimAt));
  } else smokeView.aim(null);
  matchHud.smokeHint(you.alive && you.abilityOut);
  hud.setToggled('ability', you.abilityOut);
  hud.setBadge('ability', String(you.load.smokes));
  hud.setDisabled('ability', you.load.smokes === 0 && !you.abilityOut);
  // the smoke refilling on the range: a sweep round its button
  hud.setRing('ability', you.smokeRecharge > 0 && you.load.smokes < 2 ? you.smokeRecharge / 10 : -1);
  {
    // the fire buttons' ring is the mag; the reload button fills while reloading; swap names the other gun
    const magMax = sim.gunDef(w.current).mag;
    const left = w.mag[w.slot] / Math.max(1, magMax), low = w.mag[w.slot] <= Math.max(2, Math.round(magMax * 0.2));
    hud.setRing('fire', left, low); hud.setRing('fireLeft', left, low);
    hud.setRing('reload', w.reloadT > 0 ? 1 - w.reloadT / w.reloadTotal : -1);
    const other = w.slot === 0 ? 1 : 0;
    hud.setGun('swap', you.w.has(other) ? w.gun[other] : -1, GUN_NAMES[w.gun[other]] ?? '');
    hud.setDisabled('swap', !you.w.has(other)); // one gun: nothing to change to
  }
  enemySteps(dtSec);
  matchTick(now);
  const hover = bench.running ? -1 : targetUnderCrosshair(eye, fwd, targets, targetCount, sim.world);
  dummies.update(targets, 0, hover < sim.dummyCount ? hover : -1, now);
  shadows.begin();
  for (let i = 0; i < sim.dummyCount; i++) shadows.add(targets[i * 3], targets[i * 3 + 1], targets[i * 3 + 2], 0.42);
  for (let i = 0; i < foes.feetCount; i++) shadows.add(foes.feet[i * 4], foes.feet[i * 4 + 1], foes.feet[i * 4 + 2], foes.feet[i * 4 + 3]);
  for (let i = 0; i < mates.feetCount; i++) shadows.add(mates.feet[i * 4], mates.feet[i * 4 + 1], mates.feet[i * 4 + 2], mates.feet[i * 4 + 3]);
  {
    const mt = sim.match, ch = mt?.charge;
    const show = !!mt && !!ch && hasCharge(mt.kind) && (mt.phase !== Phase.Buy || mt.kind === 'retake') && (ch.state === ChargeState.Dropped || ch.state === ChargeState.Planted);
    fence.update(now, !!mt && mt.kind === 'duel', mt?.arena ?? [0, 0, 0, 0], eye.x, eye.y, eye.z, sim.world);
    chargeView.update(now, show, ch?.x ?? 0, ch?.y ?? 0, ch?.z ?? 0, ch && ch.state === ChargeState.Planted ? (ch.detonateAt - simT) / TICK_RATE : -1);
    if (chargeView.beeped && ch && !bench.running) audio.beep(Math.hypot(ch.x - eye.x, ch.z - eye.z), dirOf(ch.x, ch.z), cutOf(ch.x, ch.y + 0.4, ch.z));
    dropView.update(now, sim.drops);
  }
  shadows.end();
  botsInView = 0;
  for (let i = 1; i < sim.actors.length; i++) {
    const a = sim.actors[i];
    if (!a.alive || !isFoe(a)) continue;
    toPoint.set(a.s.pos.x - eye.x, a.s.pos.y + 1 - eye.y, a.s.pos.z - eye.z);
    if (toPoint.dot(fwd) > toPoint.length() * Math.cos((gfx.camera.fov * gfx.camera.aspect * DEG) / 2)) {
      botsInView++;
      // in view and nothing in the way: they show on the minimap for a moment
      const dist = toPoint.length();
      if (i < 16 && dist < 70 && !sim.smokes.blocks(sim.tick, eye.x, eye.y, eye.z, a.s.pos.x, a.s.pos.y + 1, a.s.pos.z)
        && sim.world.raycast(eye, toPoint.normalize(), dist) >= dist - 0.3) spottedUntil[i] = now + 1500;
    }
  }
  {
    let n = 0;
    const mt = sim.match;
    for (let i = 1; i < sim.actors.length && n < 15; i++) {
      const a = sim.actors[i];
      if (!a.alive) continue;
      // a foe that just fired shows faintly too, the way a shot gives away a position
      // (not a suppressed gun, and not from the far side of the map)
      const heard = isFoe(a) && simT - a.lastShotTick < 40 && !CATALOG[a.w.current]?.sound.quiet && Math.hypot(a.s.pos.x - eye.x, a.s.pos.z - eye.z) < 60;
      const kind = isAlly(a) ? 0 : spottedUntil[i] > now ? 1 : heard ? 3 : -1;
      if (kind < 0) continue;
      radarDots[n * 3] = a.s.pos.x; radarDots[n * 3 + 1] = a.s.pos.z; radarDots[n * 3 + 2] = kind; n++;
    }
    const ch = mt?.charge;
    if (mt && ch && hasCharge(mt.kind) && (ch.state === ChargeState.Dropped || ch.state === ChargeState.Planted)) {
      radarDots[n * 3] = ch.x; radarDots[n * 3 + 1] = ch.z; radarDots[n * 3 + 2] = 2; n++;
    }
    radar.show(you.alive && !matchHud.shopShowing);
    radar.update(now, eye.x, eye.z, yaw, radarDots, n);
  }
  if (bench.running && botsInView > bench.maxBotsInView) bench.maxBotsInView = botsInView;

  // fight HUD
  {
    const bottomless = sim.bottomless, def = sim.gunDef(w.current);
    const out = !bottomless && w.mag[w.slot] <= 0 && w.reserve[w.slot] <= 0;
    combat.status(you.hp, w.mag[w.slot], bottomless ? -1 : w.reserve[w.slot], w.current, you.kills, you.deaths, out);
    // reload only lights up when a reload can happen
    hud.setDisabled('reload', w.reloadT <= 0 && w.mag[w.slot] < def.mag && !bottomless && w.reserve[w.slot] <= 0);
    hud.setIdle('reload', w.reloadT <= 0 && w.mag[w.slot] >= def.mag);
  }
  if (unscopeAt > 0 && now >= unscopeAt) { unscopeAt = 0; controls.dropAds(tuning.hudOpts.rescope); }
  if (controls.rescopePending) {
    // back on the scope once the bolt is worked; a swap, reload, death or empty mag cancels it
    if (gdef.zoom <= 2 || !you.alive || w.reloadT > 0 || w.equipT > 0 || w.mag[w.slot] <= 0) controls.rescopePending = false;
    else if (w.cooldown <= 0) controls.rescope();
  }
  const scoped = controls.ads && gdef.zoom > 2 && w.equipT <= 0 && w.reloadT <= 0 && you.alive;
  combat.scope(scoped, CATALOG[w.current]?.key === 'kestrel' ? 'light' : 'heavy');
  scopedNow = scoped;
  // aimed in through a sight with glass: the reticle is in the glass (render/sightGlass.ts), so the crosshair goes
  combat.sighted(you.alive && tuning.feel.viewmodel && vm.hasGlass && vm.adsWeight > 0.6);
  combat.reloading(reloadP);
  combat.dead(!you.alive, sim.match && isRoundMode(sim.match.kind) ? -1 : (you.respawnAt - sim.tick) / TICK_RATE,
    spec ? spec.name : '');
  const dm = !!sim.match && !isRoundMode(sim.match.kind) && sim.match.kind !== 'ladder' && sim.match.phase === Phase.Live;
  modeUi.deathPicker(dm && !you.alive, ITEM_OF_GUN[you.nextGun >= 0 ? you.nextGun : you.w.gun[0]] ?? 0);
  const conepx = (Math.tan(w.spread * DEG) / Math.tan((gfx.camera.fov * DEG) / 2)) * (gfx.cssHeight / 2);
  // a sniper at the hip always shows where its shot can land: it's a gamble, and you should see the odds
  const hipSniper = !scoped && CATALOG[w.current]?.cls === 'sniper' && w.equipT <= 0;
  const spreadPx = (tuning.game.spreadCircle || hipSniper) && you.alive ? conepx : 0;
  // the crosshair's lines sit at the edge of where shots can land, once that is wider than their gap
  hud.setSpread((conepx - tuning.hudOpts.crosshairGap * tuning.hudOpts.crosshairSize) * 0.85, dtSec);
  flashI *= Math.exp(-38 * dtSec);
  world.flash(flashP.x, flashP.y, flashP.z, flashI > 0.02 ? flashI : 0);
  combat.update(now, yaw, eye.x, eye.z, spreadPx);
  // hit flash fades fast; low health drains the colour and a heartbeat comes in, quicker the lower you are
  hurtFlash *= Math.exp(-5.5 * dtSec);
  gfx.hurt = you.alive ? hurtFlash : 0;
  const lowHp = you.alive && you.hp <= 35 ? 0.35 + 0.65 * (35 - you.hp) / 35 : 0;
  gfx.lowHealth += (lowHp - gfx.lowHealth) * (1 - Math.exp(-4 * dtSec));
  if (lowHp > 0 && tuning.audio.heartbeat && !bench.running && now - heartAt > 1100 - 450 * lowHp) { heartAt = now; audio.heartbeat(0.35 + 0.4 * lowHp); }

  const speed = speedH;
  const accurate = p.grounded && speed <= tuning.movement.accurateBelow;
  crosshair.classList.toggle('moving', !accurate);
  crosshair.classList.toggle('on-target', hover >= 0);
  crosshair.classList.toggle('ads', vm.adsWeight > 0.8 && tuning.feel.viewmodel);
  crosshair.style.visibility = you.alive ? '' : 'hidden';

  // 5. resolution, then draw
  if (lab.running) { gfx.scale = 1; drs.reset(1); } else {
    const room = gfx.look.dynamicResolution;
    const floor = room ? gfx.look.minScale : 1;
    if (room) gfx.scale = drs.update(dtMs, auto.targetMs, floor, stats.warm, auto.lateMs);
    else { gfx.scale = gfx.look.renderScale; drs.reset(gfx.scale); }
    // out of the fight, or in the buy phase: nobody minds a hitch now
    const mt = sim.match, calm = !you.alive || (!!mt && (mt.phase === Phase.Buy || mt.phase === Phase.Over));
    if (!stats.warm || panel.open || !autoOn) auto.pause();
    else if (auto.frame(dtMs, performance.now() - cpu0, room ? gfx.scale : 1, floor, calm)) { pacer.reset(); useAuto(); keepAuto(); mark(`now ${auto.fps} fps, ${LEVELS[auto.level].name}`); }
    if (auto.wantProbe && !probing) probeScreen(3);
  }
  sky.update(gfx.camera.position);
  world.tick(now / 1000, gfx.camera);
  gfx.vignette = 1;
  if (!labAgents) foeView().mesh.visible = false;
  // (with Settings over it the match goes on, but there is nothing to see)
  if (!panel.covers || gfx.stale) gfx.render(labGun && tuning.feel.viewmodel && you.alive && !scoped ? vmPass : null);
  if (!labAgents) foeView().mesh.visible = true;
  const cpuMs = performance.now() - cpu0;
  stats.lateMs = auto.lateMs; stats.targetMs = auto.targetMs;
  stats.push(dtMs, cpuMs);
  if (lab.running) lab.frame(dtMs, (1000 / auto.refresh) * labEvery(), cpuMs);
  // (the end screen and Settings lie over a match that goes on behind them)
  if (!bench.running && (base() !== 'play' || panel.open || hud.editing || sim.match?.phase === Phase.Over)) playLog.aside();
  else if (!bench.running) { const doing = doingNow(speedH); playLog.frame(dtMs, auto.targetMs, cpuMs, pacer.behind, ticks, controls.gyroCount, controls.gyroAt < 0 ? -1 : now - controls.gyroAt, gyroTurn, controls.gyroRate, controls.lookCount, gfx.scale, enemyAgents.visibleCount + allyAgents.visibleCount, doing, Math.max(0, cpu0 - now), stepMs); if (!gfx.gpu || (stats.totalFrames & 3) === 0) playProbe.drawn(false); }
  prevCpu = cpuMs;
  prevNote = (fShots + fKills + fRespawns + fMarks) === 0 ? '-'
    : `shots ${fShots} hits ${fHits} marks ${fMarks} kills ${fKills} respawns ${fRespawns}`;
  fShots = fHits = fKills = fRespawns = fMarks = 0;
  if (bench.running) {
    if (dtMs > auto.lateMs) bench.rec.spike(bench.elapsed, dtMs, prevCpu, prevNote);
    bench.rec.push(dtMs, gfx.scale, auto.targetMs, cpuMs);
    bench.rec.drew(gfx.drawCalls, gfx.triangles);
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
    o.lock = `aims for ${auto.fps} on a ${auto.refresh} Hz screen  ${qualityOf(gfx.look) ?? 'own graphics'}`;
    o.pxPerCm = `${pxPerCm(tuning).toFixed(1)} (${pxPerCmSource(tuning)})`;
    overlay.update(now, o);
  }
}

/** What kind of ground is under these feet (for the sound of a step). */
const groundC = new Color();
const groundAt = (x: number, y: number, z: number) => surfaceAt(sim.world, x, y, z, 0, 1, 0, groundC);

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
      audio.stepAt(Math.hypot(a.s.pos.x - eye.x, a.s.pos.z - eye.z), dirOf(a.s.pos.x, a.s.pos.z), Math.min(1, sp / 5), cutOf(a.s.pos.x, a.s.pos.y + 0.6, a.s.pos.z), isAlly(a), groundAt(a.s.pos.x, a.s.pos.y, a.s.pos.z));
    }
  }
}

/**
 * Strike, out for the round: after a moment the camera moves into a living teammate's
 * eyes; a tap of fire moves on to the next one. Returns the teammate (or null) and sets
 * specEye / specYaw / specPitch, interpolated like everything else drawn.
 */
const specEye = new Vector3();
let specYaw = 0, specPitch = 0;
function spectateTarget(alpha: number): Actor | null {
  const you = sim.you, m = sim.match;
  const fire = controls.fireHeld;
  const tap = fire && !specFirePrev;
  specFirePrev = fire;
  if (you.alive || !m || !isRoundMode(m.kind) || bench.running || sim.tick - you.diedAt < 1.8 * TICK_RATE) { specIdx = -1; return null; }
  const ok = (a: Actor | undefined) => !!a && a.alive && a.index !== 0 && isAlly(a);
  if (!ok(sim.actors[specIdx]) || tap) {
    const n = sim.actors.length;
    let next = -1;
    for (let k = 1; k <= n; k++) { const i = ((specIdx < 0 ? 0 : specIdx) + k) % n; if (ok(sim.actors[i])) { next = i; break; } }
    specIdx = next;
  }
  const a = sim.actors[specIdx];
  if (!ok(a)) return null;
  const s = a.s;
  specEye.set(s.prevPos.x + (s.pos.x - s.prevPos.x) * alpha, s.prevPos.y + (s.pos.y - s.prevPos.y) * alpha + EYE_HEIGHT - CROUCH_DROP * s.crouch, s.prevPos.z + (s.pos.z - s.prevPos.z) * alpha);
  let dy = s.yaw - s.prevYaw;
  if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
  specYaw = s.prevYaw + dy * alpha;
  specPitch += (s.pitch - specPitch) * 0.35;
  return a;
}

/** Match HUD, the hold button, the clock ticks of the last ten seconds (every second once planted). */
function matchTick(now: number): void {
  const m = sim.match, you = sim.you, v = view;
  v.aliveA = v.totalA = v.aliveB = v.totalB = 0;
  for (const a of sim.actors) {
    if (a.squad === you.squad) { v.totalA++; if (a.alive) v.aliveA++; } else { v.totalB++; if (a.alive) v.aliveB++; }
  }
  v.obj = ''; v.planted = false;
  let act = 0, actP = 0, actGun = '';
  if (m && hasCharge(m.kind)) {
    v.sA = m.score[0]; v.sB = m.score[1];
    const attacking = you.team === Team.Attack, ch = m.charge, retake = m.kind === 'retake';
    v.label = m.phase === Phase.Buy ? `ROUND ${m.round} · ${retake ? 'LOADOUT' : 'BUY'}`
      : m.phase === Phase.Live ? `ROUND ${m.round} · ${retake ? (attacking ? 'GUARD' : 'RETAKE') : attacking ? 'ATTACK' : 'DEFEND'}` : '';
    if (m.phase === Phase.Buy && ch.carrier === 0) v.obj = 'You carry the charge this round';
    else if (m.phase === Phase.Live) {
      if (ch.state === ChargeState.Carried && ch.carrier === 0) v.obj = sim.siteAt(you.s.pos.x, you.s.pos.z) >= 0 ? 'On site' : 'You have the charge' + (squadSite >= 0 ? ` · squad to ${squadSite === 0 ? 'A' : 'B'}` : '');
      else if (ch.state === ChargeState.Dropped) v.obj = attacking ? 'Charge dropped · pick it up' : 'They dropped the charge';
      else if (ch.state === ChargeState.Planted) {
        v.planted = true;
        v.obj = `Charge on ${ch.site === 0 ? 'A' : 'B'}` + (attacking ? ' · guard it' : ' · defuse it');
      }
    }
    act = sim.canAct(you);
    if (act === 3) actGun = GUN_NAMES[sim.drops.gun[sim.swapDrop(you)]] ?? '';
    if (act === 1 && ch.plantBy === 0) actP = ch.plantT / m.rules.plantS;
    if (act === 2 && ch.defuseBy === 0) actP = ch.defuseT / m.rules.defuseS;
  } else if (m && m.kind === 'duel') {
    v.sA = m.score[0]; v.sB = m.score[1];
    v.label = m.phase === Phase.Buy ? `ROUND ${m.round} · GET READY` : m.phase === Phase.Live ? `ROUND ${m.round} · DUEL` : '';
  } else if (m) {
    v.label = `${m.kind === 'tdm' ? 'TEAM DM' : 'DEATHMATCH'} · FIRST TO ${m.rules.killTarget}`;
    if (m.kind === 'ladder') {
      // your rung and the leader's
      const n = sim.ladder.length;
      v.label = `GUN ${you.ladderStep + 1} OF ${n} · ${(GUN_NAMES[sim.ladder[Math.min(you.ladderStep, n - 1)]] ?? '').toUpperCase()}`;
      v.sA = you.ladderStep + 1; v.sB = 0;
      for (const a of sim.actors) if (a !== you && a.ladderStep + 1 > v.sB) v.sB = a.ladderStep + 1;
    } else if (m.kind === 'tdm') { v.sA = m.score[0]; v.sB = m.score[1]; }
    else {
      v.sA = you.kills; v.sB = 0;
      for (const a of sim.actors) if (a !== you && a.kills > v.sB) v.sB = a.kills;
    }
    v.totalA = v.totalB = 0; // respawns: no alive pips
  }
  // Retake: pick one of the two loadout cards while the round is about to start
  const pick = !!m && m.kind === 'retake' && m.phase === Phase.Buy && you.alive;
  modeUi.cards(pick, pick ? LOADOUT_CARDS[m!.cards[0]] : null, pick ? LOADOUT_CARDS[m!.cards[1]] : null, you.card,
    pick ? Math.max(0, Math.ceil((m!.phaseEnd - sim.tick) / TICK_RATE)) : 0);
  if (pick) v.obj = 'Pick a loadout';
  matchHud.setAct(act, actP, actGun);
  matchHud.update(now, m, sim.tick, v, {
    credits: you.load.credits, primary: you.w.has(0) ? ITEM_OF_GUN[you.w.gun[0]] : 0, sidearm: ITEM_OF_GUN[you.w.gun[1]] ?? 0, shield: you.load.shield, smokes: you.load.smokes, bought: you.load.bought,
  });
  if (m && m.phase === Phase.Live) {
    const left = Math.ceil((m.phaseEnd - sim.tick) / TICK_RATE);
    if (left !== lastClock) { lastClock = left; if (left <= 10 && left > 0 && !bench.running) audio.clockTick(left <= 5); }
  }
}

document.addEventListener('visibilitychange', () => {
  // a check's stretch starts again, and the record of play leaves out the moments around it
  if (!document.hidden) playLog.back(performance.now()); else { playLog.away(performance.now()); audio.rest(); }
  // (Low Power Mode may have been switched while the player was away)
  if (!document.hidden) { lastFrame = 0; acc = 0; audio.resume(); auto.recheck(); probed = false; }
});

// the menu's sounds start on its first tap (that tap is also what lets iOS play audio)
const menuHooks: MenuHooks = {
  sfx: (k) => { audio.unlock(); uiSound(k); },
  settings: () => { panel.toggle(); },
  controls: () => hud.setEditing(true),
  friends: () => { void openFriends(); },
  startParty: () => net?.start(),
  agent: (i) => { menuLead = i; vm.setArms(i); net?.setAgent(i); },
  agentLook: (i) => { menuLead = i; void menuAgents.sharpenAll(); },
  armory: (g, f) => { menuGun = g; shopGun.show(g, f); },
  finish: () => { vm.refreshFinish(); net?.setHeld(heldNow()); },
  lobbyGun: () => net?.setHeld(heldNow()),
};
// the armory tab's gun (-1: not showing)
let menuGun = -1;
let menuLast = 0;
/** per gun class, which camera shake set a shot uses (see CameraFeel) */
const SHAKE_CLASS: Record<string, number> = { rifle: 0, sidearm: 1, smg: 2, shotgun: 3, sniper: 4, heavy: 0 };
/** a scoped shot takes the scope off a moment later, so the kick reads through the glass */
let unscopeAt = 0;
let scopedNow = false;
/** scope sway: degrees of aim offset applied now, time on the scope, and the wander's clock */
let swayX = 0, swayY = 0, scopeHeld = 0;
/**
 * While scoped the aim drifts in a slow figure-8, like a held breath: a touch more on first
 * coming up, settling the longer you hold, and three times as much on the move or in the air.
 * It moves the real aim (what you see is where the shot goes), and the offset comes off when
 * the scope does. It starts from zero, so a quick scope isn't thrown off.
 */
function scopeSway(dt: number): void {
  if (!scopedNow || bench.running) {
    if (swayX !== 0 || swayY !== 0) { yaw -= swayX * DEG; pitch -= swayY * DEG; swayX = swayY = 0; }
    scopeHeld = 0;
    return;
  }
  scopeHeld += dt;
  const pl = sim.player;
  const move = Math.min(1, Math.hypot(pl.vel.x, pl.vel.z) / tuning.movement.runSpeed);
  const settle = 0.45 + 0.55 * Math.exp(-scopeHeld / 0.8);
  const amp = 0.13 * settle * (1 + 2 * move) * (pl.grounded ? 1 : 2.5) * (1 - 0.35 * pl.crouch);
  // ease in over the first quarter second so the scope opens steady
  const t = scopeHeld, rise = Math.min(1, t / 0.25);
  const nx = amp * rise * Math.sin(t * 1.7), ny = amp * rise * 0.55 * Math.sin(t * 3.4 + 0.6);
  yaw += (nx - swayX) * DEG; pitch += (ny - swayY) * DEG;
  swayX = nx; swayY = ny;
}
/** 0 alone, 1 to 4 with that many friends beside you */
let menuWide = 0;
/** does the place hold anyone: yours, or a friend's while the lobby shows the party */
const poseLead = (): void => { const s = menuSquad[1].s; s.yaw = s.prevYaw = stageYaw + Math.PI + AGENTS[menuLead].turn; const w = menuSquad[1].w; w.gun[w.slot] = lobbyGun(); menuFriendGuns.forEach((h, k) => { const f = menuSquad[k + 2]?.w; if (f && h.gun >= 0) f.gun[f.slot] = h.gun; }); };
const onStage = (i: number): boolean => menuShow[i] && !hud.editing && (i === 1 || (i - 2 < menuFriends.length && lobbyTab() !== 'agents'));
// 0 the whole squad in view, 1 closed in on the front agent (Agents tab)
let menuClose = 0;
const plateV = new Vector3();
const platePts: ({ x: number; y: number } | null)[] = LINEUP.map(() => null);

// ---------------------------------------------------------------- play with friends
// the room and match (null when not in a room), and its screen; both load on first use
let net: NetController | null = null;
let friends: FriendsScreen | null = null;
let netReport: (() => object | null) | null = null;
let lookedFor: NetController | null = null;

async function openFriends(join?: string): Promise<void> {
  audio.unlock();
  controls.releaseAll();
  showing('friends', true); // from now, while its code loads, so nothing of the fight shows in between
  if (!friends) {
    const mod = await import('./net/lobbyUi').catch(() => null);
    if (!mod) { showing('friends', false); showMenu(); return; } // no network, and never opened before
    netReport = mod.connectionReport;
    friends = new mod.FriendsScreen({
      sim, mapId: MAP.id, mapName: MAP.name,
      sfx: (k) => { audio.unlock(); uiSound(k); },
      hostStart: (cfg) => hostNetMatch(cfg),
      guestStart: (kind) => {
        enterPlay();
        clearPlay();
        afterMatchStart(kind, sim.match!.rules);
      },
      matchGone: (why) => {
        sim.net = null;
        startPractice();
        matchHud.showBanner(performance.now(), 'MATCH OVER', why, 'info');
      },
      stall: (on) => { if (on) matchHud.showBanner(performance.now(), 'CONNECTION LOST', 'Getting you back. Your place is kept.', 'info', 600_000); else matchHud.endBanner(performance.now()); },
      standIn: (name, bot) => matchHud.showBanner(performance.now(), bot ? `${name} DROPPED OUT` : `${name} IS BACK`, bot ? 'A bot plays for them until they are back' : '', 'info'),
      setNet: (n) => { net = n; },
      agent: () => profile().agent,
      held: heldNow,
      party: (n) => {
        // the host has another version: if this phone is the one behind, it gets to update here and comes back to the room
        if (n?.role === 'guest' && n.step === 'version' && lookedFor !== n) { lookedFor = n; updater?.look(); }
        const others = n && n.linked ? n.state.players.filter((q) => q.id !== n.myId) : [];
        menuFriends.length = menuFriendGuns.length = 0;
        // your own side stands with you; in a match of everyone for themselves, whoever came first
        const ffa = !!n && (n.state.kind === 'ffa' || n.state.kind === 'ladder'), side = n?.state.players.find((q) => q.id === n.myId)?.squad ?? 0;
        const mates = others.filter((q) => ffa || q.squad === side).slice(0, LINEUP.length - 1), rest = others.filter((q) => !mates.includes(q));
        for (const q of mates) {
          menuFriends.push((q.agent ?? 0) % AGENTS.length);
          const g = q.gun ?? -1;
          menuFriendGuns.push({ gun: g < CATALOG.length ? g : -1, finish: q.finish ?? 0 });
        }
        const mode = n ? MODE_INFO.find((q) => q.id === n.state.kind) : null;
        setParty(n && !n.closed && !n.inMatch ? {
          hosting: n.role === 'host', mode: mode?.name ?? 'Match', line: `${MAP.name} · Room ${n.state.code}`,
          members: [{ name: n.name, agent: profile().agent, me: true, host: n.role === 'host' },
            ...mates.map((q) => ({ name: q.name, agent: (q.agent ?? 0) % AGENTS.length, me: false, host: q.id === 'host' }))],
          code: n.state.code, rest: rest.length, ffa, note: !n.admitted ? (['blocked', 'noanswer', 'nobody', 'noservers', 'version'].includes(n.step) ? 'Not connected: tap to see why' : 'Connecting…')
            : n.atDoor.length ? `${n.atDoor[0].name} ${n.atDoor[0].state === 'linking' ? 'is connecting…' : 'can\'t connect: tap to see why'}` : '', out: !n.admitted,
        } : null);
      },
      toMenu: () => {
        // the room stays open behind the lobby, so whoever joins shows up beside you; a match under way ends for you
        if (net?.role === 'host' && net.inMatch && net.matchOver()) net.stopMatch(); // played it out: back to the lobby together
        if (!net || net.inMatch || net.closed) { friends?.leave(); net = null; }
        if (sim.net) sim.net = null;
        if (sim.match) startPractice();
        showMenu();
      },
    });
  }
  friends.show(join);
}

// with friends: the link's ping in a corner (guests: to the host; host: the slowest friend)
const pingEl = document.createElement('div');
pingEl.id = 'net-ping';
pingEl.style.cssText = 'position:fixed;z-index:8;left:50%;transform:translateX(-50%);top:calc(var(--sa-t) + 2px);' +
  'font:600 10px/1 ui-monospace,Menlo,monospace;color:rgba(238,242,247,0.7);pointer-events:none;display:none;letter-spacing:0.05em';
document.body.appendChild(pingEl);
setInterval(() => {
  if (!net || !net.inMatch) { pingEl.style.display = 'none'; return; }
  const ms = [...net.pings().values()].filter((v) => v >= 0);
  pingEl.style.display = '';
  pingEl.textContent = net.quietMs > 700 ? 'no signal' : ms.length ? `${net.role === 'host' ? 'friends' : 'host'} ${Math.round(Math.max(...ms))} ms` : 'linking…';
}, 1000);

/** Leave the menu and play (the friends screen hides itself). */
/** Once per match start: draw everything once so nothing compiles or uploads mid-fight. */
function warmPlay(): void {
  if (params.has('nowarm')) return;
  const t0 = performance.now();
  gfx.warmDraw(vmPass);
  gfx.gpu?.playing();
  lastWarmMs = performance.now() - t0;
}
let lastWarmMs = 0;

function enterPlay(): void {
  closeLobby();
  restoreAfterMenu();
  showing('match', true);
  lastFrame = 0;
  auto.matchStart(); useAuto();
  warmPlay();
  hud.layout();
  if (tuning.gyro.mode !== 'off') void controls.requestGyro();
}

/** Host: the lobby's match on this phone, people on other phones in bots' seats. */
function hostNetMatch(cfg: HostStartConfig): void {
  enterPlay();
  clearPlay();
  enemyAgents.seed = allyAgents.seed = Math.floor(Math.random() * AGENTS.length);
  // (with friends the clock is the game's own, not one host's)
  const setup = setupMode(cfg.mode, { size: cfg.size, length: cfg.length, primary: choice.primary, buyS: RULES_DEFAULTS.buyS, roundS: RULES_DEFAULTS.roundS });
  const mine = cfg.humans.filter((h) => h.squad === 0).length, theirs = cfg.humans.length - mine;
  let allies = setup.allies, bots = setup.bots;
  if (isFfaKind(setup.kind)) bots = Math.max(0, bots - cfg.humans.length);
  else { allies = Math.max(0, allies - mine); bots = Math.max(0, bots - theirs); }
  if (!cfg.fill) { allies = 0; bots = 0; }
  sim.startMatch(bots, cfg.difficulty, setup.rules, { kind: setup.kind, allies, primary: setup.primary, humans: cfg.humans });
  afterMatchStart(setup.kind, setup.rules);
}

function begin(c: MenuChoice): void {
  bootDone();
  audio.unlock();
  audio.ui('confirm');
  restoreAfterMenu();
  showing('match', true);
  lastFrame = 0;
  hud.layout();
  choice = c;
  startMatch();
  // gyro set to on in a saved tuning: ask now, while we are inside the tap
  if (tuning.gyro.mode !== 'off') void controls.requestGyro();
  warmPlay();
}

/** the game's insides, for the browser tests. What goes live keeps them to itself: with them anyone could change the guns */
const dev: any = {
  drawSystem, gpuState: () => ({ on: !!gfx.gpu, busy: gpuBusy, why: engine.why, ready: engineReady, lean: gfx.lean, holding, changed }), log: () => lines(),
  sim, audio, controls, hud, tuning, stats, gfx, auto, lookAs, autoRuns: (v: boolean) => { autoOn = v; }, bench: null, ready: true, startBench, pxPerCm: () => pxPerCm(tuning),
  bakeMs: () => bakeMs, lightOk: () => lightState.ok,
  mapId: MAP.id,
  texturesReady: () => texturesReady,
  setView: (y: number, p: number) => { yaw = y; pitch = p; },
  viewNow: () => ({ yaw, pitch }),
  combat: () => ({ shots, hits, heads, botsInView, kills: sim.you.kills, deaths: sim.you.deaths, hp: sim.you.hp }),
  startMatch, startPractice, matchHud, radar, combatHud: combat, warmMs: () => lastWarmMs,
  vm, guns: gunLibrary, shopGun,
  buy: (code: number) => { pendingBuy = code; },
  ability: () => { pendingButtons |= BTN_ABILITY; },
  match: () => {
    const m = sim.match, you = sim.you;
    return m ? { phase: m.phase, round: m.round, score: [...m.score], credits: you.load.credits, shield: you.load.shield,
      smokes: you.load.smokes, rifle: you.w.has(0), winner: m.winner, left: (m.phaseEnd - sim.tick) / TICK_RATE,
      kind: m.kind, charge: m.charge.state, team: you.team } : null;
  },
  fx, colour: (r: number, g: number, b: number) => new Color().setRGB(r, g, b), muzzleOf: (i: number, out: Vector3) => enemyAgents.muzzleOf(i, out),
  /** hold or release the plant/defuse button */
  act: (on: boolean) => { matchHud.actHeld = on; }, stepFrames, lobbyHold: (g: number) => pickLobby(g), lobbyGun, lobbyAt: (t: number) => menuAgents.skipTo(t),
  draws: () => ({ draws: gfx.drawCalls, tris: gfx.triangles }),
  menu: () => showMenu(),
  agentAt: (i: number) => enemyAgents.figure(i) ?? allyAgents.figure(i),
  onStage: () => LINEUP.filter((_, k) => onStage(k + 1)).length,
  /** stands friends' agents beside you in the lobby (tests) */
  lobbyParty: (agents: number[], names: string[] = []) => {
    menuFriends.length = menuFriendGuns.length = 0; agents.forEach((n) => { menuFriends.push(n); menuFriendGuns.push({ gun: n % 5, finish: 0 }); });
    setParty(names.length ? { hosting: true, code: 'ABCD', rest: 0, ffa: false, mode: 'Team Deathmatch', line: MAP.name,
      members: [{ name: 'You', agent: profile().agent, me: true, host: true }, ...agents.map((agent, k) => ({ name: names[k] ?? '', agent, me: false, host: false }))] } : null);
  },
  /** where the squad's heads are on the screen, 0 to 100 across and down (tests: the same on every map) */
  squadAt: () => LINEUP.map((_, k) => { const p = menuSquad[k + 1].s.pos; plateV.set(p.x, p.y + 1.7, p.z).project(gfx.camera); return [Math.round((plateV.x + 1) * 50), Math.round((1 - plateV.y) * 50)]; }),
  /** the one in front, as this agent with this gun: how far down the screen the crown of the head and the muzzle are (css px) */
  lobbyTops: (agent: number, gun: number) => {
    menuLead = agent; pickLobby(gun); stepFrames(1); menuAgents.skipTo(2); stepFrames(2);
    const px = (v: Vector3) => Math.round((1 - v.project(gfx.camera).y) * 0.5 * window.innerHeight), f = menuSquad[1].s.pos;
    return { head: px(plateV.set(f.x, f.y + 1.8, f.z)), tip: menuAgents.muzzleOf(1, plateV) ? px(plateV) : -1 };
  },
  menuFrames: () => menuFrames,
  lastFrame: () => lastFrame,
  bootDone: () => !document.getElementById('boot'),
  bots: () => {
    return { enemies: foeView().visibleCount, allies: allyViewNow().visibleCount, agents: agentsReady };
  },
};
if (__TESTING__) (window as any).__aural = dev;

void firstEngine();
requestAnimationFrame(frame);
if (params.get('bench') === 'lab') {
  // the full performance check
  showing('match', true);
  restoreAfterMenu();
  const go = () => { if (texturesReady && agentsReady && engineReady) { bootDone(); startLab(); } else setTimeout(go, 100); };
  go();
} else if (params.get('bench') === 'auto') {
  showing('match', true);
  overlay.setVisible(true);
  startBench(Number(params.get('seconds')) || 60);
} else if (params.has('autostart')) {
  // ?autostart (practice), ?autostart=match (Strike) or ?autostart=match&mode=tdm|ffa, &size=3|5, &gun=0..4, &len=quick|full
  const c = loadChoice();
  const mode = params.get('mode') as ModeKind | null;
  c.kind = params.get('autostart') === 'match' ? (mode && ['strike', 'retake', 'duel', 'tdm', 'ffa', 'ladder'].includes(mode) ? mode : 'strike') : 'practice';
  if (params.has('size')) c.size = Math.max(1, Math.min(5, Number(params.get('size')) || 5));
  if (c.kind === 'duel') c.duelSize = c.size <= 1 ? 1 : 2;
  if (GUNS.some((g) => g.id === Number(params.get('gun')))) c.primary = Number(params.get('gun'));
  if (params.get('len') === 'full' || params.get('len') === 'quick') c.length = params.get('len') as 'quick' | 'full';
  begin(c);
} else if (params.get('join')) {
  // a friend's link or QR: straight to their room
  // (after the word on a newer version: with an older one the host would only turn them away)
  showing('friends', true);
  const enter = () => void openFriends(params.get('join')!);
  if (!updater || updater.clear) enter(); else void updater.ready.then(enter);
} else {
  startScreen(begin, menuHooks);
}
// first time on this phone: ask how they hold it, over the lobby or a friend's room
if (!params.has('bench') && !params.has('autostart') && needsFirstRun()) {
  firstRun(tuning, {
    preset: (i) => hud.usePreset(i), requestGyro: () => void controls.requestGyro(),
    save: () => saveTuningSoon(tuning), sfx: (k) => { audio.unlock(); uiSound(k); },
  });
}

/** Back to the lobby (the map drifts behind it; play is paused). */
function showMenu(): void {
  clearPlay();
  if (hud.editing) hud.setEditing(false);
  panel.hide();
  closeLobby();
  startScreen(begin, menuHooks);
}

/**
 * The lobby is drawn at the screen's full sharpness. If a phone can't keep that up, it goes down a step at a time
 * and stays there until the next match; the menu's own words are never touched by this.
 */
function lobbyPace(now: number): void {
  if (gfx.setFine(true)) curtain();
  const dt = now - lobbyAt;
  lobbyAt = now;
  // only while it draws every refresh, and once it has settled in
  if (boot?.finished === false || menuFrames < 120 || now - lastTouchAt > 6000 || dt > 250) return;
  lobbySlow = Math.max(0, lobbySlow + (dt > auto.targetMs * 1.56 ? 1 : -0.08));
  if (lobbySlow > 8 && lobbyScale > 0.68) { lobbyScale = Math.max(0.67, lobbyScale - 0.11); lobbySlow = 0; }
  gfx.scale = lobbyScale;
}

const NOWHERE = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
/** something of it is still being made, or this new phone is being measured */
const stillSoft = (): boolean => menuFrames <= 90 && (!!gfx.gpu?.pending || measuring || (toMeasure() && !auto.saving));
let frosted = false;
/** The lobby's backdrop: the map, seen from its menu viewpoint with a slow drift. Nothing is simulated. */
function menuFrame(now: number): void {
  // nobody has touched the lobby for a while: draw every other refresh, so the phone goes into a match cooler
  if (boot?.finished !== false && !gfx.stale && now - lastTouchAt > 6000 && (menuRest = !menuRest)) return;
  // Settings hides it all, and the friends' room lets so little through that every fourth picture is plenty
  if (!gfx.stale && !measureNext && (panel.covers || (base() === 'friends' && (menuSkip = (menuSkip + 1) & 3)))) { menuLast = now; return; }
  const squad = agentsReady;
  lobbyPace(now);
  // A still camera, like a showcase: a moving one makes thin lines, leaf edges and shadow edges shimmer.
  // It steps back as friends join you, so the picture behind stays as it is; the Agents tab steps closer
  // to whoever stands in front.
  poseLead();
  const close = lobbyTab() === 'agents' ? 1 : 0, since = menuLast ? now - menuLast : 0;
  menuClose += (close - menuClose) * Math.min(1, since / 220);
  const wide = close ? 0 : menuFriends.length;
  menuWide += (wide - menuWide) * Math.min(1, since / 260);
  // friends: the squad steps back, so the picture behind stays as it is; the Agents tab: the camera steps up to whoever stands in front
  const back = backFor(menuWide);
  if (squad && (!menuSquadPlaced || Math.abs(back - stageBack) > 1e-3)) { stageBack = back; placeMenuSquad(); }
  const near = 0.8 * menuClose, lens = Math.tan((STAGE_LENS * Math.PI) / 360), tall = lens / gfx.camera.aspect;
  // feet a little over the bottom edge on any shape of screen, but never looking so high that they'd leave it
  const feet = -Math.atan(EYE / (AHEAD + back)) + Math.atan(0.86 * tall), chest = Math.atan((1.32 - EYE) / (AHEAD - near));
  const pitch = Math.min(TILT, feet) * (1 - menuClose) + chest * menuClose;
  // the front agent a little left of centre (the gap between the daily list and the match card); centred on the Agents tab
  // (with one friend, the pair sits in the middle of the gap)
  const across = acrossFor(menuWide), at = across + (0.5 - across) * menuClose;
  const yaw = stageYaw - Math.atan((0.5 - at) * 2 * lens), fov = STAGE_LENS - tuning.camera.hfov;
  gfx.camera.position.set(STAGE[0] + stageX * near, STAGE[1] + EYE, STAGE[2] + stageZ * near);
  gfx.camera.rotation.set(pitch, yaw, 0);
  gfx.updateProjection(false, fov);
  for (const o of [bots.mesh, allyView.mesh, enemyAgents.mesh, allyAgents.mesh, dummies.mesh, chargeView.mesh, dropView.group]) o.visible = false;
  menuAgents.mesh.visible = shadows.mesh.visible = squad;
  if (squad) {
    menuAgents.update(menuSquad, 1, 0, now, (a) => onStage(menuSquad.indexOf(a)));
    // the shadow they cast, and the closer dark right under their boots
    const p = menuSquad[1].s.pos;
    if (!stageShadow) { stageShadow = new LobbyShadow(LOOK.sunDir, world.sunMap); gfx.scene.add(stageShadow.mesh); }
    stageShadow.update(gfx, menuAgents.mesh, p.x, p.y, p.z, menuFriends.length > 0);
    shadows.begin();
    for (let i = 0; i < menuAgents.feetCount; i++) shadows.add(menuAgents.feet[i * 4], menuAgents.feet[i * 4 + 1], menuAgents.feet[i * 4 + 2], menuAgents.feet[i * 4 + 3]);
    shadows.end();
  }
  // the wind in the trees, and what's too small to see from here left out
  world.tick(now / 1000, gfx.camera);
  sky.update(gfx.camera.position);
  gfx.vignette = 0;
  gfx.render(null);
  if (measureNext) { const time = measureNext; measureNext = null; time(); gfx.render(null); }
  // what the lobby shows is all there, not a blink later: the loading screen can go (a phone saving power, or one that never
  // says how fast its screen is, isn't kept waiting to be measured)
  const loading = boot?.finished === false, whole = menuFrames >= 2 && bootGot.tex && bootGot.agents && bakeMs >= 0 && !stillSoft();
  lobbyFrost(gfx.view, !frosted && (loading ? whole : menuFrames === 4 || menuFrames === 45 || menuFrames === 160), wide); frosted ||= loading && whole;
  // name plates in one row at the squad's feet (on the clear floor between the party seats and the match card)
  // (alone, outside the Armory, nothing on the page is measured)
  const cv = gfx.view, cr = menuFriends.length || menuGun >= 0 ? rectOf(cv) : NOWHERE;
  let lineY = -Infinity;
  for (let k = 0; k < LINEUP.length; k++) {
    const a = menuSquad[k + 1];
    platePts[k] = null;
    if (!squad || !onStage(k + 1) || !menuFriends.length) continue; // alone, nobody needs telling who that is
    // whoever stands at the back has theirs over their head: at their feet it would be behind the ones in front
    const over = k > 2;
    plateV.set(a.s.pos.x, a.s.pos.y + (over ? 1.87 : 0), a.s.pos.z).project(gfx.camera);
    if (plateV.z >= 1) continue;
    const y = cr.top + (1 - plateV.y) * 0.5 * cr.height;
    if (!over) lineY = Math.max(lineY, y);
    platePts[k] = { x: cr.left + (plateV.x + 1) * 0.5 * cr.width, y };
  }
  platePts.forEach((q, k) => { if (q && k < 3) q.y = Math.min(lineY, cr.bottom - 64); });
  lobbyPlates(platePts);
  const gr = menuGun >= 0 ? lobbyGunRect() : null;
  const dt = menuLast ? Math.min(0.1, (now - menuLast) / 1000) : 0;
  menuLast = now;
  if (gr) {
    const k = cv.height / Math.max(1, cr.height);
    shopGun.render({ x: (gr.left - cr.left) * k, y: (gr.top - cr.top) * k, w: gr.width * k, h: gr.height * k }, dt);
  }
  menuHidden = true;
  menuFrames++;
  // the walls round you up close: the sharp pictures, once the lobby is up and still
  if (boot?.finished === false) lobbySince = now;
  else if (now - lobbySince > 1500) world.sharpen();
  if (whole) bootDone();
}
