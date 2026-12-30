/**
 * How every gun reloads: one piece of choreography a gun, played by render/reloadPlay.ts and
 * heard through audio/audio.ts. Plain data, no three.js.
 *
 * Time runs 0 to 1 over the gun's own reload time. Places are metres and turns are degrees
 * (pitch, yaw, roll), in the gun's space: x to its right, y up, -z toward the muzzle. A track is a list of keys;
 * a key comes to rest, unless it is passed through (f: 1) or run into, still speeding up (f: 2: a magazine
 * hitting home, a bolt slamming shut).
 */
import type { ReloadSfx } from './catalog';
import { BULWARK_SHELLS, shellsMs } from './shells';

export type V3 = [number, number, number];
/** what a place is measured from: the gun, the eye, the left hand, or a moving part by name; rest: a hand's own grip on the gun */
export type Space = 'gun' | 'cam' | 'left' | 'rest' | string;
export interface GunKey { t: number; p?: V3; r?: V3; f?: 1 | 2 }
export interface Key extends GunKey {
  on?: Space;
  /** not there from this key to the next */
  hide?: boolean;
  /** let go here: its push (m/s) and spin (rad/s) as the eye sees them; it falls until it is out of sight */
  fall?: [number, number, number, number, number, number];
}
export interface HandKey extends Key {
  /** a pose from render/handPose.ts; with hold, how far the fingers may shut */
  hand?: string;
  /** shut the fingers on these boxes */
  hold?: string[];
  /** the pose they shut from */
  from?: string;
  /** the boxes lie in the hand's own space, not the key's: loose things it carries */
  inHand?: boolean;
  /** its own grip on the gun, but riding on the part named by `on` (a pump) */
  home?: boolean;
  /** on its way: the hand lies straight on its forearm (render/forearm.ts), turned this many degrees about it (0: thumb up, -90: palm down); r is not used */
  roll?: number;
}
/** something carried or let go; mid: the point it tumbles about */
export interface Loose { what: string; keys: Key[]; mid?: V3 }
/** something that happens at a moment: a sound, a knock on the gun (back m/s, muzzle up, yaw and roll rad/s, rise) or both */
export interface Beat { t: number; sfx?: ReloadSfx; vol?: number; knock?: [number, number, number, number, number] }
export interface Reload {
  gun: GunKey[];
  left: HandKey[];
  right?: HandKey[];
  /** how far the trigger arm's elbow is swung out of the way, in front of the eye (m) */
  elbow?: { t: number; p?: V3; f?: 1 | 2 }[];
  parts: Record<string, Key[]>;
  pivots?: Record<string, V3>;
  /** a part that rides on another */
  under?: Record<string, string>;
  boxes: Record<string, { c: V3; h: V3; r?: V3 }>;
  loose?: Loose[];
  beats: Beat[];
}

// ------------------------------------------------------------------ building blocks

/** a magazine as it sits: a point in its middle where the hand takes it, its rake (degrees), its width, depth and how much of it the fingers can meet */
interface Mag { at: V3; rake: number; w: number; d: number; len: number }
const rad = Math.PI / 180;
/** the left hand round a magazine: palm on its left side, fingers across its front; dy up it */
const onMag = (m: Mag, dy = 0, r: V3 = [0, 0, 0]): { p: V3; r: V3 } => {
  const a = m.rake * rad, fz = -m.d / 2 + .0385, y = .0135 + dy;
  return { p: [m.at[0] - m.w / 2 + .0246, m.at[1] + y * Math.cos(a) - fz * Math.sin(a), m.at[2] + y * Math.sin(a) + fz * Math.cos(a)], r: [m.rake + r[0], r[1], r[2]] };
};
const magBox = (m: Mag): { c: V3; h: V3; r: V3 } => ({ c: m.at, h: [m.w / 2, m.len / 2, m.d / 2], r: [m.rake, 0, 0] });
/** a hand's place that puts a point of it (in its own space) on a point of the gun, pitched up by a */
const setTo = (hand: V3, to: V3, a: number): { p: V3; r: V3 } => { const c = Math.cos(a * rad), s = Math.sin(a * rad); return { p: [to[0] - hand[0], to[1] - (hand[1] * c - hand[2] * s), to[2] - (hand[1] * s + hand[2] * c)], r: [a, 0, 0] }; };
/** the same, and then turned about the barrel's line by b */
const turnedTo = (hand: V3, to: V3, a: number, b: number): { p: V3; r: V3 } => {
  const c = Math.cos(a * rad), s = Math.sin(a * rad), C = Math.cos(b * rad), S = Math.sin(b * rad), y = hand[1] * c - hand[2] * s, z = hand[1] * s + hand[2] * c;
  return { p: [to[0] - (hand[0] * C - y * S), to[1] - (hand[0] * S + y * C), to[2] - z], r: [Math.asin(C * s) / rad, Math.atan2(S * s, c) / rad, Math.atan2(S, C * c) / rad] };
};
/** the left hand on the back of a slide or a cover: palm on its left side, fingers up and over; z along it, its top, half its width */
const overTop = (z: number, top: number, half: number, a = 66): { p: V3; r: V3 } => setTo([-.0246, -.0135, -.029], [-half, top, z], a);
/** let go here: the same place on the gun, after the part under it was drawn back by d */
const drawn = <T extends { p: V3 }>(k: T, d: number): T => ({ ...k, p: [k.p[0], k.p[1], k.p[2] + d] });
/** the middle of a shell at the fingertips, in the hand's own space */
const SHELL: V3 = [-.004, -.010, -.094];
/** a shotgun shell's back end, pinched between the thumb and the first two fingers, its nose sticking out past them */
const PINCH: V3 = [-.006, .014, -.092];
/** a shut fist against the gun's left side, the back of the hand up: it hits with the side of the first knuckle */
const knock = (x: number, y: number, z: number, a = 24, roll = -42): { p: V3; r: V3; hand: string } => {
  const c = Math.cos(roll * rad), n = Math.sin(roll * rad), h: V3 = [-.018, .0245, -.034];
  return { ...setTo([h[0] * c - h[1] * n, h[0] * n + h[1] * c, h[2]], [x, y, z], a), r: [a, 0, roll], hand: 'fist' };
};

// ------------------------------------------------------------------ rifles

