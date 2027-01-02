import { PRESETS } from '../hud/presets';
import type { WeaponDef } from '../sim/weapons';
import { CATALOG } from '../arsenal/catalog';
import type { Difficulty } from '../sim/bots';
// Every feel number lives here. The tuning panel edits this object in place,
// the game reads it every frame, and it round-trips through JSON export/import.

export interface HudItem {
  /** centre, as a fraction of the safe-area rectangle (0..1) */
  x: number;
  y: number;
  /** diameter in centimetres on the physical screen */
  size: number;
  visible: boolean;
  /** 0.1..1, multiplied by the layout's overall opacity */
  opacity: number;
}

export type JoystickMode = 'floating' | 'fixed';
export type PressMode = 'tap' | 'hold' | 'mixed';
export type CrosshairStyle = 'cross' | 'dot' | 'circle' | 'cross-dot' | 't';

/** A whole control layout, as saved in one of the three layout slots. */
export interface SavedLayout {
  items: Record<string, HudItem>;
  scale: number;
  opacity: number;
  joystickMode: JoystickMode;
}

export interface HudOpts {
  /** multiplies every control's size */
  scale: number;
  /** multiplies every control's opacity */
  opacity: number;
  /** floating: the stick starts wherever the left thumb lands; fixed: it stays where you put it */
  joystickMode: JoystickMode;
  /** snap moved controls to a 2.5 mm grid */
  snap: boolean;
  /** the sniper scopes back in on its own once the next round is chambered */
  rescope: boolean;
  /** which of the three layout slots is being played and edited (0..2) */
  activeLayout: number;
  crosshairStyle: CrosshairStyle;
  crosshairColor: string;
  /** scales the whole crosshair */
  crosshairSize: number;
  /** gap from the centre to each line, line length and thickness, in px at size 1 */
  crosshairGap: number;
  crosshairLength: number;
  crosshairThickness: number;
  /** a thin dark edge so the lines read on any background */
  crosshairOutline: boolean;
  /** a dot in the centre (Classic and T styles) */
  crosshairDot: boolean;
  /** the lines spread apart while moving and firing, as the shots do */
  crosshairDynamic: boolean;
}

