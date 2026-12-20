import type { HudItem } from '../config/tuning';

/**
 * Control layouts. x and y are the centre as a fraction of the safe area
 * (0,0 top-left), size is the diameter in centimetres on the physical screen.
 * Measured against an iPhone 15 in landscape: the safe area is about 12.2 x 6.2 cm.
 */
type Items = Record<string, HudItem>;
const it = (x: number, y: number, size: number, visible = true, opacity = 1): HudItem => ({ x, y, size, visible, opacity });

/** Left thumb moves, right thumb looks, fires, aims and jumps. Simplest to learn. */
const twoThumb: Items = {
  joystick: it(0.15, 0.70, 2.0),
  fire:     it(0.86, 0.68, 1.6),
  fireLeft: it(0.10, 0.25, 1.3, false),
  ads:      it(0.73, 0.88, 1.1),
  jump:     it(0.94, 0.40, 1.1),
  crouch:   it(0.95, 0.92, 0.95),
  reload:   it(0.70, 0.56, 0.85),
  swap:     it(0.50, 0.90, 0.9),
  ability:  it(0.61, 0.90, 0.9),
  walk:     it(0.31, 0.90, 0.8),
  leanL:    it(0.07, 0.38, 0.8),
  leanR:    it(0.21, 0.38, 0.8),
  settings: it(0.97, 0.06, 0.75),
  debug:    it(0.03, 0.06, 0.75),
};

/** Claw: right index finger takes jump and crouch on the top-right, left index can fire. */
const threeFinger: Items = {
  ...twoThumb,
  fireLeft: it(0.10, 0.25, 1.3, true),
  jump:     it(0.88, 0.20, 1.05),
  crouch:   it(0.96, 0.36, 0.95),
  ads:      it(0.73, 0.88, 1.1),
  leanL:    it(0.06, 0.47, 0.8),
  leanR:    it(0.21, 0.47, 0.8),
};

/**
 * Four fingers, built for full gyro: left index fires top-left, right index scopes
 * top-right, both thumbs keep moving and looking. Right fire stays for drag-to-aim.
 */
const fourFinger: Items = {
  joystick: it(0.15, 0.70, 2.0),
  fire:     it(0.87, 0.74, 1.5),
  fireLeft: it(0.10, 0.25, 1.35, true),
  ads:      it(0.86, 0.20, 1.15),
  jump:     it(0.95, 0.47, 1.05),
  crouch:   it(0.73, 0.90, 0.95),
  reload:   it(0.70, 0.58, 0.85),
  swap:     it(0.50, 0.90, 0.9),
  ability:  it(0.61, 0.90, 0.9),
  walk:     it(0.31, 0.90, 0.8),
  leanL:    it(0.06, 0.47, 0.8),
  leanR:    it(0.21, 0.47, 0.8),
  settings: it(0.97, 0.06, 0.75),
  debug:    it(0.03, 0.06, 0.75),
};

export interface Preset { id: string; name: string; items: Items; }
export const PRESETS: Preset[] = [
  { id: '4f', name: '4-finger (gyro)', items: fourFinger },
  { id: '3f', name: '3-finger claw', items: threeFinger },
  { id: '2t', name: '2-thumb', items: twoThumb },
];

/** Every control the editor knows about, in the order the inspector lists them. */
export const CONTROL_IDS = Object.keys(fourFinger);

export const CONTROL_NAMES: Record<string, string> = {
  joystick: 'Movement joystick', fire: 'Fire (right)', fireLeft: 'Fire (left)', ads: 'Aim / scope',
  jump: 'Jump', crouch: 'Crouch', reload: 'Reload', swap: 'Switch weapon', ability: 'Ability (smoke)',
  walk: 'Walk toggle', leanL: 'Peek left', leanR: 'Peek right', settings: 'Settings', debug: 'Debug overlay',
};

export const CONTROL_LABELS: Record<string, string> = {
  joystick: 'MOVE', fire: 'FIRE', fireLeft: 'FIRE', ads: 'AIM', jump: 'JUMP', crouch: 'CROUCH',
  reload: 'RELOAD', swap: 'SWAP', ability: 'SMOKE', walk: 'WALK', leanL: 'PEEK', leanR: 'PEEK', settings: '⚙', debug: 'ƒ',
};

/** Controls whose feature arrives in a later milestone: placed in the editor, hidden in play. */
export const COMING_SOON = new Set<string>();

/** Size limits in cm. */
export const sizeRange = (id: string): [number, number] => id === 'joystick' ? [1.6, 5] : [0.5, 3.5];