/** Tempest: rolled onto its right side, the spent magazine pulled away, a fresh one driven home, then a palm on the bolt catch. */
function tempest(empty: boolean): Reload {
  const m: Mag = { at: [0, -.135, -.093], rake: 13, w: .027, d: .058, len: .14 };
  const hold = { on: 'mag', ...onMag(m), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .15, p: [-.055, .095, -.02], r: [12, 12, -38], f: 1 }, { t: .28, p: [-.065, .105, -.015], r: [15, 16, -46] }, { t: .52, p: [-.06, .09, -.01], r: [11, 14, -42], f: 1 }, { t: .6, p: [-.055, .108, -.02], r: [15, 14, -40] },
      ...(empty ? [{ t: .7, p: [-.05, .09, -.0], r: [7, 9, -26] as V3 }, { t: .77, p: [-.043, .083, .002], r: [6, 6, -19] as V3 }] as GunKey[] : [{ t: .69, p: [-.05, .085, -.01], r: [10, 12, -34], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .16, ...hold }, { t: .62, ...hold },
      ...(empty ? [{ t: 0.695, ...knock(-0.099, -0.016, 0.016, 24) }, { t: 0.750, ...knock(-0.044, 0.004, 0.006, 24), f: 2 }, { t: 0.780, ...knock(-0.056, 0.000, 0.006, 24) }] as HandKey[] : [{ t: .7, ...hold }] as HandKey[]), { t: .95, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .18 }, { t: .25, p: [-.005, -.10, -.02], r: [4, 0, -4], f: 1 }, { t: .36, on: 'cam', p: [-.17, -.34, -.3], r: [20, 20, -40], f: 1 }, { t: .44, on: 'cam', p: [-.13, -.32, -.34], r: [20, 10, -40], f: 1 }, { t: .53, p: [-.006, -.062, -.014], r: [-8, 0, 0], f: 1 }, { t: .6, f: 2 }, ...(empty ? [] : [{ t: .64 }, { t: .67, p: [0, -.0025, 0] }, { t: .7 }] as Key[]), { t: 1 }],
      action: empty ? [{ t: 0, p: [0, 0, .044] }, { t: .75, p: [0, 0, .044] }, { t: .765, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.05, -.08] }, boxes: { mag: magBox(m) },
    beats: [{ t: .185, sfx: 'magOut', knock: [0, -.5, .2, -.4, 0] }, { t: .595, sfx: 'magIn', knock: [-.1, 1.2, 0, .8, .35] }, ...(empty ? [{ t: .75, sfx: 'boltFwd', knock: [-.25, -.5, .8, -1.2, 0] }] as Beat[] : [{ t: .665, sfx: 'tap', vol: .5 }] as Beat[])],
  };
}

/** Quill: a bullpup, so it goes out and up to bring its magazine, behind the grip, in front of the eye, and the trigger arm swings out behind the gun to leave the way to it open. The hand takes the spent one, draws it out, and brings the next. */
function quill(empty: boolean): Reload {
  const m: Mag = { at: [0, -.118, .056], rake: 11, w: .029, d: .060, len: .11 }, hold = { on: 'mag', ...onMag(m, -.012), hold: ['mag'] };
  // round the outside of the trigger hand, on the way to the magazine and back
  const past = { p: [-.115, -.10, -.09] as V3, roll: -20, hand: 'loose' };
  return {
    gun: [{ t: 0 }, { t: .13, p: [-.075, .115, -.13], r: [16, 20, -30], f: 1 }, { t: .22, p: [-.09, .135, -.15], r: [19, 25, -42] }, { t: .47, p: [-.085, .125, -.145], r: [16, 23, -39], f: 1 }, { t: .56, p: [-.08, .145, -.15], r: [21, 23, -39] }, { t: .70, p: [-.06, .09, -.09], r: [6, 10, -8], f: 1 }, { t: .8, p: [-.05, .07, -.06], r: [3, 6, -2] }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .085, ...past, f: 1 }, { t: .18, ...hold }, { t: .585, ...hold },
      ...(empty ? [{ t: .64, ...past, f: 1 }, { t: .705, ...knock(-.099, .0, -.105, 24, -60) }, { t: .755, ...knock(-.044, .016, -.115, 24, -60), f: 2 }, { t: .785, ...knock(-.056, .012, -.115, 24, -60) }] : [{ t: .69, ...past, f: 1 }]) as HandKey[], { t: empty ? .95 : .83, on: 'rest' }, { t: 1, on: 'rest' }],
    elbow: [{ t: 0 }, { t: .14, p: [.30, .22, -.04] }, { t: .60, p: [.30, .22, -.04] }, { t: .80 }, { t: 1 }],
    parts: {
      mag: [{ t: 0 }, { t: .20 }, { t: .27, p: [-.004, -.10, .02], r: [-4, 0, -4], f: 1 }, { t: .355, on: 'cam', p: [-.19, -.33, -.35], r: [14, 20, -44], f: 1 }, { t: .395, on: 'cam', p: [-.17, -.31, -.37], r: [14, 22, -42], f: 1 }, { t: .495, p: [-.004, -.062, .012], r: [4, 0, -3], f: 1 }, { t: .56, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0, p: [0, 0, .035] }, { t: .755, p: [0, 0, .035] }, { t: .77, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.045, .065] }, boxes: { mag: magBox(m) },
    beats: [{ t: .2, sfx: 'magOut', knock: [0, -.5, .2, -.4, 0] }, { t: .555, sfx: 'magIn', knock: [-.1, 1.1, .3, .8, .4] }, ...(empty ? [{ t: .755, sfx: 'boltFwd', knock: [0, -1.4, 0, .6, -.5] }] as Beat[] : [])],
  };
}

