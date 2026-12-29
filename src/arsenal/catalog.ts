/**
 * The arsenal: every gun in Aural, in one table. The sim, the shop, the sounds and
 * the gun models all read their per-gun numbers from here, so adding a gun is one
 * entry plus a model (scripts/guns/armory.py) and nothing else.
 *
 * Plain data only (no three.js), so the sim can import it; scripts/guns/palette.py reads the finishes and poses out of this file's text.
 * A gun's id is its index in CATALOG and never changes once shipped: weapon events,
 * saved loadouts and bots carry it.
 */
import type { WeaponDef } from '../sim/weapons';

export type GunClass = 'sidearm' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'heavy';

/** First-person pose and handling. Positions in metres (camera space), angles in radians. */
export interface ViewPose {
  hipP: [number, number, number];
  hipR: [number, number, number];
  /** how far in front of the eye the sight sits when aimed */
  adsZ: number;
  /** drops the gun under the line of sight when aimed (open sights that sit high) */
  adsDy?: number;
  sprP: [number, number, number];
  sprR: [number, number, number];
  /** spring kick per shot: back (m) and muzzle up (rad) */
  kick: number;
  kickRot: number;
  flashSize: number;
  /** reload motion: 0 rifle-like tilt, 1 pistol, 2 shell by shell */
  reload: 0 | 1 | 2;
  /** how far the magazine drops on reload (0: no magazine) */
  magDrop: number;
  /** casing size and colour */
  shell: number;
  shellColor: number;
  /** seconds after the shot the casing comes out (pump or bolt guns) */
  ejectAt: number;
}

/** What the gun sounds like. Every number scales a layer of the generated shot (audio/gunVoice.ts). */
export interface GunSound {
  /** supersonic crack: rifles and snipers have one, subsonic guns don't */
  crack: number;
  /** muzzle blast: level, brightness (Hz of its band) and length (s) */
  blast: number; blastHz: number; blastS: number;
  /** low punch: level, start and end pitch (Hz), length (s) */
  punch: number; punchHi: number; punchLo: number; punchS: number;
  /** the action cycling: level, delay after the shot (s), ring pitch (Hz) */
  mech: number; mechAt: number; mechHz: number;
  /** outdoor slap and tail: level and length (s) */
  tail: number; tailS: number;
  /** how hard the whole thing is driven into the limiter (grit) */
  drive: number;
  /** final level */
  level: number;
  /** suppressed: no crack, a muffled blast and a gas puff */
  quiet?: boolean;
  /** reload sounds, each at a fraction of the reload time */
  reload: [number, ReloadSfx][];
}

export type ReloadSfx = 'magOut' | 'magIn' | 'rack' | 'boltBack' | 'boltFwd' | 'slide' | 'pumpBack' | 'pumpFwd' | 'shellIn' | 'tap';

export interface Finish {
  name: string;
  /** colours by finish slot (see FINISH_SLOTS); missing slots keep the gun's default */
  colors: Partial<Record<FinishSlot, number>>;
  /** how much bare metal shows through on edges, 0..1 */
  wear?: number;
}

/** Paintable parts of a gun. Hands and sleeves are not part of a finish. */
export const FINISH_SLOTS = ['paintA', 'paintB', 'accent', 'metal', 'polymer', 'grip', 'glow', 'lens', 'steel', 'wood', 'dot'] as const;
export type FinishSlot = typeof FINISH_SLOTS[number];

export interface GunSpec {
  key: string;
  name: string;
  cls: GunClass;
  /** one line for the shop */
  blurb: string;
  /** 0 primary slot, 1 sidearm slot */
  slot: 0 | 1;
  /** Strike credits; 0 for the free sidearm. Prices and magazines are Aural's own (tests/unit/guns.test.ts); bots buy by them (sim/match.ts botBuy) */
  price: number;
  stats: WeaponDef;
  /** recoil kicks (pitch up, yaw left) per shot, degrees; past the end the last eight repeat */
  pattern: number[];
  /** run speed multiplier while held (heavier guns are slower) */
  mobility: number;
  /** how well bullets go through cover: 0 none, 1 light (crates), 2 medium, 3 heavy (thin walls) */
  pen: 0 | 1 | 2 | 3;
  pose: ViewPose;
  sound: GunSound;
  /** default finish first */
  finishes: Finish[];
  /**
   * What you look through aimed in: the gun's own iron sights, a sight with glass and its reticle
   * (render/sightGlass.ts: a red dot, a holographic ring, a prism's chevron, a delta), or the
   * sniper scope, which fills the screen. Iron when not set.
   */
  sight?: 'iron' | 'dot' | 'holo' | 'prism' | 'delta' | 'scope';
  /** the reticle's colour (RETICLE in render/sightGlass.ts when not set) */
  reticle?: number;
}