export interface Tuning {
  look: {
    /** degrees of camera turn per centimetre of thumb travel */
    sensitivity: number;
    verticalMult: number;
    /** aimed in through an iron sight or red dot, times the hip sensitivity */
    adsMult: number;
    /** through the sniper scope, times the hip sensitivity */
    scopeMult: number;
    /** 1 = linear. >1 makes fast swipes turn proportionally more. */
    curveExponent: number;
    /** thumb speed (cm/s) at which the curve's gain is 1 */
    curveRefSpeed: number;
    curveMinGain: number;
    curveMaxGain: number;
    invertY: boolean;
    /** desktop only: degrees per mouse pixel while the pointer is locked */
    mouseSens: number;
  };
  fire: {
    /** sensitivity multiplier while dragging on the fire button */
    dragMult: number;
    /** dragging on the left fire button aims too (off: it only fires, so the crosshair stays put) */
    leftDrag: boolean;
    /** the fire buttons that also aim down sights as they fire (input/fireAim.ts) */
    aims: 'off' | 'right' | 'left' | 'both';
    /** the same for snipers, by itself: the fire buttons that scope in, and shoot */
    scopes: 'off' | 'right' | 'left' | 'both';
    /** ms after a sprint ends before you can fire */
    sprintToFireMs: number;
  };
  joystick: {
    /** fraction of the radius that reads as zero */
    deadzone: number;
    /** the base follows the thumb when it is dragged past the radius */
    follow: boolean;
    /** joystick zone width as a fraction of screen width */
    zoneWidth: number;
    /** drag forward past the edge by this fraction of the radius to lock sprint (0 = sprint lock off) */
    sprintPull: number;
  };
  gyro: {
    mode: 'off' | 'always' | 'ads';
    /** camera degrees per degree of phone rotation */
    sensitivity: number;
    /** aimed in and through the sniper scope, times the gyro's hip sensitivity */
    adsMult: number;
    scopeMult: number;
    verticalMult: number;
    /** deg/s below which gyro input is ignored */
    deadzone: number;
    invertX: boolean;
    invertY: boolean;
  };
  aimAssist: {
    enabled: boolean;
    /** 0..1, how much look slows when the crosshair is on a target */
    strength: number;
    /** cone half-angle, as a multiple of the target's own angular radius */
    innerScale: number;
    outerScale: number;
    maxDistance: number;
  };
  camera: {
    /** horizontal field of view in degrees */
    hfov: number;
    adsZoom: number;
  };
  movement: {
    /** m/s: light push on the stick (or the walk toggle) */
    walkSpeed: number;
    /** m/s: full push */
    runSpeed: number;
    /** m/s: sprint lock, forward only */
    sprintSpeed: number;
    /** stick push (0..1) above which you run instead of walk */
    walkZone: number;
    /** m/s^2 toward the stick's target velocity (also used to turn) */
    groundAccel: number;
    /** m/s^2 when slowing down or stopping: lower = longer glide */
    groundDecel: number;
    /** Quake-style air control: lower = more committed jumps */
    airAccel: number;
    gravity: number;
    jumpSpeed: number;
    stepHeight: number;
    maxSlopeDeg: number;
    /** speed (m/s) at or below which shots get no movement spread */
    accurateBelow: number;
  };
  feel: {
    /** head bob amount, 0 = off */
    headBob: number;
    /** camera dip on landing, 0 = off */
    landingDip: number;
    /** camera shake when you shoot or get hit, 0 = off */
    shake: number;
    /** extra horizontal FOV (degrees) at full sprint */
    sprintFov: number;
    viewmodel: boolean;
    /** vertical FOV of the gun model in degrees (fixed, so the gun looks the same at any camera FOV) */
    viewmodelFov: number;
    /** gun sway from looking around, 0 = off */
    viewmodelSway: number;
    footsteps: boolean;
  };
  render: {
    /** auto-adjust (game/autoTune.ts): off, nothing below ever changes by itself */
    adjust: boolean;
    /** false until there is a pick for this phone: the game's own first one (main.ts), or the player's */
    picked: boolean;
    /** frames a second to lock to; 0 before there is a pick */
    fps: number;
    dynamicResolution: boolean;
    /** fixed render scale when dynamic resolution is off; start scale when on */
    renderScale: number;
    minScale: number;
    maxDpr: number;
    msaa: boolean;
    /** sharpening on the final picture, 0 off to 1 strong */
    sharpen: number;
    /** drawn through WebGPU where the browser has it (src/gpu/drawer.ts), instead of WebGL */
    webgpu: boolean;
  };
  device: {
    /** 0 = auto-detect from the iPhone model table */
    pxPerCmOverride: number;
  };
  /** every gun's numbers, by catalog key (arsenal/catalog.ts) */
  weapons: {
    [key: string]: WeaponDef | number;
    rifle: WeaponDef;
    /** how much of the recoil moves your view: 1 = the crosshair climbs with the bullets (BGMI-style), 0 = only the bullets climb */
    viewKick: number;
  };
  bots: {
    /** 0..5 */
    count: number;
    difficulty: Difficulty;
    /** seconds before a dead bot comes back */
    respawnS: number;
  };
  match: {
    /** bots on the other team, 1..5 */
    bots: number;
    difficulty: Difficulty;
    /** buy phase seconds */
    buyS: number;
    /** round clock seconds */
    roundS: number;
  };
  game: {
    /** seconds before you come back after dying */
    respawnS: number;
    /** take no damage (practice) */
    godMode: boolean;
    /** show damage numbers next to hits */
    damageNumbers: boolean;
    /** circle around the crosshair showing where shots can land */
    spreadCircle: boolean;
  };
  hud: Record<string, HudItem>;
  hudOpts: HudOpts;
  /** three saved layouts; null = not saved yet (starts from the default preset) */
  hudSlots: (SavedLayout | null)[];
  debug: {
    overlay: boolean;
  };
  audio: {
    /** everything, 0..1 */
    master: number;
    /** menu and interface sounds, 0..1 */
    ui: number;
    /** heartbeat at low health */
    heartbeat: boolean;
    /** the map's background sound during a match */
    ambient: boolean;
    /** a light tick under the finger for taps on menus and buttons, where the phone allows it */
    tapFeel: boolean;
    /** sounds placed all round your head, for headphones */
    around: boolean;
  };
  /** how the aim, crouch and peek buttons behave: tap flips, hold is on while held, mixed does both */
  input: {
    adsMode: PressMode;
    crouchMode: PressMode;
    peekMode: PressMode;
    /** mixed: ms a finger stays down before the press counts as a hold, which ends when it lifts; anything shorter is a tap */
    mixedMs: number;
    /** swiping on the aim button while it is down turns the view */
    adsDrag: boolean;
  };
  /** how the settings screen was left: which view, so it opens the way the player likes it */
  prefs: {
    advanced: boolean;
  };
}