/** Saber: rocked. The magazine swings out about its front lip, the new one hooks in and swings home; then a hand over the top hauls the handle. */
function saber(empty: boolean): Reload {
  const m: Mag = { at: [0, -.125, -.096], rake: 19, w: .028, d: .062, len: .14 };
  const hold = { on: 'mag', ...onMag(m), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .14, p: [-.05, .10, -.03], r: [14, 14, -34], f: 1 }, { t: .25, p: [-.06, .112, -.03], r: [18, 18, -42] }, { t: .46, p: [-.06, .10, -.03], r: [13, 18, -40], f: 1 }, { t: .57, p: [-.05, .115, -.035], r: [18, 15, -34] },
      ...(empty ? [{ t: .68, p: [-.085, .098, -.065], r: [9, 13, 26] }, { t: .765, p: [-.078, .092, -.03], r: [14, 11, 31] }, { t: .81, p: [-.078, .092, -.062], r: [6, 11, 20] }] as GunKey[] : [{ t: .7, p: [-.045, .08, -.02], r: [9, 10, -22], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .155, ...hold }, { t: .59, ...hold }, { t: .77, on: 'rest' }, { t: 1, on: 'rest' }],
    right: empty ? [{ t: 0, on: 'rest' }, { t: .615, on: 'rest' }, { t: .705, on: 'action', ...onKnob(.036, .006, -.074, 60, 20, .020) }, { t: .765, on: 'action', ...onKnob(.036, .006, -.074, 60, 20, .020) }, { t: .784, ...drawn(onKnob(.040, .004, -.074, 60, 20, .020), .070), hand: 'loose' }, { t: .91, on: 'rest' }, { t: 1, on: 'rest' }] : undefined,
    parts: {
      mag: [{ t: 0 }, { t: .17 }, { t: .21, r: [-24, 0, 0] }, { t: .26, p: [-.005, -.07, -.05], r: [-30, 0, 0], f: 1 }, { t: .36, on: 'cam', p: [-.18, -.34, -.32], r: [0, 20, -40], f: 1 }, { t: .42, on: 'cam', p: [-.14, -.31, -.38], r: [0, 10, -40], f: 1 }, { t: .505, p: [0, -.006, -.004], r: [-30, 0, 0] }, { t: .575, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0 }, { t: .705 }, { t: .765, p: [0, 0, .068] }, { t: .785, p: [0, 0, .068] }, { t: .80, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.044, -.112] }, boxes: { mag: magBox(m) },
    beats: [{ t: .175, sfx: 'magOut', knock: [0, -.6, .3, -.5, 0] }, { t: .5, sfx: 'tap', vol: .5 }, { t: .572, sfx: 'magIn', knock: [-.1, 1.5, 0, 1, .3] }, ...(empty ? [{ t: .725, sfx: 'boltBack' }, { t: .797, sfx: 'boltFwd', knock: [-.3, -.8, 0, -1, 0] }] as Beat[] : [])],
  };
}

/** Verdict: a marksman's rifle, unhurried. The magazine is set in the mouth, pushed, then sent home with the heel of the hand. */
function verdict(empty: boolean): Reload {
  const m: Mag = { at: [0, -.115, -.091], rake: 6, w: .0275, d: .070, len: .1 };
  const hold = { on: 'mag', ...onMag(m, -.016), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .16, p: [-.05, .10, -.03], r: [8, 10, -30], f: 1 }, { t: .28, p: [-.06, .108, -.03], r: [10, 14, -36] }, { t: .5, p: [-.055, .10, -.03], r: [8, 12, -34] }, { t: .565, p: [-.055, .092, -.03], r: [6, 12, -36] }, { t: .62, p: [-.05, .118, -.035], r: [13, 11, -32] },
      ...(empty ? [{ t: .73, p: [-.05, .09, -.01], r: [7, 9, -24] }, { t: .8, p: [-.043, .083, 0], r: [6, 6, -18] }] as GunKey[] : [{ t: .74, p: [-.04, .08, -.015], r: [6, 6, -16], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .175, ...hold }, { t: .64, ...hold },
      ...(empty ? [{ t: 0.725, ...knock(-0.099, -0.016, 0.016, 24) }, { t: 0.780, ...knock(-0.044, 0.004, 0.006, 24), f: 2 }, { t: 0.810, ...knock(-0.056, 0.000, 0.006, 24) }] as HandKey[] : []), { t: .95, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .2 }, { t: .27, p: [-.004, -.09, -.012], f: 1 }, { t: .37, on: 'cam', p: [-.17, -.33, -.32], r: [16, 16, -34], f: 1 }, { t: .42, on: 'cam', p: [-.14, -.31, -.36], r: [16, 10, -34], f: 1 }, { t: .505, p: [0, -.014, -.002], r: [-2, 0, 0] }, { t: .595, p: [0, -.014, -.002], r: [-2, 0, 0] }, { t: .615, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0, p: [0, 0, .046] }, { t: .78, p: [0, 0, .046] }, { t: .795, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.05, -.086] }, boxes: { mag: magBox(m) },
    beats: [{ t: .2, sfx: 'magOut', knock: [0, -.4, .2, -.3, 0] }, { t: .5, sfx: 'tap', vol: .45 }, { t: .612, sfx: 'magIn', knock: [-.1, 1.7, 0, .8, .7] }, ...(empty ? [{ t: .78, sfx: 'boltFwd', knock: [-.3, -.5, .8, -1.2, 0] }] as Beat[] : [])],
  };
}

// ------------------------------------------------------------------ close range

/** Hornet: the spent magazine is stripped and thrown aside in one move, the next slapped in; then the hand chops the tab on its left and the bolt flies home. */
function hornet(empty: boolean): Reload {
  const m: Mag = { at: [0, -.128, -.084], rake: 2.5, w: .0245, d: .040, len: .12 };
  const hold = { ...onMag(m, -.008), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .13, p: [-.05, .085, -.04], r: [10, 14, -26], f: 1 }, { t: .22, p: [-.06, .10, -.045], r: [14, 20, -48] }, { t: .47, p: [-.055, .085, -.04], r: [8, 16, -40], f: 1 }, { t: .54, p: [-.045, .105, -.05], r: [15, 15, -34] },
      ...(empty ? [{ t: .67, p: [-.04, .088, -.03], r: [8, 6, -22] }, { t: .745, p: [-.038, .066, -.03], r: [4, 4, -14] }, { t: .8, p: [-.035, .07, -.028], r: [5, 3, -14] }] as GunKey[] : [{ t: .68, p: [-.04, .07, -.025], r: [6, 6, -16], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .135, on: 'mag', ...hold }, { t: .215, on: 'mag', ...hold, f: 1 }, { t: .27, on: 'cam', p: [-.2, -.30, -.40], roll: -60, hand: 'fist', f: 1 }, { t: .34, on: 'mag2', ...hold }, { t: .57, on: 'mag2', ...hold },
      ...(empty ? [{ t: 0.665, ...knock(-0.099, 0.010, 0.020, 24) }, { t: 0.720, ...knock(-0.044, 0.03, 0.01, 24), f: 2 }, { t: 0.750, ...knock(-0.056, 0.026, 0.01, 24) }] as HandKey[] : []), { t: .95, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .15 }, { t: .215, p: [-.03, -.13, -.01], r: [0, 0, -14], fall: [-1.5, -.1, -.3, 2, 3, 9] }, { t: .5, hide: true }, { t: .58 }, { t: 1 }],
      mag2: [{ t: 0, hide: true }, { t: .335, on: 'cam', p: [-.155, -.335, -.375], r: [8, 20, -40] }, { t: .37, on: 'cam', p: [-.14, -.30, -.4], r: [10, 20, -40], f: 1 }, { t: .47, p: [-.006, -.064, .004], r: [5, 0, -3], f: 1 }, { t: .54, f: 2 }, { t: .58, hide: true }, { t: 1 }],
      handle: empty ? [{ t: 0, p: [0, 0, .062] }, { t: .715, p: [0, 0, .062] }, { t: .73, f: 2 }, { t: 1 }] : [{ t: 0 }],
      action: empty ? [{ t: 0, p: [0, 0, .045] }, { t: .715, p: [0, 0, .045] }, { t: .73, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.052, -.081], mag2: [0, -.052, -.081] }, boxes: { mag: magBox(m) },
    beats: [{ t: .15, sfx: 'magOut', knock: [0, -.6, .8, -1, 0] }, { t: .538, sfx: 'magIn', knock: [-.1, 1.5, 0, 1, .5] }, ...(empty ? [{ t: .714, sfx: 'boltFwd', knock: [-.3, -1.4, .6, .8, -.5] }] as Beat[] : [])],
  };
}

/** Rattler: the quickest. The hand rips the magazine out and throws it as the gun is snapped the other way, and the gun is swung back onto the fresh one so hard that the bolt goes home with it. */
function rattler(empty: boolean): Reload {
  const m: Mag = { at: [0, -.128, -.100], rake: 20, w: .0235, d: .041, len: .12 };
  const hold = { ...onMag(m), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .115, p: [-.045, .085, -.03], r: [12, 12, -34], f: 1 }, { t: .15, p: [-.05, .095, -.035], r: [13, 14, -38] }, { t: .225, p: [-.05, .115, -.045], r: [14, 24, 6] }, { t: .28, p: [-.055, .105, -.045], r: [10, 24, 2], f: 1 }, { t: .43, p: [-.07, .105, -.04], r: [14, 18, -46], f: 1 }, { t: .54, p: [-.07, .10, -.045], r: [10, 20, -50] }, { t: .62, p: [-.045, .112, -.06], r: [18, 10, -22] }, { t: .74, p: [-.04, .07, -.03], r: [2, 6, 10], f: 1 }, { t: .84, p: [-.02, .03, -.01], r: [2, 2, 4], f: 1 }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .13, on: 'mag', ...hold }, { t: .205, on: 'mag', ...hold, f: 1 }, { t: .27, on: 'cam', p: [-.18, -.30, -.40], roll: -60, hand: 'fist', f: 1 }, { t: .345, on: 'mag2', ...hold }, { t: .66, on: 'mag2', ...hold }, { t: .9, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .14 }, { t: .205, p: [-.03, -.13, -.02], r: [0, 0, -14], fall: [-1.6, -.2, -.3, 2, 3, 9] }, { t: .6, hide: true }, { t: .66 }, { t: 1 }],
      mag2: [{ t: 0, hide: true }, { t: .34, on: 'cam', p: [-.135, -.30, -.375], r: [9, 22, -42] }, { t: .37, on: 'cam', p: [-.12, -.25, -.4], r: [14, 24, -44], f: 1 }, { t: .54, p: [-.008, -.075, -.02], r: [-6, 0, -4], f: 1 }, { t: .615, f: 2 }, { t: .66, hide: true }, { t: 1 }],
      action: empty ? [{ t: 0, p: [0, 0, .042] }, { t: .625, p: [0, 0, .042] }, { t: .64, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.054, -.079], mag2: [0, -.054, -.079] }, boxes: { mag: magBox(m) },
    beats: [{ t: .14, sfx: 'magOut', knock: [0, -.4, -1, 2, 0] }, { t: .613, sfx: 'magIn', knock: [-.1, 1.8, 0, 1.6, .5] }, ...(empty ? [{ t: .638, sfx: 'boltFwd', knock: [-.3, -.6, 0, .8, 0] }] as Beat[] : [])],
  };
}

