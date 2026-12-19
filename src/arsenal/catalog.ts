/**
 * The arsenal: every gun in Aural, in one table. The sim, the shop, the sounds and
 * the gun models all read their per-gun numbers from here, so adding a gun is one
 * entry plus a model (src/arsenal/models) and nothing else.
 *
 * Plain data only (no three.js), so the sim and the bake script can import it.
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
  /** Strike credits; 0 for the free sidearm */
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
    key: 'rifle', name: 'Tempest', cls: 'rifle', slot: 0, price: 2900,
    blurb: 'Fast full auto. Loses some damage at range.',
    stats: {
      ...base, name: 'Tempest', auto: true, rpm: 600, mag: 25, reserve: 75, reloadMs: 2200, equipMs: 650,
      damage: 40, baseSpread: 0.1, moveSpread: 1.7, bloomPerShot: 0.12, bloomMax: 1.3, bloomRecovery: 6,
      recoilScale: 0.8, recoilRecovery: 6, patternResetMs: 380, falloffStart: 20, falloffEnd: 45, falloffMin: 0.78,
    },
    pattern: RIFLE_PATTERN, mobility: 0.95, pen: 2,
    pose: {
      hipP: [0.15, -0.17, -0.41], hipR: [0, 0.06, 0], adsZ: -0.19,
      sprP: [0.13, -0.19, -0.37], sprR: [-0.2, 0.58, 0.3],
      kick: 0.03, kickRot: 0.06, flashSize: 1, reload: 0, magDrop: 0.26, shell: 1, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0.9, blast: 1.5, blastHz: 1150, blastS: 0.032, punch: 1.1, punchHi: 170, punchLo: 48, punchS: 0.06,
      mech: 0.2, mechAt: 0.045, mechHz: 3300, tail: 1.1, tailS: 0.17, drive: 2.2, level: 0.95, reload: RIFLE_RELOAD,
    },
    finishes: [{ name: 'Slate', colors: {} }],
  },
  {
    key: 'pistol', name: 'Ember', cls: 'sidearm', slot: 1, price: 0,
    blurb: 'Free sidearm. Accurate first shot, quick to draw.',
    stats: {
      ...base, name: 'Ember', auto: false, rpm: 400, mag: 12, reserve: 36, reloadMs: 1500, equipMs: 450,
      damage: 26, headMult: 3, baseSpread: 0.25, moveSpread: 1.2, airSpread: 3.5, bloomPerShot: 0.35, bloomMax: 2,
      bloomRecovery: 7, adsSpreadMult: 0.7, adsRecoilMult: 0.85, recoilScale: 1, recoilRecovery: 9, patternResetMs: 300,
      falloffStart: 12, falloffEnd: 32, falloffMin: 0.65, zoom: 1.15,
    },
    pattern: [0.9, 0.0, 1.0, 0.12, 1.0, -0.14, 1.1, 0.1, 1.0, -0.1, 1.1, 0.12, 1.0, -0.12, 1.1, 0.1],
    mobility: 1.05, pen: 0,
    pose: {
      hipP: [0.12, -0.14, -0.4], hipR: [0, 0.08, 0], adsZ: -0.36,
      sprP: [0.09, -0.21, -0.28], sprR: [-0.45, 0.25, 0.15],
      kick: 0.034, kickRot: 0.13, flashSize: 0.7, reload: 1, magDrop: 0.18, shell: 0.8, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.3, blastHz: 1700, blastS: 0.022, punch: 0.7, punchHi: 230, punchLo: 80, punchS: 0.04,
      mech: 0.28, mechAt: 0.03, mechHz: 4100, tail: 0.8, tailS: 0.12, drive: 2, level: 0.85, reload: PISTOL_RELOAD,
    },
    finishes: [{ name: 'Forge', colors: { paintA: 0x2b3038, paintB: 0xa98f69, glow: 0xff8a3d, accent: 0xc8a052 } }],
  },
  {
    key: 'smg', name: 'Hornet', cls: 'smg', slot: 0, price: 1600,
    blurb: 'Steady all-round SMG. Forgiving on the move.',
    stats: {
      ...base, name: 'Hornet', auto: true, rpm: 820, mag: 30, reserve: 90, reloadMs: 1900, equipMs: 500,
      damage: 26, headMult: 2.75, baseSpread: 0.35, moveSpread: 0.6, airSpread: 3, bloomPerShot: 0.1, bloomMax: 1.6,
      bloomRecovery: 7, adsSpreadMult: 0.75, adsRecoilMult: 0.8, recoilScale: 0.6, recoilRecovery: 8, patternResetMs: 300,
      falloffStart: 12, falloffEnd: 30, falloffMin: 0.7, zoom: 1.15,
    },
    pattern: [
      0.22, 0.00, 0.28, 0.04, 0.32, -0.04, 0.34, 0.08, 0.30, -0.10, 0.24, 0.16, 0.18, 0.20, 0.12, -0.16,
      0.10, -0.24, 0.08, 0.22, 0.08, 0.26, 0.08, -0.20, 0.08, -0.26, 0.08, 0.20, 0.08, 0.24, 0.08, -0.22,
    ],
    mobility: 1.03, pen: 1,
    pose: {
      hipP: [0.14, -0.165, -0.36], hipR: [0, 0.07, 0], adsZ: -0.25,
      sprP: [0.12, -0.19, -0.33], sprR: [-0.22, 0.55, 0.3],
      kick: 0.02, kickRot: 0.04, flashSize: 0.8, reload: 0, magDrop: 0.24, shell: 0.85, shellColor: 0xd9a640, ejectAt: 0,
    },
    sound: {
      crack: 0, blast: 1.4, blastHz: 1500, blastS: 0.02, punch: 0.7, punchHi: 200, punchLo: 70, punchS: 0.04,
      mech: 0.24, mechAt: 0.028, mechHz: 3800, tail: 0.8, tailS: 0.11, drive: 2.4, level: 0.8, reload: RIFLE_RELOAD,
    },
    finishes: [{ name: 'Moss', colors: { paintA: 0x5a654d, paintB: 0x2a2e35, accent: 0x8a7a56 } }],
  },
  {
    key: 'shotgun', name: 'Bulwark', cls: 'shotgun', slot: 0, price: 1800,
    blurb: 'Pump action. Ten pellets, deadly in rooms.',
    stats: {
      ...base, name: 'Bulwark', auto: false, rpm: 68, mag: 6, reserve: 24, reloadMs: 2600, equipMs: 700,
      damage: 17, headMult: 2, baseSpread: 3.0, moveSpread: 0.6, airSpread: 1.5, bloomPerShot: 0.4, bloomMax: 0.8,
      bloomRecovery: 2, adsSpreadMult: 0.85, adsRecoilMult: 0.9, recoilScale: 1, recoilRecovery: 5, patternResetMs: 900,
      falloffStart: 6, falloffEnd: 16, falloffMin: 0.35, pellets: 10, zoom: 1.1,
    },
    pattern: [3.2, 0.2, 3.2, -0.3, 3.2, 0.3, 3.2, -0.2, 3.2, 0.25, 3.2, -0.25, 3.2, 0.2, 3.2, -0.2],
    mobility: 0.97, pen: 0,
    pose: {
      hipP: [0.15, -0.16, -0.43], hipR: [0, 0.06, 0], adsZ: -0.34, adsDy: -0.02,
      sprP: [0.13, -0.19, -0.38], sprR: [-0.22, 0.6, 0.3],
      kick: 0.055, kickRot: 0.16, flashSize: 1.5, reload: 2, magDrop: 0, shell: 1.7, shellColor: 0xd94a3c, ejectAt: 0.3,
    },
    sound: {
      crack: 0, blast: 1.9, blastHz: 700, blastS: 0.05, punch: 1.7, punchHi: 120, punchLo: 36, punchS: 0.1,
      mech: 0.35, mechAt: 0.32, mechHz: 2400, tail: 1.4, tailS: 0.25, drive: 2.6, level: 1,
      reload: [[0.08, 'shellIn'], [0.24, 'shellIn'], [0.4, 'shellIn'], [0.56, 'shellIn'], [0.72, 'pumpBack'], [0.8, 'pumpFwd']],
    },
    finishes: [{ name: 'Oxblood', colors: { paintA: 0x3b414b, paintB: 0xa63c31, wood: 0x9a5f3b } }],
  },
  {
    key: 'sniper', name: 'Longshot', cls: 'sniper', slot: 0, price: 4600,
    blurb: 'Bolt action. One body shot kills.',
    stats: {
      ...base, name: 'Longshot', auto: false, rpm: 42, mag: 5, reserve: 10, reloadMs: 3600, equipMs: 900,
      damage: 150, headMult: 1.7, baseSpread: 4, moveSpread: 6, airSpread: 10, bloomPerShot: 0, bloomMax: 0,
      bloomRecovery: 10, adsSpreadMult: 0.005, adsRecoilMult: 1, recoilScale: 1, recoilRecovery: 4, patternResetMs: 1400,
      falloffStart: 200, falloffEnd: 250, falloffMin: 1, zoom: 3.2,
    },
    pattern: [4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2, 4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2],
    mobility: 0.88, pen: 3,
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
    finishes: [{ name: 'Midnight', colors: { paintA: 0x34445a, paintB: 0xb9a888, polymer: 0x273241 } }],
  },
];

export const GUN_IDS: Record<string, number> = Object.fromEntries(CATALOG.map((g, i) => [g.key, i]));

export function gunSpec(id: number): GunSpec { return CATALOG[id] ?? CATALOG[0]; }