export const HUD_DEFAULTS: Record<string, HudItem> = PRESETS[0].items;

export const HUD_OPTS_DEFAULTS: HudOpts = {
  scale: 1, opacity: 0.85, joystickMode: 'floating', snap: true, rescope: true, activeLayout: 0,
  crosshairStyle: 'cross', crosshairColor: '#6cf2a2', crosshairSize: 1,
  crosshairGap: 4, crosshairLength: 6, crosshairThickness: 2, crosshairOutline: true, crosshairDot: false, crosshairDynamic: true,
};

export function defaultTuning(): Tuning {
  return {
    look: {
      sensitivity: 22,
      verticalMult: 0.85,
      adsMult: 0.7, scopeMult: 0.3,
      curveExponent: 1,
      curveRefSpeed: 12,
      curveMinGain: 0.5,
      curveMaxGain: 2,
      invertY: false,
      mouseSens: 0.12,
    },
    fire: { dragMult: 1, leftDrag: false, aims: 'off', scopes: 'both', sprintToFireMs: 120 },
    joystick: { deadzone: 0.08, follow: true, zoneWidth: 0.4, sprintPull: 0.55 },
    gyro: { mode: 'off', sensitivity: 1, adsMult: 0.75, scopeMult: 0.35, verticalMult: 1, deadzone: 1.5, invertX: false, invertY: false },
    aimAssist: { enabled: true, strength: 0.45, innerScale: 1.0, outerScale: 2.5, maxDistance: 45 },
    camera: { hfov: 100, adsZoom: 1.25 },
    movement: {
      walkSpeed: 3.0,
      runSpeed: 6.0,
      sprintSpeed: 7.0,
      walkZone: 0.5,
      groundAccel: 42,
      groundDecel: 26,
      airAccel: 1.5,
      gravity: 20,
      jumpSpeed: 6.3,
      stepHeight: 0.35,
      maxSlopeDeg: 46,
      accurateBelow: 1.6,
    },
    feel: { headBob: 1, landingDip: 1, shake: 1, sprintFov: 8, viewmodel: true, viewmodelFov: 54, viewmodelSway: 1, footsteps: true },
    render: { adjust: false, picked: false, fps: 0, dynamicResolution: false, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45, webgpu: false },
    device: { pxPerCmOverride: 0 },
    weapons: {
      ...Object.fromEntries(CATALOG.map((g) => [g.key, { ...g.stats }])), rifle: { ...CATALOG[0].stats }, viewKick: 1,
    } as Tuning['weapons'],
    bots: { count: 3, difficulty: 'normal', respawnS: 6 },
    match: { bots: 3, difficulty: 'normal', buyS: 20, roundS: 100 },
    game: { respawnS: 3, godMode: false, damageNumbers: true, spreadCircle: true },
    hud: structuredClone(HUD_DEFAULTS),
    hudOpts: structuredClone(HUD_OPTS_DEFAULTS),
    hudSlots: [null, null, null],
    debug: { overlay: false },
    audio: { master: 1, ui: 1, heartbeat: true, ambient: true, tapFeel: true, around: false },
    input: { adsMode: 'tap', crouchMode: 'tap', peekMode: 'mixed', mixedMs: 180, adsDrag: true },
    prefs: { advanced: false },
  };
}