/** Brawler: a box of shells with weight to it. The gun sags as it takes it, and the trigger hand comes round for the knob on its right. */
function brawler(empty: boolean): Reload {
  const m: Mag = { at: [0, -.112, -.084], rake: 5, w: .040, d: .080, len: .09 };
  const hold = { on: 'mag', ...onMag(m, -.015), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .16, p: [-.055, .10, -.035], r: [10, 12, -30], f: 1 }, { t: .28, p: [-.065, .115, -.035], r: [15, 17, -40] }, { t: .5, p: [-.06, .10, -.03], r: [12, 16, -38], f: 1 }, { t: .585, p: [-.055, .125, -.045], r: [18, 14, -34] }, { t: .64, p: [-.055, .092, -.03], r: [8, 12, -30], f: 1 },
      ...(empty ? [{ t: .71, p: [-.075, .085, -.055], r: [2, 10, 24] }, { t: .79, p: [-.07, .08, -.025], r: [7, 9, 28] }, { t: .84, p: [-.066, .08, -.05], r: [0, 8, 18] }] as GunKey[] : [{ t: .74, p: [-.045, .075, -.02], r: [6, 8, -18], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .175, ...hold }, { t: .62, ...hold }, { t: .79, on: 'rest' }, { t: 1, on: 'rest' }],
    right: empty ? [{ t: 0, on: 'rest' }, { t: .65, on: 'rest' }, { t: .735, on: 'action', ...onKnob(.038, .0135, -.022, 60, 20, .020) }, { t: .785, on: 'action', ...onKnob(.038, .0135, -.022, 60, 20, .020) }, { t: .804, ...drawn(onKnob(.042, .0115, -.022, 60, 20, .020), .058), hand: 'loose' }, { t: .92, on: 'rest' }, { t: 1, on: 'rest' }] : undefined,
    parts: {
      mag: [{ t: 0 }, { t: .2 }, { t: .275, p: [-.006, -.095, -.006], f: 1 }, { t: .38, on: 'cam', p: [-.18, -.34, -.32], r: [14, 16, -34], f: 1 }, { t: .44, on: 'cam', p: [-.14, -.30, -.36], r: [16, 14, -36], f: 1 }, { t: .52, p: [-.006, -.05, -.006], r: [-5, 0, -2], f: 1 }, { t: .585, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0 }, { t: .735 }, { t: .785, p: [0, 0, .056] }, { t: .805, p: [0, 0, .056] }, { t: .82, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.05, -.08] }, boxes: { mag: magBox(m) },
    beats: [{ t: .2, sfx: 'magOut', knock: [0, -.8, .2, -.4, .3] }, { t: .583, sfx: 'magIn', knock: [-.2, 2, 0, 1, .8] }, ...(empty ? [{ t: .75, sfx: 'boltBack' }, { t: .817, sfx: 'boltFwd', knock: [-.4, -1, 0, -1, 0] }] as Beat[] : [])],
  };
}

// ------------------------------------------------------------------ sidearms

/** a pistol's magazine: held low, so the fingers clear the grip it goes into */
const inGrip = (w: number, d: number, down: number): Mag => ({ at: [0, -.010 - .9689 * down, .022 + .2474 * down], rake: -14.3, w, d, len: .05 });

/** Ember: tipped up, the magazine is stripped out of the grip and let fall, the next goes in from below and the slide is let go. */
function ember(empty: boolean): Reload {
  const m = inGrip(.0225, .034, .088), hold = { ...onMag(m, -.014), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .115, p: [-.045, .085, -.04], r: [20, 14, -24], f: 1 }, { t: .24, p: [-.055, .12, -.05], r: [24, 20, -36] }, { t: .5, p: [-.055, .115, -.05], r: [20, 18, -34], f: 1 }, { t: .58, p: [-.05, .135, -.06], r: [28, 16, -30] },
      ...(empty ? [{ t: .7, p: [-.045, .06, -.02], r: [12, 8, -10] }, { t: .775, p: [-.04, .055, -.02], r: [10, 6, -8] }] as GunKey[] : [{ t: .7, p: [-.04, .05, -.02], r: [12, 8, -12], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .155, on: 'mag', ...hold }, { t: .24, on: 'mag', ...hold, f: 1 }, { t: .295, on: 'cam', p: [-.15, -.30, -.38], roll: -60, hand: 'fist', f: 1 }, { t: .35, on: 'mag2', ...hold }, { t: .545, on: 'mag2', ...hold }, { t: .56, on: 'mag2', ...hold }, { t: .77, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .16 }, { t: .24, p: [-.008, -.13, .034], fall: [-.5, -.9, .1, -1, 1, 3] }, { t: .5, hide: true }, { t: .6 }, { t: 1 }],
      mag2: [{ t: 0, hide: true }, { t: .30, on: 'cam', p: [-.13, -.30, -.38], r: [20, 10, -30] }, { t: .38, on: 'cam', p: [-.10, -.24, -.38], r: [24, 16, -32], f: 1 }, { t: .48, p: [-.002, -.105, .024], r: [-3, 0, 0], f: 1 }, { t: .545, p: [0, -.017, .0044] }, { t: .58, f: 2 }, { t: .6, hide: true }, { t: 1 }],
      action: empty ? [{ t: 0, p: [0, 0, .032] }, { t: .765, p: [0, 0, .032] }, { t: .78, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.014, .023], mag2: [0, -.014, .023] }, boxes: { mag: magBox(m) },
    beats: [{ t: .16, sfx: 'magOut', knock: [0, -.4, 0, -.3, 0] }, { t: .578, sfx: 'magIn', knock: [0, 1.6, .3, .8, .5] }, ...(empty ? [{ t: .765, sfx: 'slide', knock: [-.5, -1.2, 0, 0, 0] }] as Beat[] : [])],
  };
}

/** Needle: the long can points at the sky while the magazine is changed; then a hand over the top draws the slide. */
function needle(empty: boolean): Reload {
  const m = inGrip(.0220, .034, .088), hold = { on: 'mag', ...onMag(m, -.014), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .15, p: [-.055, .07, -.04], r: [28, 14, -24], f: 1 }, { t: .27, p: [-.065, .105, -.05], r: [36, 20, -34] }, { t: .5, p: [-.065, .10, -.05], r: [32, 18, -34], f: 1 }, { t: .57, p: [-.06, .117, -.06], r: [39, 16, -30] },
      ...(empty ? [{ t: .69, p: [-.065, .055, -.02], r: [12, 16, 10] }, { t: .765, p: [-.06, .052, .008], r: [15, 15, 12] }, { t: .81, p: [-.055, .052, -.02], r: [8, 12, 6] }] as GunKey[] : [{ t: .7, p: [-.045, .04, -.0], r: [18, 8, -10], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .165, ...hold }, { t: .59, ...hold },
      ...(empty ? [{ t: .7, on: 'action', ...overTop(.004, .0465, .0135), hand: 'clamp' }, { t: .752, on: 'action', ...overTop(.004, .0465, .0135), hand: 'clamp' }, { t: .776, ...drawn(overTop(.004, .0465, .0135), .036), hand: 'clamp' }] as HandKey[] : []), { t: .94, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .185 }, { t: .26, p: [-.004, -.10, .025], f: 1 }, { t: .36, on: 'cam', p: [-.14, -.32, -.32], r: [30, 16, -26], f: 1 }, { t: .42, on: 'cam', p: [-.12, -.29, -.34], r: [34, 14, -26], f: 1 }, { t: .5, p: [-.002, -.095, .022], r: [-3, 0, 0], f: 1 }, { t: .57, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0 }, { t: .705 }, { t: .755, p: [0, 0, .036] }, { t: .778, p: [0, 0, .036] }, { t: .792, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.014, .023] }, boxes: { mag: magBox(m) },
    beats: [{ t: .185, sfx: 'magOut', knock: [0, -.4, 0, -.3, 0] }, { t: .568, sfx: 'magIn', knock: [0, 1.4, .3, .8, .4] }, ...(empty ? [{ t: .72, sfx: 'boltBack', vol: .7 }, { t: .79, sfx: 'slide', knock: [-.5, -1.2, 0, 0, 0] }] as Beat[] : [])],
  };
}

/** Flicker: laid flat, its long magazine drawn out to the side and the next punched straight in. */
function flicker(empty: boolean): Reload {
  const m: Mag = { at: [0, -.142, .056], rake: -14.3, w: .0245, d: .036, len: .06 }, hold = { on: 'mag', ...onMag(m, -.006, [8, 0, 0]), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .13, p: [-.03, .08, -.04], r: [10, 10, -34], f: 1 }, { t: .22, p: [-.02, .105, -.05], r: [12, 13, -46] }, { t: .48, p: [-.02, .10, -.05], r: [10, 11, -44], f: 1 }, { t: .56, p: [-.005, .11, -.055], r: [14, 10, -42] },
      ...(empty ? [{ t: .67, p: [-.045, .075, -.03], r: [8, 10, -26] }, { t: .74, p: [-.04, .07, -.005], r: [13, 9, -24] }, { t: .79, p: [-.04, .07, -.035], r: [4, 8, -18] }] as GunKey[] : [{ t: .7, p: [-.03, .06, -.03], r: [8, 6, -28], f: 1 }] as GunKey[]), { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .155, ...hold }, { t: .58, ...hold },
      ...(empty ? [{ t: .69, on: 'action', ...overTop(.006, .053, .0155), hand: 'clamp' }, { t: .733, on: 'action', ...overTop(.006, .053, .0155), hand: 'clamp' }, { t: .756, ...drawn(overTop(.006, .053, .0155), .036), hand: 'clamp' }] as HandKey[] : []), { t: .935, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      mag: [{ t: 0 }, { t: .175 }, { t: .25, p: [0, -.13, .033], f: 1 }, { t: .35, on: 'cam', p: [-.22, -.32, -.36], r: [14, 14, -44], f: 1 }, { t: .41, on: 'cam', p: [-.18, -.29, -.38], r: [16, 12, -44], f: 1 }, { t: .49, p: [0, -.115, .028], r: [2, 0, 0], f: 1 }, { t: .56, f: 2 }, { t: 1 }],
      action: empty ? [{ t: 0 }, { t: .69 }, { t: .735, p: [0, 0, .036] }, { t: .757, p: [0, 0, .036] }, { t: .77, f: 2 }, { t: 1 }] : [{ t: 0 }],
    },
    pivots: { mag: [0, -.014, .023] }, boxes: { mag: magBox(m) },
    beats: [{ t: .175, sfx: 'magOut', knock: [0, 0, -.6, -.6, 0] }, { t: .558, sfx: 'magIn', knock: [0, .6, -1.4, .8, .4] }, ...(empty ? [{ t: .7, sfx: 'boltBack', vol: .7 }, { t: .768, sfx: 'slide', knock: [-.5, -1.2, 0, .6, 0] }] as Beat[] : [])],
  };
}

