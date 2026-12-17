// Every feel number lives here. The tuning panel edits this object in place,
// the game reads it every frame, and it round-trips through JSON export/import.

export interface HudItem {
  /** centre, as a fraction of the safe-area rectangle (0..1) */
  x: number;
  y: number;
  /** diameter in centimetres on the physical screen */
  size: number;
  visible: boolean;
}

export interface Tuning {
  look: {
    /** degrees of camera turn per centimetre of thumb travel */
    sensitivity: number;
    verticalMult: number;
    adsMult: number;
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
    leftFireButton: boolean;
    /** ms after a sprint ends before you can fire */
    sprintToFireMs: number;
  };
  joystick: {
    /** radius in centimetres */
    radius: number;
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
    /** speed (m/s) below which a weapon will count as accurate (shown in HUD for now) */
    accurateBelow: number;
  };
  feel: {
    /** head bob amount, 0 = off */
    headBob: number;
    /** camera dip on landing, 0 = off */
    landingDip: number;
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
    dynamicResolution: boolean;
    /** fixed render scale when dynamic resolution is off; start scale when on */
    renderScale: number;
    minScale: number;
    maxDpr: number;
    msaa: boolean;
  };
  device: {
    /** 0 = auto-detect from the iPhone model table */
    pxPerCmOverride: number;
  };
  hud: Record<string, HudItem>;
  debug: {
    overlay: boolean;
  };
}

export const HUD_DEFAULTS: Record<string, HudItem> = {
  fire:     { x: 0.86, y: 0.62, size: 1.55, visible: true },
  fireLeft: { x: 0.10, y: 0.30, size: 1.15, visible: false },
  jump:     { x: 0.94, y: 0.38, size: 1.05, visible: true },
  ads:      { x: 0.75, y: 0.84, size: 1.05, visible: true },
  walk:     { x: 0.22, y: 0.88, size: 0.85, visible: true },
  settings: { x: 0.97, y: 0.06, size: 0.75, visible: true },
  debug:    { x: 0.03, y: 0.06, size: 0.75, visible: true },
};

export function defaultTuning(): Tuning {
  return {
    look: {
      sensitivity: 22,
      verticalMult: 0.85,
      adsMult: 0.6,
      curveExponent: 1,
      curveRefSpeed: 12,
      curveMinGain: 0.5,
      curveMaxGain: 2,
      invertY: false,
      mouseSens: 0.12,
    },
    fire: { dragMult: 1, leftFireButton: false, sprintToFireMs: 180 },
    joystick: { radius: 1.5, deadzone: 0.08, follow: true, zoneWidth: 0.4, sprintPull: 0.55 },
    gyro: { mode: 'off', sensitivity: 1, verticalMult: 1, deadzone: 1.5, invertX: false, invertY: false },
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
      accurateBelow: 1.0,
    },
    feel: { headBob: 1, landingDip: 1, sprintFov: 8, viewmodel: true, viewmodelFov: 54, viewmodelSway: 1, footsteps: true },
    render: { dynamicResolution: true, renderScale: 1, minScale: 0.55, maxDpr: 2, msaa: true },
    device: { pxPerCmOverride: 0 },
    hud: structuredClone(HUD_DEFAULTS),
    debug: { overlay: true },
  };
}

// v2: movement model changed (accel is now m/s^2), so old saved values must not carry over
const STORAGE_KEY = 'aural.tuning.v2';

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

export function loadTuning(): Tuning {
  const t = defaultTuning();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) mergeKnown(t, JSON.parse(raw));
    else {
      // carry v1 settings over (look, HUD layout, gyro...), but not movement
      const old = localStorage.getItem('aural.tuning.v1');
      if (old) { const o = JSON.parse(old); delete o.movement; mergeKnown(t, o); }
    }
  } catch { /* corrupt storage: keep defaults */ }
  return t;
}

let saveTimer = 0;
export function saveTuningSoon(t: Tuning): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)); } catch { /* storage full or blocked */ }
  }, 300);
}

export function resetStoredTuning(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}