// v2: movement model changed (accel is now m/s^2), so old saved values must not carry over
const STORAGE_KEY = 'aural.tuning.v2';
/**
 * Bumped when defaults change in a way saved settings must not hide. Rev 3: guns
 * retuned for touch (less spread on the move).
 */
const TUNING_REV = 8;
/** magazine and spare ammo the guns came with up to rev 6: a save held every number until rev 8, also the ones nobody touched */
const AMMO_REV6: Record<string, [number, number]> = {
  rifle: [25, 75], pistol: [12, 36], smg: [30, 90], sniper: [5, 10], needle: [15, 45], warden: [6, 24],
  brawler: [7, 21], quill: [24, 72], verdict: [12, 36], saber: [25, 75], kestrel: [5, 15], anvil: [100, 100],
};
/** Lets the new magazines through on a phone with older settings; a magazine someone set by hand stays. */
export function carryAmmo(o: any): void {
  if (o?.rev >= 7 || !o?.weapons) return;
  for (const [k, [mag, reserve]] of Object.entries(AMMO_REV6)) {
    const w = o.weapons[k];
    if (!w || typeof w !== 'object') continue;
    if (w.mag === mag) delete w.mag;
    if (w.reserve === reserve) delete w.reserve;
  }
}

/**
 * 2 Jan: snipers got a fire button setting of their own, on as the game comes. Until then one setting was for every gun,
 * so a button someone picked there stays the one that scopes in. Off was how the game came: nobody chose it.
 */
export function carryFire(o: any): void {
  const f = o?.fire;
  if (f && typeof f === 'object' && !('scopes' in f) && (f.aims === 'right' || f.aims === 'left')) f.scopes = f.aims;
}

/** Copy values from src into dst, only for keys dst already has, with matching types. */
export function mergeKnown(dst: any, src: any): void {
  if (!src || typeof src !== 'object') return;
  for (const k of Object.keys(dst)) {
    if (!(k in src)) continue;
    const d = dst[k], s = src[k];
    if (k === 'hud' && s && typeof s === 'object') {
      for (const id of Object.keys(d)) if (s[id]) mergeKnown(d[id], s[id]);
      continue;
    }
    if (d && typeof d === 'object' && !Array.isArray(d)) mergeKnown(d, s);
    else if (typeof d === typeof s) dst[k] = s;
  }
}

/** graphics saved before 25 Dec that are still as the game came: nobody chose them */
function untouched(r: any): boolean {
  const came: Record<string, unknown> = { dynamicResolution: true, renderScale: 1, minScale: 0.85, maxDpr: 2, msaa: true, sharpen: 0.45 };
  return Object.keys(came).every((k) => r[k] === undefined || r[k] === came[k]);
}

/**
 * 26 Dec: graphics are one pick that stays, with auto-adjust as a switch of its own, off. A pick made by hand before
 * then stays; what the game chose itself becomes the first pick (main.ts). Saves from both sides look alike but for `adjust`.
 */
export function carryRender(o: any): void {
  const r = o?.render;
  if (!r || typeof r !== 'object' || 'adjust' in r) return;
  const byHand = typeof r.auto === 'boolean' ? !r.auto : !untouched(r);
  if (byHand) r.picked = true; else for (const k of ['maxDpr', 'msaa', 'sharpen', 'renderScale']) delete r[k];
  // the old Medium drew twice the pixels and let go of half of them in a fight: it is the new one now
  if (r.maxDpr === 2 && r.msaa === false && r.sharpen === 0.5) r.maxDpr = 1.75;
  delete r.dynamicResolution; delete r.minScale;
}