/** Bulwark: laid across the view with its loading port to the eye, and fed a shell at a time: each comes up at the fingertips, nose first, and is pushed into the tube. From empty, the pump is drawn back before the first and slammed shut after the last. Its times are the simulation's (shells.ts). */
function bulwark(empty: boolean, need?: number): Reload {
  const S = BULWARK_SHELLS, n = Math.max(1, need ?? 6), T = shellsMs(S, n, empty) / 1000, s = (sec: number): number => sec / T;
  const t0 = (S.first + (empty ? S.open : 0)) / 1000, each = S.each / 1000, home = S.home / 1000, t1 = t0 + n * each, A = 74;
  const left: HandKey[] = [{ t: 0, on: 'rest' }], loose: Loose[] = [], beats: Beat[] = [];
  // the hand that has a shell's back end at a place in the gun
  const hand = (y: number, z: number, x = 0): { p: V3; r: V3; hand: string } => ({ ...turnedTo(PINCH, [x, y, z], A, 38), hand: 'pinch' });
  const out = s(t0 - .01);
  if (empty) left.push({ t: s(.06), on: 'action', home: true }, { t: s(.23), on: 'action', home: true });
  // on its way back to the pump it passes under it
  const under = (z: number): { p: V3; r: V3; hand: string; f: 1 } => ({ p: [-.012, -.105, -.19 + z], r: [20, -20, 62], hand: 'open', f: 1 });
  const low = hand(-.135, .045, .085);
  left.push({ t: out, ...low, f: 1 });
  for (let i = 0; i < n; i++) {
    const at = (sec: number): number => s(t0 + i * each + sec);
    if (i) left.push({ t: at(0), ...low, f: 1 });
    left.push({ t: at(.17), ...hand(-.052, .002), f: 1 }, { t: at(home), ...hand(-.036, -.072), f: 2 });
    const inHand: Key = { t: 0, on: 'left', p: PINCH, r: [-A, 0, 0] };
    loose.push({ what: 'shell', keys: [{ ...inHand, t: Math.max(.001, at(0)) }, { ...inHand, t: at(.17) }, { t: at(home), p: [0, -.0205, -.098], f: 2 }, { t: at(home) + .001, hide: true }] });
    beats.push({ t: at(home) - .002, sfx: 'shellIn', knock: [0, .45, .1, .25, .15] });
  }
  const pose = { p: [-.092, .087, .055] as V3, r: [5, 46, -66] as V3 };
  const gun: GunKey[] = [{ t: 0 }, { t: s(t0 + .06), ...pose }, { t: s(t1 - .06), p: [pose.p[0], pose.p[1] + .004, pose.p[2]], r: [pose.r[0] + 1, pose.r[1], pose.r[2]] }];
  const action: Key[] = [{ t: 0 }];
  if (empty) {
    const shut = t1 + S.close / 1000;
    action.push({ t: s(.06) }, { t: s(.19), p: [0, 0, .075] }, { t: s(shut - .09), p: [0, 0, .075] }, { t: s(shut), f: 2 });
    left.push({ t: s(t1 + .04), ...under(.075) }, { t: s(shut - .09), on: 'action', home: true }, { t: s(shut), on: 'action', home: true });
    gun.push({ t: s(shut - .08), p: [-.05, .06, -.03], r: [4, 14, -18] }, { t: s(shut + .02), p: [-.04, .05, -.05], r: [2, 9, -12] });
    beats.unshift({ t: s(.12), sfx: 'pumpBack', knock: [.2, .5, 0, -.5, 0] }); beats.push({ t: s(shut - .01), sfx: 'pumpFwd', knock: [-.5, -.8, 0, .6, 0] });
  } else left.push({ t: s(t1 + .04), ...under(0) }, { t: s(t1 + .21), on: 'rest' });
  action.push({ t: 1 }); left.push({ t: 1, on: 'rest' }); gun.push({ t: 1 });
  return { gun, left, loose, beats, pivots: {}, boxes: {}, parts: { action } };
}