// ------------------------------------------------------------------ shared bits

const RIFLE_RELOAD: [number, ReloadSfx][] = [[0.14, 'magOut'], [0.62, 'magIn'], [0.66, 'tap'], [0.74, 'boltBack'], [0.8, 'boltFwd']];
const PISTOL_RELOAD: [number, ReloadSfx][] = [[0.12, 'magOut'], [0.6, 'magIn'], [0.78, 'slide']];

const RIFLE_PATTERN = [
  0.32, 0.00, 0.42, 0.03, 0.52, -0.02, 0.60, 0.04, 0.66, -0.06, 0.66, 0.08, 0.58, 0.10, 0.46, 0.06,
  0.34, -0.18, 0.24, -0.28, 0.16, -0.32, 0.12, -0.30, 0.10, -0.22, 0.10, 0.20, 0.10, 0.32, 0.10, 0.36,
  0.10, 0.30, 0.10, 0.18, 0.10, -0.24, 0.10, -0.34, 0.10, -0.34, 0.10, -0.20, 0.10, 0.24, 0.10, 0.34,
];

const base = {
  headMult: 4, legMult: 0.85, airSpread: 5, adsSpreadMult: 0.6, adsRecoilMult: 0.75, pellets: 1, zoom: 1.25,
};

// ------------------------------------------------------------------ the guns