export function loadTuning(): Tuning {
  const t = defaultTuning();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      // saved before the layout editor existed: keep everything but the old button layout
      if (!o.hudOpts) delete o.hud;
      if (!(o.rev >= 3)) {
        delete o.weapons;
        if (o.movement) delete o.movement.accurateBelow;
      }
      if (!(o.rev >= 4)) {
        // the default joystick shrank from 2.8 to 2.0 cm: move layouts still on the old default
        const shrink = (items: any) => { if (items?.joystick?.size === 2.8) items.joystick.size = 2.0; };
        shrink(o.hud);
        if (Array.isArray(o.hudSlots)) for (const sl of o.hudSlots) shrink(sl?.items);
        delete o.weapons;
      }
      carryRender(o);
      carryAmmo(o);
      carryFire(o);
      mergeKnown(t, o);
      if (!(o.rev >= 8)) saveTuningSoon(t);
      t.hudSlots = sanitizeSlots(t.hudSlots);
    }
    else {
      // carry v1 settings over (look, HUD layout, gyro...), but not movement
      const old = localStorage.getItem('aural.tuning.v1');
      if (old) { const o = JSON.parse(old); delete o.movement; delete o.hud; carryRender(o); carryAmmo(o); mergeKnown(t, o); }
    }
  } catch { /* corrupt storage: keep defaults */ }
  return t;
}

let saveTimer = 0;
/** what goes into storage: of the guns and of movement only what the player changed, so a later version's new numbers reach everyone else */
export function forSaving(t: Tuning): object {
  const came = defaultTuning();
  const changed = (now: any, was: any): any => Object.fromEntries(Object.keys(now).map((k) => [k, now[k] && typeof now[k] === 'object' ? changed(now[k], was?.[k]) : now[k]])
    .filter(([k, v]) => (v && typeof v === 'object' ? Object.keys(v).length > 0 : v !== was?.[k as string])));
  return { ...t, weapons: changed(t.weapons, came.weapons), movement: changed(t.movement, came.movement), rev: TUNING_REV };
}
export function saveTuningSoon(t: Tuning): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(forSaving(t))); } catch { /* storage full or blocked */ }
  }, 300);
}

/** Checks a saved or imported layout and fills in anything missing from the defaults. */
export function sanitizeLayout(src: any): SavedLayout | null {
  if (!src || typeof src !== 'object' || !src.items || typeof src.items !== 'object') return null;
  const items = structuredClone(HUD_DEFAULTS);
  for (const id of Object.keys(items)) {
    const s = src.items[id];
    if (!s || typeof s !== 'object') continue;
    const d = items[id];
    if (Number.isFinite(s.x)) d.x = Math.min(1, Math.max(0, s.x));
    if (Number.isFinite(s.y)) d.y = Math.min(1, Math.max(0, s.y));
    if (Number.isFinite(s.size)) d.size = Math.min(5, Math.max(0.4, s.size));
    if (typeof s.visible === 'boolean') d.visible = s.visible;
    if (Number.isFinite(s.opacity)) d.opacity = Math.min(1, Math.max(0.1, s.opacity));
  }
  const num = (v: any, lo: number, hi: number, def: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  return {
    items,
    scale: num(src.scale, 0.5, 1.8, 1),
    opacity: num(src.opacity, 0.15, 1, HUD_OPTS_DEFAULTS.opacity),
    joystickMode: src.joystickMode === 'fixed' ? 'fixed' : 'floating',
  };
}

function sanitizeSlots(v: any): (SavedLayout | null)[] {
  const out: (SavedLayout | null)[] = [null, null, null];
  if (Array.isArray(v)) for (let i = 0; i < 3; i++) out[i] = sanitizeLayout(v[i]);
  return out;
}