// ------------------------------------------------------------------ long range

/** the trigger hand shut round a knob on the gun's right; along: which finger has it (.018: the first, for a knob close to the gun) (the right hand's own space is mirrored, see handPose.ts) */
const onKnob = (x: number, y: number, z: number, roll = 0, a = 20, along = -.010): { p: V3; r: V3; hand: string } => {
  const q = setTo([0, along, -.034], [0, 0, 0], a), c = Math.cos(roll * rad), n = Math.sin(roll * rad), h = .010;
  return { p: [x + q.p[0] * c - q.p[1] * n - h * c, y + q.p[0] * n + q.p[1] * c - h * n, z + q.p[2]], r: [a, 0, roll], hand: 'fist' };
};
/** a bolt's knob, turned up about the bore and drawn back */
const knobAt = (x: number, y: number, z: number, up: number, back: number): [number, number, number] => { const a = up * rad, dy = y - .012; return [x * Math.cos(a) - dy * Math.sin(a), .012 + x * Math.sin(a) + dy * Math.cos(a), z + back]; };

/** Longshot: worked by hand from end to end. The bolt is lifted and drawn, the short box dropped from under it and pressed back, and the bolt run home. */
function longshot(): Reload {
  const K: [number, number, number] = [.060, -.0126, .1026], up = 63, back = .088, mag = { c: [0, -.064, -.0775] as V3, h: [.017, .037, .040] as V3 };
  const knob = (u: number, b: number, roll: number, f?: 1 | 2): HandKey => ({ t: 0, ...onKnob(...knobAt(...K, u, b), roll), f });
  const m: Mag = { at: [0, -.068, -.0775], rake: 0, w: .034, d: .080, len: .06 }, hold = { on: 'mag', ...onMag(m, -.014, [0, -14, 0]), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .07, p: [-.055, .06, -.05], r: [2, 10, 10], f: 1 }, { t: .12, p: [-.07, .075, -.06], r: [2, 14, 16] }, { t: .165, p: [-.07, .07, -.03], r: [5, 14, 20] }, { t: .23, p: [-.07, .09, -.05], r: [7, 14, -12], f: 1 }, { t: .3, p: [-.07, .125, -.06], r: [12, 16, -40] }, { t: .53, p: [-.07, .115, -.06], r: [9, 15, -38], f: 1 }, { t: .6, p: [-.065, .135, -.065], r: [13, 14, -34] }, { t: .71, p: [-.07, .08, -.04], r: [3, 13, 14] }, { t: .775, p: [-.065, .078, -.07], r: [0, 11, 12] }, { t: .825, p: [-.06, .07, -.06], r: [0, 9, 4] }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .19, on: 'rest' }, { t: .29, ...hold }, { t: .625, ...hold }, { t: .74, on: 'rest' }, { t: 1, on: 'rest' }],
    right: [{ t: 0, on: 'rest' }, { ...knob(0, 0, 45), t: .08 }, { ...knob(up, 0, 75), t: .115 }, { ...knob(up, back, 75), t: .165 }, { t: .27, on: 'rest' }, { t: .63, on: 'rest' }, { ...knob(up, back, 75), t: .725 }, { ...knob(up, 0, 75, 2), t: .765 }, { ...knob(0, 0, 45), t: .80 }, { t: .91, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      action: [{ t: 0 }, { t: .08 }, { t: .115, r: [0, 0, up] }, { t: .16, p: [0, 0, back], r: [0, 0, up] }, { t: .725, p: [0, 0, back], r: [0, 0, up] }, { t: .765, r: [0, 0, up], f: 2 }, { t: .80 }, { t: 1 }],
      mag: [{ t: 0 }, { t: .305 }, { t: .36, p: [-.004, -.08, .0], f: 1 }, { t: .43, on: 'cam', p: [-.16, -.36, -.34], r: [10, 16, -34], f: 1 }, { t: .47, on: 'cam', p: [-.14, -.34, -.36], r: [10, 12, -34], f: 1 }, { t: .54, p: [-.003, -.045, .004], r: [5, 0, 0], f: 1 }, { t: .6, f: 2 }, { t: 1 }],
    },
    pivots: { mag: [0, -.03, -.0775], action: [0, .012, 0] }, boxes: { mag },
    beats: [{ t: .085, sfx: 'tap', vol: .6 }, { t: .13, sfx: 'boltBack', knock: [.2, .6, 0, -.4, 0] }, { t: .31, sfx: 'magOut', knock: [0, -.5, 0, -.3, .2] }, { t: .597, sfx: 'magIn', knock: [0, 1.5, .2, .8, .7] }, { t: .765, sfx: 'boltFwd', knock: [-.4, -.7, 0, .4, 0] }, { t: .797, sfx: 'tap', vol: .6, knock: [0, 0, 0, 1, 0] }],
  };
}