export const CATALOG: GunSpec[] = [
  {
    key: 'rifle', name: 'Tempest', cls: 'rifle', slot: 0, price: 2750,
    blurb: 'Fast full auto. Loses some damage at range.',
    stats: {
      ...base, name: 'Tempest', auto: true, rpm: 600, mag: 28, reserve: 84, reloadMs: 2200, equipMs: 650,
      damage: 40, baseSpread: 0.1, moveSpread: 1.7, bloomPerShot: 0.12, bloomMax: 1.3, bloomRecovery: 6,
      recoilScale: 0.8, recoilRecovery: 6, patternResetMs: 380, falloffStart: 20, falloffEnd: 45, falloffMin: 0.78,
    },
    pattern: RIFLE_PATTERN, mobility: 1.0, pen: 2,
    pose: {
      hipP: [0.15, -0.17, -0.41], hipR: [0, 0.06, 0], adsZ: -0.115,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.2, 0.58, 0.3],
      kick: 0.03, kickRot: 0.06, flashSize: 1, reload: 0, magDrop: 0.26, shell: 1, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0.9, blast: 1.5, blastHz: 1150, blastS: 0.032, punch: 1.1, punchHi: 170, punchLo: 48, punchS: 0.06,
      mech: 0.2, mechAt: 0.045, mechHz: 3300, tail: 1.1, tailS: 0.17, drive: 2.2, level: 0.95, reload: RIFLE_RELOAD,
    },
    sight: 'dot',
    finishes: [{ name: 'Slate', colors: {} }],
  },
  {
    key: 'pistol', name: 'Ember', cls: 'sidearm', slot: 1, price: 0,
    blurb: 'Free sidearm. Accurate first shot, quick to draw.',
    stats: {
      ...base, name: 'Ember', auto: false, rpm: 400, mag: 14, reserve: 42, reloadMs: 1500, equipMs: 450,
      damage: 26, headMult: 3, baseSpread: 0.25, moveSpread: 1.2, airSpread: 3.5, bloomPerShot: 0.35, bloomMax: 2,
      bloomRecovery: 7, adsSpreadMult: 0.7, adsRecoilMult: 0.85, recoilScale: 1, recoilRecovery: 9, patternResetMs: 300,
      falloffStart: 12, falloffEnd: 32, falloffMin: 0.65, zoom: 1.15,
    },
    pattern: [0.9, 0.0, 1.0, 0.12, 1.0, -0.14, 1.1, 0.1, 1.0, -0.1, 1.1, 0.12, 1.0, -0.12, 1.1, 0.1],
    mobility: 1.04, pen: 0,
    pose: {
      hipP: [0.12, -0.14, -0.4], hipR: [0, 0.08, 0], adsZ: -0.42,
      sprP: [0.09, -0.21, -0.28], sprR: [-0.45, 0.25, 0.15],
      kick: 0.034, kickRot: 0.13, flashSize: 0.7, reload: 1, magDrop: 0.18, shell: 0.8, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.3, blastHz: 1700, blastS: 0.022, punch: 0.7, punchHi: 230, punchLo: 80, punchS: 0.04,
      mech: 0.28, mechAt: 0.03, mechHz: 4100, tail: 0.8, tailS: 0.12, drive: 2, level: 0.85, reload: PISTOL_RELOAD,
    },
    sight: 'iron',
    finishes: [{ name: 'Forge', colors: { paintA: 0x2b3038, paintB: 0xa98f69, glow: 0xff8a3d, accent: 0xc8a052 } }],
  },
  {
    key: 'smg', name: 'Hornet', cls: 'smg', slot: 0, price: 1500,
    blurb: 'Steady all-round SMG. Forgiving on the move.',
    stats: {
      ...base, name: 'Hornet', auto: true, rpm: 820, mag: 32, reserve: 96, reloadMs: 1900, equipMs: 500,
      damage: 26, headMult: 2.75, baseSpread: 0.35, moveSpread: 0.6, airSpread: 3, bloomPerShot: 0.1, bloomMax: 1.6,
      bloomRecovery: 7, adsSpreadMult: 0.75, adsRecoilMult: 0.8, recoilScale: 0.6, recoilRecovery: 8, patternResetMs: 300,
      falloffStart: 12, falloffEnd: 30, falloffMin: 0.7, zoom: 1.15,
    },
    pattern: [
      0.22, 0.00, 0.28, 0.04, 0.32, -0.04, 0.34, 0.08, 0.30, -0.10, 0.24, 0.16, 0.18, 0.20, 0.12, -0.16,
      0.10, -0.24, 0.08, 0.22, 0.08, 0.26, 0.08, -0.20, 0.08, -0.26, 0.08, 0.20, 0.08, 0.24, 0.08, -0.22,
    ],
    mobility: 1.04, pen: 1,
    pose: {
      hipP: [0.14, -0.165, -0.36], hipR: [0, 0.07, 0], adsZ: -0.1,
      sprP: [0.12, -0.19, -0.33], sprR: [-0.22, 0.55, 0.3],
      kick: 0.02, kickRot: 0.04, flashSize: 0.8, reload: 0, magDrop: 0.24, shell: 0.85, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.4, blastHz: 1500, blastS: 0.02, punch: 0.7, punchHi: 200, punchLo: 70, punchS: 0.04,
      mech: 0.24, mechAt: 0.028, mechHz: 3800, tail: 0.8, tailS: 0.11, drive: 2.4, level: 0.8, reload: RIFLE_RELOAD,
    },
    sight: 'dot',
    finishes: [{ name: 'Moss', colors: { paintA: 0x5a654d, paintB: 0x2a2e35, accent: 0x8a7a56 } }],
  },
  {
    key: 'shotgun', name: 'Bulwark', cls: 'shotgun', slot: 0, price: 1650,
    blurb: 'Pump action. Ten pellets, deadly in rooms.',
    stats: {
      ...base, name: 'Bulwark', auto: false, rpm: 68, mag: 6, reserve: 24, reloadMs: 2600, equipMs: 700,
      damage: 17, headMult: 2, baseSpread: 3.0, moveSpread: 0.6, airSpread: 1.5, bloomPerShot: 0.4, bloomMax: 0.8,
      bloomRecovery: 2, adsSpreadMult: 0.85, adsRecoilMult: 0.9, recoilScale: 1, recoilRecovery: 5, patternResetMs: 900,
      falloffStart: 6, falloffEnd: 16, falloffMin: 0.35, pellets: 10, zoom: 1.1,
    },
    pattern: [3.2, 0.2, 3.2, -0.3, 3.2, 0.3, 3.2, -0.2, 3.2, 0.25, 3.2, -0.25, 3.2, 0.2, 3.2, -0.2],
    mobility: 1.0, pen: 0,
    pose: {
      hipP: [0.15, -0.16, -0.43], hipR: [0, 0.06, 0], adsZ: -0.17,
      sprP: [0.13, -0.19, -0.38], sprR: [-0.22, 0.6, 0.3],
      kick: 0.055, kickRot: 0.16, flashSize: 1.5, reload: 2, magDrop: 0, shell: 1.7, shellColor: 0xd94a3c, ejectAt: 0.3,
    },
    sound: {
      crack: 0, blast: 1.9, blastHz: 700, blastS: 0.05, punch: 1.7, punchHi: 120, punchLo: 36, punchS: 0.1,
      mech: 0.35, mechAt: 0.32, mechHz: 2400, tail: 1.4, tailS: 0.25, drive: 2.6, level: 1,
      reload: [[0.08, 'shellIn'], [0.24, 'shellIn'], [0.4, 'shellIn'], [0.56, 'shellIn'], [0.72, 'pumpBack'], [0.8, 'pumpFwd']],
    },
    finishes: [{ name: 'Oxblood', colors: { paintA: 0x3b414b, paintB: 0xa63c31, wood: 0x7d4b2f } }],
  },
  {
    key: 'sniper', name: 'Longshot', cls: 'sniper', slot: 0, price: 4450,
    blurb: 'Bolt action. One body shot kills.',
    stats: {
      ...base, name: 'Longshot', auto: false, rpm: 42, mag: 4, reserve: 12, reloadMs: 3600, equipMs: 900,
      damage: 150, headMult: 1.7, baseSpread: 4, moveSpread: 6, airSpread: 10, bloomPerShot: 0, bloomMax: 0,
      bloomRecovery: 10, adsSpreadMult: 0.005, adsRecoilMult: 1, recoilScale: 1, recoilRecovery: 4, patternResetMs: 1400,
      falloffStart: 200, falloffEnd: 250, falloffMin: 1, zoom: 3.2,
    },
    pattern: [4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2, 4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2],
    mobility: 0.92, pen: 3,
    pose: {
      hipP: [0.15, -0.175, -0.43], hipR: [0, 0.05, 0], adsZ: -0.2,
      sprP: [0.13, -0.2, -0.38], sprR: [-0.2, 0.6, 0.3],
      kick: 0.06, kickRot: 0.17, flashSize: 1.6, reload: 0, magDrop: 0.22, shell: 1.3, shellColor: 0xd9a640, ejectAt: 0.5,
    },
    sound: {
      crack: 1.4, blast: 1.8, blastHz: 900, blastS: 0.05, punch: 1.8, punchHi: 140, punchLo: 32, punchS: 0.12,
      mech: 0.32, mechAt: 0.55, mechHz: 2700, tail: 1.6, tailS: 0.36, drive: 2.8, level: 1,
      reload: [[0.1, 'boltBack'], [0.22, 'magOut'], [0.6, 'magIn'], [0.66, 'tap'], [0.8, 'boltFwd']],
    },
    sight: 'scope',
    finishes: [{ name: 'Midnight', colors: { paintA: 0x34445a, paintB: 0xb9a888, polymer: 0x273241 } }],
  },
  // ------------------------------------------------------------ added with the full arsenal
  {
    key: 'needle', name: 'Needle', cls: 'sidearm', slot: 1, price: 350,
    blurb: 'Suppressed and precise. Quiet shots, no tracer.',
    stats: {
      ...base, name: 'Needle', auto: false, rpm: 330, mag: 16, reserve: 48, reloadMs: 1600, equipMs: 450,
      damage: 30, headMult: 3.2, baseSpread: 0.12, moveSpread: 0.9, airSpread: 3.5, bloomPerShot: 0.28, bloomMax: 1.6,
      bloomRecovery: 8, adsSpreadMult: 0.6, adsRecoilMult: 0.8, recoilScale: 0.75, recoilRecovery: 10, patternResetMs: 320,
      falloffStart: 18, falloffEnd: 40, falloffMin: 0.75, zoom: 1.2,
    },
    pattern: [0.7, 0.0, 0.75, 0.08, 0.8, -0.08, 0.8, 0.06, 0.8, -0.06, 0.8, 0.08, 0.8, -0.08, 0.8, 0.06],
    mobility: 1.04, pen: 0,
    pose: {
      hipP: [0.12, -0.14, -0.42], hipR: [0, 0.08, 0], adsZ: -0.42,
      sprP: [0.09, -0.21, -0.28], sprR: [-0.45, 0.25, 0.15],
      kick: 0.026, kickRot: 0.1, flashSize: 0.25, reload: 1, magDrop: 0.18, shell: 0.75, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.0, blastHz: 1300, blastS: 0.02, punch: 0.5, punchHi: 210, punchLo: 90, punchS: 0.03,
      mech: 0.45, mechAt: 0.02, mechHz: 4400, tail: 0.35, tailS: 0.08, drive: 1.6, level: 0.6, quiet: true, reload: PISTOL_RELOAD,
    },
    sight: 'iron',
    finishes: [{ name: 'Graphite', colors: { paintA: 0x2f3540, paintB: 0x59616b, glow: 0x8cf0ff, accent: 0x7d8792 } }],
  },
  {
    key: 'flicker', name: 'Flicker', cls: 'sidearm', slot: 1, price: 550,
    blurb: 'Full-auto machine pistol. Melts up close.',
    stats: {
      ...base, name: 'Flicker', auto: true, rpm: 900, mag: 18, reserve: 54, reloadMs: 1700, equipMs: 450,
      damage: 21, headMult: 3, baseSpread: 0.45, moveSpread: 0.7, airSpread: 3, bloomPerShot: 0.22, bloomMax: 2.2,
      bloomRecovery: 7, adsSpreadMult: 0.75, adsRecoilMult: 0.85, recoilScale: 0.85, recoilRecovery: 9, patternResetMs: 300,
      falloffStart: 8, falloffEnd: 24, falloffMin: 0.6, zoom: 1.15,
    },
    pattern: [0.3, 0.0, 0.36, 0.08, 0.4, -0.1, 0.42, 0.14, 0.4, -0.16, 0.34, 0.2, 0.28, -0.22, 0.24, 0.24, 0.22, -0.24, 0.2, 0.22],
    mobility: 1.04, pen: 0,
    pose: {
      hipP: [0.12, -0.145, -0.39], hipR: [0, 0.08, 0], adsZ: -0.42,
      sprP: [0.09, -0.21, -0.28], sprR: [-0.45, 0.25, 0.15],
      kick: 0.02, kickRot: 0.07, flashSize: 0.6, reload: 1, magDrop: 0.22, shell: 0.75, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.2, blastHz: 1900, blastS: 0.016, punch: 0.55, punchHi: 240, punchLo: 95, punchS: 0.03,
      mech: 0.3, mechAt: 0.022, mechHz: 4600, tail: 0.7, tailS: 0.1, drive: 2.4, level: 0.78, reload: PISTOL_RELOAD,
    },
    sight: 'iron',
    finishes: [{ name: 'Volt', colors: { paintA: 0x2a2e35, paintB: 0xd7c04a, glow: 0xb6ff5a, accent: 0x8f9aa5 } }],
  },
  {
    key: 'warden', name: 'Warden', cls: 'sidearm', slot: 1, price: 750,
    blurb: 'Seven-shot revolver. One headshot kills up close.',
    stats: {
      ...base, name: 'Warden', auto: false, rpm: 140, mag: 7, reserve: 21, reloadMs: 2500, equipMs: 550,
      damage: 52, headMult: 3.2, baseSpread: 0.15, moveSpread: 2.0, airSpread: 5, bloomPerShot: 0.9, bloomMax: 3,
      bloomRecovery: 5, adsSpreadMult: 0.5, adsRecoilMult: 0.85, recoilScale: 1, recoilRecovery: 5, patternResetMs: 700,
      falloffStart: 14, falloffEnd: 35, falloffMin: 0.75, zoom: 1.2,
    },
    pattern: [2.2, 0.2, 2.3, -0.25, 2.3, 0.3, 2.3, -0.3, 2.3, 0.25, 2.3, -0.2, 2.3, 0.3, 2.3, -0.3],
    mobility: 1.02, pen: 1,
    pose: {
      hipP: [0.12, -0.14, -0.41], hipR: [0, 0.08, 0], adsZ: -0.42,
      sprP: [0.09, -0.21, -0.28], sprR: [-0.45, 0.25, 0.15],
      kick: 0.05, kickRot: 0.22, flashSize: 1.1, reload: 1, magDrop: 0, shell: 0, shellColor: 0xd9a640, ejectAt: 99,
    },
    sound: {
      crack: 0, blast: 1.8, blastHz: 1000, blastS: 0.035, punch: 1.3, punchHi: 170, punchLo: 52, punchS: 0.07,
      mech: 0.18, mechAt: 0.09, mechHz: 3000, tail: 1.3, tailS: 0.22, drive: 2.6, level: 0.95,
      reload: [[0.08, 'boltBack'], [0.18, 'magOut'], [0.36, 'shellIn'], [0.46, 'shellIn'], [0.56, 'shellIn'], [0.66, 'magIn'], [0.82, 'boltFwd']],
    },
    sight: 'iron',
    finishes: [{ name: 'Gunsmoke', colors: { paintA: 0x3a3f46, paintB: 0x6e4a33, accent: 0xc8a052, glow: 0xffb347, wood: 0x6e4a33 } }],
  },
  {
    key: 'rattler', name: 'Rattler', cls: 'smg', slot: 0, price: 1000,
    blurb: 'Fastest fire in the game. Best on the run.',
    stats: {
      ...base, name: 'Rattler', auto: true, rpm: 1000, mag: 25, reserve: 75, reloadMs: 1800, equipMs: 450,
      damage: 22, headMult: 2.6, baseSpread: 0.45, moveSpread: 0.45, airSpread: 2.5, bloomPerShot: 0.11, bloomMax: 2,
      bloomRecovery: 7, adsSpreadMult: 0.8, adsRecoilMult: 0.85, recoilScale: 0.7, recoilRecovery: 8, patternResetMs: 280,
      falloffStart: 8, falloffEnd: 22, falloffMin: 0.6, zoom: 1.12,
    },
    pattern: [
      0.2, 0.0, 0.26, 0.06, 0.3, -0.06, 0.3, 0.12, 0.26, -0.14, 0.2, 0.2, 0.14, -0.22, 0.1, 0.24,
      0.08, -0.26, 0.08, 0.26, 0.08, -0.24, 0.08, 0.24, 0.08, -0.26, 0.08, 0.26, 0.08, -0.24, 0.08, 0.24,
    ],
    mobility: 1.06, pen: 0,
    pose: {
      hipP: [0.135, -0.16, -0.35], hipR: [0, 0.07, 0], adsZ: -0.1,
      sprP: [0.11, -0.19, -0.32], sprR: [-0.22, 0.55, 0.3],
      kick: 0.018, kickRot: 0.035, flashSize: 0.7, reload: 0, magDrop: 0.22, shell: 0.8, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.3, blastHz: 1750, blastS: 0.017, punch: 0.6, punchHi: 220, punchLo: 85, punchS: 0.03,
      mech: 0.26, mechAt: 0.024, mechHz: 4200, tail: 0.75, tailS: 0.1, drive: 2.5, level: 0.78, reload: RIFLE_RELOAD,
    },
    sight: 'dot',
    finishes: [{ name: 'Viper', colors: { paintA: 0x2f6b5a, paintB: 0x23262b, glow: 0xff5ab0, accent: 0xb5b9bf } }],
  },
  {
    key: 'brawler', name: 'Brawler', cls: 'shotgun', slot: 0, price: 1300,
    blurb: 'Semi-auto shotgun. Fast follow-ups, rooms only.',
    stats: {
      ...base, name: 'Brawler', auto: false, rpm: 210, mag: 8, reserve: 24, reloadMs: 2300, equipMs: 600,
      damage: 13, headMult: 2, baseSpread: 3.6, moveSpread: 0.5, airSpread: 1.5, bloomPerShot: 0.5, bloomMax: 1.2,
      bloomRecovery: 3, adsSpreadMult: 0.85, adsRecoilMult: 0.9, recoilScale: 1, recoilRecovery: 6, patternResetMs: 600,
      falloffStart: 4, falloffEnd: 11, falloffMin: 0.3, pellets: 8, zoom: 1.08,
    },
    pattern: [2.4, 0.2, 2.6, -0.3, 2.6, 0.3, 2.6, -0.25, 2.6, 0.3, 2.6, -0.3, 2.6, 0.25, 2.6, -0.2],
    mobility: 1.0, pen: 0,
    pose: {
      hipP: [0.15, -0.16, -0.41], hipR: [0, 0.06, 0], adsZ: -0.16,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.22, 0.6, 0.3],
      kick: 0.045, kickRot: 0.12, flashSize: 1.4, reload: 0, magDrop: 0.2, shell: 1.6, shellColor: 0x3c7bd9, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.8, blastHz: 760, blastS: 0.045, punch: 1.5, punchHi: 130, punchLo: 40, punchS: 0.08,
      mech: 0.3, mechAt: 0.04, mechHz: 2600, tail: 1.3, tailS: 0.22, drive: 2.6, level: 0.98, reload: RIFLE_RELOAD,
    },
    finishes: [{ name: 'Riot', colors: { paintA: 0x2b3038, paintB: 0x3c7bd9, glow: 0xffd24a, accent: 0xa9b1ba } }],
  },
  {
    key: 'quill', name: 'Quill', cls: 'rifle', slot: 0, price: 1950,
    blurb: 'Three-round burst rifle. Cheap, accurate, rewards aim.',
    stats: {
      ...base, name: 'Quill', auto: false, rpm: 660, burst: 3, burstGapMs: 230, mag: 27, reserve: 81, reloadMs: 2100, equipMs: 600,
      damage: 35, baseSpread: 0.08, moveSpread: 1.8, bloomPerShot: 0.08, bloomMax: 0.9, bloomRecovery: 7,
      recoilScale: 0.7, recoilRecovery: 7, patternResetMs: 420, falloffStart: 30, falloffEnd: 50, falloffMin: 0.85, zoom: 1.75,
    },
    pattern: [0.36, 0.0, 0.44, 0.06, 0.48, -0.06, 0.4, 0.04, 0.44, -0.05, 0.46, 0.06, 0.4, -0.06, 0.44, 0.05, 0.46, -0.04],
    mobility: 1.0, pen: 1,
    pose: {
      hipP: [0.15, -0.17, -0.4], hipR: [0, 0.06, 0], adsZ: -0.17,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.2, 0.58, 0.3],
      kick: 0.028, kickRot: 0.055, flashSize: 0.9, reload: 0, magDrop: 0.24, shell: 0.95, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0.8, blast: 1.4, blastHz: 1250, blastS: 0.028, punch: 1.0, punchHi: 180, punchLo: 55, punchS: 0.05,
      mech: 0.22, mechAt: 0.04, mechHz: 3500, tail: 1.0, tailS: 0.15, drive: 2.2, level: 0.92, reload: RIFLE_RELOAD,
    },
    sight: 'prism',
    finishes: [{ name: 'Glacier', colors: { paintA: 0xaeb6bf, paintB: 0x2f3742, glow: 0x5ad8ff, accent: 0x8892a0 } }],
  },
  {
    key: 'verdict', name: 'Verdict', cls: 'rifle', slot: 0, price: 2350,
    blurb: 'Semi-auto marksman rifle. Two body shots, one headshot.',
    stats: {
      ...base, name: 'Verdict', auto: false, rpm: 290, mag: 14, reserve: 42, reloadMs: 2400, equipMs: 700,
      damage: 58, headMult: 2.8, baseSpread: 0.05, moveSpread: 2.6, airSpread: 6, bloomPerShot: 0.45, bloomMax: 1.6,
      bloomRecovery: 6, adsSpreadMult: 0.4, adsRecoilMult: 0.8, recoilScale: 1, recoilRecovery: 6, patternResetMs: 500,
      falloffStart: 60, falloffEnd: 90, falloffMin: 0.9, zoom: 1.6,
    },
    pattern: [1.1, 0.1, 1.1, -0.12, 1.15, 0.12, 1.15, -0.1, 1.15, 0.12, 1.15, -0.12, 1.15, 0.1, 1.15, -0.1],
    mobility: 0.97, pen: 2,
    pose: {
      hipP: [0.15, -0.17, -0.42], hipR: [0, 0.06, 0], adsZ: -0.085,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.2, 0.58, 0.3],
      kick: 0.04, kickRot: 0.1, flashSize: 1.1, reload: 0, magDrop: 0.2, shell: 1.1, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 1.1, blast: 1.7, blastHz: 1000, blastS: 0.04, punch: 1.4, punchHi: 160, punchLo: 42, punchS: 0.08,
      mech: 0.24, mechAt: 0.05, mechHz: 3000, tail: 1.4, tailS: 0.26, drive: 2.5, level: 0.98, reload: RIFLE_RELOAD,
    },
    sight: 'holo',
    finishes: [{ name: 'Ash', colors: { paintA: 0x4a4f55, paintB: 0x7d6a55, glow: 0xff7a3d, accent: 0xa08a5c } }],
  },
  {
    key: 'saber', name: 'Saber', cls: 'rifle', slot: 0, price: 3000,
    blurb: 'Heavy full auto. One headshot kills at any range.',
    stats: {
      ...base, zoom: 1.6, name: 'Saber', auto: true, rpm: 560, mag: 22, reserve: 66, reloadMs: 2400, equipMs: 700,
      damage: 40, baseSpread: 0.1, moveSpread: 1.9, bloomPerShot: 0.14, bloomMax: 1.5, bloomRecovery: 6,
      recoilScale: 1, recoilRecovery: 6, patternResetMs: 400, falloffStart: 100, falloffEnd: 120, falloffMin: 1,
    },
    pattern: [
      0.38, 0.0, 0.5, -0.04, 0.62, 0.04, 0.72, -0.08, 0.78, 0.1, 0.76, -0.12, 0.68, 0.16, 0.54, -0.2,
      0.4, 0.28, 0.28, -0.34, 0.2, 0.38, 0.14, -0.36, 0.12, 0.3, 0.12, -0.34, 0.12, 0.38, 0.12, -0.36,
      0.12, 0.34, 0.12, -0.38, 0.12, 0.36, 0.12, -0.34, 0.12, 0.3, 0.12, -0.36, 0.12, 0.38, 0.12, -0.32,
    ],
    mobility: 0.97, pen: 2,
    pose: {
      hipP: [0.15, -0.17, -0.42], hipR: [0, 0.06, 0], adsZ: -0.1,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.2, 0.58, 0.3],
      kick: 0.034, kickRot: 0.075, flashSize: 1.1, reload: 0, magDrop: 0.28, shell: 1.05, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 1.0, blast: 1.7, blastHz: 950, blastS: 0.036, punch: 1.35, punchHi: 150, punchLo: 44, punchS: 0.07,
      mech: 0.22, mechAt: 0.05, mechHz: 2900, tail: 1.25, tailS: 0.2, drive: 2.5, level: 0.98, reload: RIFLE_RELOAD,
    },
    sight: 'delta',
    finishes: [{ name: 'Crimson', colors: { paintA: 0x2a2d33, paintB: 0x8e2a2a, glow: 0xff4a4a, accent: 0xc8a052, wood: 0x6b3f28 } }],
  },
  {
    key: 'kestrel', name: 'Kestrel', cls: 'sniper', slot: 0, price: 1450,
    blurb: 'Light scoped bolt gun. One headshot kills, a body shot leaves a sliver.',
    stats: {
      ...base, name: 'Kestrel', auto: false, rpm: 55, mag: 6, reserve: 18, reloadMs: 2600, equipMs: 700,
      damage: 92, headMult: 2.2, baseSpread: 3, moveSpread: 5, airSpread: 9, bloomPerShot: 0, bloomMax: 0,
      bloomRecovery: 10, adsSpreadMult: 0.01, adsRecoilMult: 1, recoilScale: 1, recoilRecovery: 5, patternResetMs: 1100,
      falloffStart: 200, falloffEnd: 250, falloffMin: 1, zoom: 2.4,
    },
    pattern: [3.2, 0.3, 3.2, -0.3, 3.2, 0.2, 3.2, -0.2, 3.2, 0.3, 3.2, -0.3, 3.2, 0.2, 3.2, -0.2],
    mobility: 0.97, pen: 2,
    pose: {
      hipP: [0.15, -0.17, -0.42], hipR: [0, 0.05, 0], adsZ: -0.2,
      sprP: [0.13, -0.2, -0.38], sprR: [-0.2, 0.6, 0.3],
      kick: 0.05, kickRot: 0.14, flashSize: 1.3, reload: 0, magDrop: 0.2, shell: 1.15, shellColor: 0xd9a640, ejectAt: 0.45,
    },
    sound: {
      crack: 1.2, blast: 1.6, blastHz: 1050, blastS: 0.04, punch: 1.4, punchHi: 160, punchLo: 40, punchS: 0.09,
      mech: 0.3, mechAt: 0.45, mechHz: 2800, tail: 1.4, tailS: 0.3, drive: 2.6, level: 0.98,
      reload: [[0.1, 'boltBack'], [0.22, 'magOut'], [0.6, 'magIn'], [0.66, 'tap'], [0.8, 'boltFwd']],
    },
    sight: 'scope',
    finishes: [{ name: 'Sandstorm', colors: { paintA: 0xa98c62, paintB: 0x3c4148, glow: 0x7dffb2, accent: 0x7f8a96 } }],
  },
  {
    key: 'anvil', name: 'Anvil', cls: 'heavy', slot: 0, price: 3350,
    blurb: '120-round machine gun. Steadier the longer you fire.',
    stats: {
      ...base, name: 'Anvil', auto: true, rpm: 560, rpmMax: 780, mag: 120, reserve: 120, reloadMs: 4200, equipMs: 950,
      damage: 30, headMult: 3.5, baseSpread: 0.35, moveSpread: 2.6, airSpread: 6, bloomPerShot: 0.18, bloomMax: 2.2,
      bloomRecovery: 4, adsSpreadMult: 0.55, adsRecoilMult: 0.7, recoilScale: 0.9, recoilRecovery: 5, patternResetMs: 450,
      falloffStart: 25, falloffEnd: 50, falloffMin: 0.8, zoom: 1.3, steady: 12,
    },
    pattern: [
      0.5, 0.0, 0.6, 0.08, 0.66, -0.1, 0.66, 0.14, 0.6, -0.16, 0.5, 0.18, 0.4, -0.2, 0.3, 0.2,
      0.2, -0.16, 0.14, 0.14, 0.1, -0.12, 0.08, 0.1, 0.06, -0.08, 0.06, 0.08, 0.06, -0.06, 0.06, 0.06,
    ],
    mobility: 0.88, pen: 3,
    pose: {
      hipP: [0.16, -0.19, -0.42], hipR: [0, 0.06, 0], adsZ: -0.115,
      sprP: [0.14, -0.22, -0.38], sprR: [-0.25, 0.6, 0.32],
      kick: 0.028, kickRot: 0.05, flashSize: 1.2, reload: 0, magDrop: 0.2, shell: 1.05, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0.9, blast: 1.7, blastHz: 880, blastS: 0.04, punch: 1.4, punchHi: 140, punchLo: 40, punchS: 0.08,
      mech: 0.3, mechAt: 0.05, mechHz: 2500, tail: 1.3, tailS: 0.22, drive: 2.6, level: 0.98,
      reload: [[0.08, 'boltBack'], [0.2, 'magOut'], [0.55, 'magIn'], [0.62, 'tap'], [0.84, 'boltFwd']],
    },
    sight: 'dot',
    finishes: [{ name: 'Foundry', colors: { paintA: 0x3d4540, paintB: 0xc06a2c, glow: 0xffb13d, accent: 0x9aa1aa } }],
  },
];

/**
 * Two finishes every gun can wear besides its own: a dark one whose lights take the gun's own glow
 * colour, and a light ivory-and-gold one with almost no wear.
 */
for (const g of CATALOG) {
  const own = g.finishes[0].colors;
  g.finishes.push(
    { name: 'Nightfall', colors: { paintA: 0x1b1e25, paintB: 0x2b3039, accent: 0x5c6470, polymer: 0x17191e, glow: own.glow ?? 0x9d7bff }, wear: 0.18 },
    { name: 'Ivory', colors: { paintA: 0xc4beb0, paintB: 0xb8924a, accent: 0xc8a052, polymer: 0x34373e, glow: 0xffd37a, wood: 0x8a5a36 }, wear: 0.1 },
  );
}

export const GUN_IDS: Record<string, number> = Object.fromEntries(CATALOG.map((g, i) => [g.key, i]));