/** Kestrel: the light one. The box is swapped first, carried in the crook of the fingers, then the bolt is thrown open and shut in one sweep. */
function kestrel(): Reload {
  const K: [number, number, number] = [.054, -.0126, .0846], up = 63, back = .070, mag = { c: [0, -.055, -.069] as V3, h: [.0145, .026, .036] as V3 };
  const knob = (u: number, b: number, roll: number, f?: 1 | 2): HandKey => ({ t: 0, ...onKnob(...knobAt(...K, u, b), roll), f });
  const m: Mag = { at: [0, -.058, -.069], rake: 0, w: .029, d: .072, len: .05 }, hold = { ...onMag(m, -.014, [0, -14, 0]), hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .12, p: [-.05, .10, -.06], r: [18, 12, -34], f: 1 }, { t: .22, p: [-.06, .13, -.065], r: [22, 18, -50] }, { t: .46, p: [-.06, .12, -.06], r: [16, 18, -46], f: 1 }, { t: .535, p: [-.05, .14, -.07], r: [21, 15, -40] }, { t: .655, p: [-.07, .075, -.06], r: [2, 12, 14] }, { t: .725, p: [-.07, .068, -.03], r: [7, 12, 20] }, { t: .775, p: [-.065, .072, -.075], r: [0, 10, 14] }, { t: .82, p: [-.055, .06, -.055], r: [0, 8, 2] }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .15, on: 'mag', ...hold }, { t: .21, on: 'mag', ...hold, f: 1 }, { t: .27, on: 'cam', p: [-.2, -.30, -.40], roll: -60, hand: 'fist', f: 1 }, { t: .35, on: 'mag2', ...hold }, { t: .56, on: 'mag2', ...hold }, { t: .7, on: 'rest' }, { t: 1, on: 'rest' }],
    right: [{ t: 0, on: 'rest' }, { t: .55, on: 'rest' }, { ...knob(0, 0, 45), t: .642 }, { ...knob(up, 0, 75), t: .672 }, { ...knob(up, back, 75), t: .715 }, { ...knob(up, back, 75), t: .725 }, { ...knob(up, 0, 75, 2), t: .765 }, { ...knob(0, 0, 45), t: .793 }, { t: .92, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      action: [{ t: 0 }, { t: .642 }, { t: .672, r: [0, 0, up] }, { t: .715, p: [0, 0, back], r: [0, 0, up] }, { t: .725, p: [0, 0, back], r: [0, 0, up] }, { t: .765, r: [0, 0, up], f: 2 }, { t: .793 }, { t: 1 }],
      mag: [{ t: 0 }, { t: .16 }, { t: .21, p: [-.02, -.085, .0], r: [0, 0, -10], fall: [-1.2, -.2, -.2, 1, 2, 7] }, { t: .5, hide: true }, { t: .58 }, { t: 1 }],
      mag2: [{ t: 0, hide: true }, { t: .28, on: 'cam', p: [-.17, -.35, -.36], r: [6, 20, -40] }, { t: .38, on: 'cam', p: [-.13, -.28, -.4], r: [14, 18, -44], f: 1 }, { t: .47, p: [-.003, -.045, .004], r: [5, 0, 0], f: 1 }, { t: .53, f: 2 }, { t: .58, hide: true }, { t: 1 }],
    },
    pivots: { mag: [0, -.03, -.069], mag2: [0, -.03, -.069], action: [0, .012, 0] }, boxes: { mag },
    beats: [{ t: .16, sfx: 'magOut', knock: [0, -.5, .3, -.6, 0] }, { t: .528, sfx: 'magIn', knock: [0, 1.6, .2, 1, .7] }, { t: .69, sfx: 'boltBack', knock: [.2, .6, 0, -.4, 0] }, { t: .762, sfx: 'boltFwd', knock: [-.5, -.8, 0, .4, 0] }],
  };
}

// ------------------------------------------------------------------ the revolver and the machine gun

/** the Harrow's crane, and where its cylinder hangs once it is out */
const CRANE: V3 = [-.0085, .0090, 0], OUT = 98;
/** its chambers: how many, and how far from the middle (scripts/guns/armory.py) */
export const CHAMBERS = 7, RING = .0128;
const HUNG = ((): [number, number] => { const a = OUT * rad, x = -CRANE[0], y = .0295 - CRANE[1]; return [CRANE[0] + x * Math.cos(a) - y * Math.sin(a), CRANE[1] + x * Math.sin(a) + y * Math.cos(a)]; })();
/** Harrow: the cylinder swings out, the hand that drew it out pushes the rod and the spent cases fly, seven rounds go in at once off a loader, and it is shut by hand. */
function warden(): Reload {
  // the left hand over the cylinder: it draws it out about the crane, then slides ahead of it and pushes the rod back
  const over = (deg: number, x0 = 0, z = 0): { p: V3; r: V3; hand: string } => {
    const a = deg * rad, x = -CRANE[0], y = .0295 - CRANE[1], k = overTop(-.022 + z, .0495, .020, 62);
    return { p: [k.p[0] + x0 + CRANE[0] + x * Math.cos(a) - y * Math.sin(a), k.p[1] - .0295 + CRANE[1] + x * Math.sin(a) + y * Math.cos(a), k.p[2]], r: k.r, hand: 'clamp' };
  };
  const [hx, hy] = HUNG, held = { on: 'loader', ...setTo(SHELL, [0, -.005, .015], 70), hand: 'shell' };
  const casing = (i: number): Loose => {
    const a = 2 * Math.PI * i / CHAMBERS, x = Math.cos(a) * RING, y = .0295 + Math.sin(a) * RING, j = ((i * 37) % 11) / 11 - .5, l = ((i * 53) % 13) / 13;
    return { what: 'casing', mid: [0, 0, -.015], keys: [{ t: .268, on: 'crane', p: [x, y, -.0045] }, { t: .29, on: 'crane', p: [x, y, .018], f: 2, fall: [-.10 + j * .3, .05 + l * .22, .25 + l * .15, 4 + l * 9, j * 6, j * 8] }] };
  };
  return {
    gun: [{ t: 0 }, { t: .1, p: [-.05, .09, -.05], r: [12, 14, -18], f: 1 }, { t: .19, p: [-.05, .11, -.06], r: [30, 18, -16], f: 1 }, { t: .265, p: [-.05, .125, -.07], r: [46, 14, -14] }, { t: .34, p: [-.05, .115, -.065], r: [40, 14, -16], f: 1 }, { t: .46, p: [-.075, .115, -.07], r: [6, -5, -12] }, { t: .575, p: [-.075, .113, -.07], r: [4, -7, -12] }, { t: .62, p: [-.072, .108, -.08], r: [0, -6, -13] }, { t: .72, p: [-.06, .10, -.065], r: [7, 0, -18] }, { t: .785, p: [-.035, .095, -.06], r: [9, 10, 4] }, { t: .85, p: [-.03, .06, -.04], r: [6, 6, 0], f: 1 }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .105, ...over(0) }, { t: .14, ...over(OUT / 2, -.010), f: 1 }, { t: .175, ...over(OUT, -.024) }, { t: .25, ...over(OUT, -.018, -.080) }, { t: .288, ...over(OUT, -.018, -.058), f: 2 }, { t: .375, on: 'cam', p: [-.14, -.30, -.36], roll: -60, hand: 'fist', f: 1 }, { t: .44, ...held }, { t: .69, ...held },
      { t: .75, ...knock(hx - .053, hy - .01, -.02, 24, -64) }, { t: .79, ...knock(-0.030, .028, -.02, 24, -64), f: 2 }, { t: .82, ...knock(-0.038, .024, -.02, 24, -64) }, { t: .95, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      crane: [{ t: 0 }, { t: .105 }, { t: .175, r: [0, 0, OUT] }, { t: .75, r: [0, 0, OUT] }, { t: .787, f: 2 }, { t: 1 }],
      action: [{ t: 0 }, { t: 1 }], star: [{ t: 0 }, { t: .268 }, { t: .288, p: [0, 0, .021] }, { t: .30, p: [0, 0, .021] }, { t: .34 }, { t: 1 }],
      rounds: [{ t: 0 }, { t: .268, hide: true }, { t: .622 }, { t: 1 }],
      loader: [{ t: 0, hide: true }, { t: .37, on: 'cam', p: [-.14, -.32, -.34], r: [-28, -10, 6] }, { t: .47, on: 'cam', p: [-.12, -.16, -.36], r: [-6, 0, 0], f: 1 }, { t: .555, p: [hx, hy, .052], r: [0, 0, -4.9] }, { t: .62, p: [hx, hy, -.0045], r: [0, 0, -4.9], f: 2 }, { t: .645, p: [hx, hy, -.0045], r: [0, 0, -4.9] }, { t: .668, p: [hx, hy, -.0042], r: [0, 0, 22] }, { t: .69, p: [hx - .008, hy - .002, .024], r: [0, 0, 24], fall: [-.5, -.1, .15, -3, 0, 4] }, { t: .99, hide: true }, { t: 1, hide: true }],
      load: [{ t: 0, hide: true }, { t: .37 }, { t: .622, hide: true }, { t: 1, hide: true }],
    },
    pivots: { crane: CRANE }, under: { action: 'crane', star: 'crane', rounds: 'crane', load: 'loader' },
    boxes: {},
    loose: Array.from({ length: CHAMBERS }, (_, i) => casing(i)),
    beats: [{ t: .108, sfx: 'tap', vol: .8 }, { t: .168, sfx: 'boltBack', knock: [0, 0, .4, -.8, 0] }, { t: .27, sfx: 'magOut', knock: [.2, .8, 0, 0, 0] }, { t: .618, sfx: 'shellIn', knock: [-.3, -.4, 0, 0, 0] }, { t: .66, sfx: 'tap', vol: .6 }, { t: .785, sfx: 'boltFwd', knock: [0, .5, -1, -1.6, 0] }],
  };
}

/** Anvil: the cover goes up, the spent box and its belt come away, a full one is dragged across, and the cover is slammed on the new belt. */
function anvil(): Reload {
  const box = { c: [-.010, -.1005, -.062] as V3, h: [.0395, .054, .062] as V3 }, side = { on: 'mag', p: [-.0243, -.085, -.0855] as V3, r: [0, 0, 0] as V3, hold: ['mag'] };
  return {
    gun: [{ t: 0 }, { t: .07, p: [-.05, .05, -.05], r: [4, 8, -10], f: 1 }, { t: .125, p: [-.06, .055, -.06], r: [3, 12, -14] }, { t: .19, p: [-.065, .045, -.06], r: [-2, 14, -16], f: 1 }, { t: .28, p: [-.065, .085, -.07], r: [5, 15, -26] }, { t: .36, p: [-.06, .10, -.07], r: [8, 14, -22], f: 1 }, { t: .53, p: [-.065, .09, -.07], r: [5, 15, -26] }, { t: .60, p: [-.055, .078, -.07], r: [3, 13, -20] }, { t: .69, p: [-.055, .07, -.065], r: [4, 12, -16], f: 1 }, { t: .775, p: [-.055, .05, -.06], r: [-3, 11, -12] }, { t: .83, p: [-.05, .055, -.05], r: [3, 9, -10], f: 1 }, { t: 1 }],
    left: [{ t: 0, on: 'rest' }, { t: .055, p: [-.10, .0, -.06], roll: -10, hand: 'loose', f: 1 }, { t: .105, on: 'cover', ...overTop(.096, .062, .013), hand: 'clamp' }, { t: .15, on: 'cover', ...overTop(.096, .062, .013, 88), hand: 'clamp', f: 1 }, { t: .235, p: [-.12, .02, -.02], roll: 0, hand: 'loose', f: 1 }, { t: .285, ...side }, { t: .63, ...side }, { t: .675, p: [-.12, .05, -.02], roll: 0, hand: 'loose', f: 1 }, { t: .725, on: 'cover', ...overTop(.020, .062, .026, 112), hand: 'clamp' }, { t: .81, on: 'cover', ...overTop(.020, .062, .026), hand: 'clamp' }, { t: .875, p: [-.11, .0, -.08], roll: -10, hand: 'loose', f: 1 }, { t: .95, on: 'rest' }, { t: 1, on: 'rest' }],
    parts: {
      cover: [{ t: 0 }, { t: .115 }, { t: .2, r: [-66, 0, 0], f: 1 }, { t: .23, r: [-72, 0, 0] }, { t: .725, r: [-72, 0, 0] }, { t: .79, f: 2 }, { t: 1 }],
      mag: [{ t: 0 }, { t: .3 }, { t: .355, p: [-.10, -.012, .0], r: [0, 0, 6], f: 1 }, { t: .43, on: 'cam', p: [-.26, -.42, -.4], r: [6, 10, -10], f: 1 }, { t: .47, on: 'cam', p: [-.26, -.38, -.42], r: [6, 10, -10], f: 1 }, { t: .55, p: [-.105, -.006, .0], r: [0, 0, 4], f: 1 }, { t: .605, f: 2 }, { t: 1 }],
      belt: [{ t: 0 }, { t: 1 }],
    },
    pivots: { mag: [-.010, -.05, -.062], cover: [0, .030, -.148] }, under: { belt: 'mag' }, boxes: { mag: box },
    beats: [{ t: .115, sfx: 'boltBack', vol: .8 }, { t: .2, sfx: 'tap', vol: .7, knock: [0, .6, 0, 0, .3] }, { t: .305, sfx: 'magOut', knock: [0, -.5, .3, -.6, 0] }, { t: .602, sfx: 'magIn', knock: [0, .4, -.6, 1.4, .2] }, { t: .68, sfx: 'shellIn', vol: .5 }, { t: .788, sfx: 'boltFwd', knock: [0, -1.8, 0, .4, -.8] }],
  };
}

/** gun by key: from empty or not, and how many rounds go in */
export const RELOADS: Record<string, (empty: boolean, need?: number) => Reload> = {
  rifle: tempest, pistol: ember, smg: hornet, shotgun: bulwark, sniper: longshot, needle, flicker, warden, rattler, brawler, quill, verdict, saber, kestrel, anvil,
};
