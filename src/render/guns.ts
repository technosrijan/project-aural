import type { BufferGeometry } from 'three';
import { Kit, PAL, forearm, gripHand, place, supportHand, type Mat, type V2, type V3 } from './gunKit';

/**
 * The five first-person guns, each an original design: a side drawing turned into
 * chamfered solids, painted in bold two- and three-tone finishes with glowing
 * trim. Each gun has a body (with the hands), and where it has them a magazine
 * that drops on reload and an action (bolt carrier, slide, pump or bolt) that
 * cycles when it fires.
 */

export const enum Action { Carrier = 0, Slide = 1, Pump = 2, Bolt = 3 }

export interface GunModel {
  parts: Map<string, BufferGeometry>;
  /** height of the sight line in gun space (what ADS lines up with the eye) */
  sightY: number;
  /** muzzle point (z is negative) for the flash */
  muzzle: V3;
  /** where casings come out */
  port: V3;
  action: Action;
  /** pivot of the action part (the bolt turns about the bore) */
  pivot: V3;
  /** on reload the support hand moves by this much to take hold of the magazine */
  grab?: V3;
}

const finish = {
  vesperA: { color: 0x3a434d, rough: 0.46, metal: 0.25 },
  vesperB: { color: 0xa98f69, rough: 0.55 },
  ember: { color: 0x2b3038, rough: 0.4, metal: 0.35 },
  hornet: { color: 0x5a654d, rough: 0.55, metal: 0.1 },
  navyHi: { color: 0x34445a, rough: 0.45, metal: 0.25 },
} satisfies Record<string, Mat>;

/** Picatinny-like teeth along a rail top from u0 to u1. */
function railTeeth(kit: Kit, u0: number, u1: number, v: number, w: number, m: Mat = PAL.graphite): void {
  for (let u = u0; u <= u1; u += 0.016) kit.box([w, 0.004, 0.008], [0, v + 0.002, -u], m);
}

// ---------------------------------------------------------------- Vesper (rifle)

function vesper(): GunModel {
  const k = new Kit();
  const SY = 0.074;
  // upper receiver: teal, chamfered nose
  k.profile([[-0.12, -0.02], [0.17, -0.02], [0.17, 0.026], [0.155, 0.038], [-0.105, 0.038], [-0.12, 0.028]], 0.048, finish.vesperA);
  // ejection port recess and dust cover on the right
  k.box([0.004, 0.018, 0.07], [0.0255, 0.012, -0.04], PAL.rubber);
  // lower receiver: coral, with magwell flare
  k.profile([[-0.12, -0.036], [-0.12, -0.018], [0.14, -0.018], [0.14, -0.044], [0.118, -0.056], [0.118, -0.074],
    [0.04, -0.074], [0.04, -0.048], [-0.02, -0.048], [-0.07, -0.042]], 0.044, finish.vesperB);
  // gold trim line between upper and lower
  k.box([0.05, 0.004, 0.25], [0, -0.019, -0.02], PAL.brass);
  // glowing strips on both sides of the upper
  for (const s of [1, -1]) {
    k.box([0.002, 0.005, 0.15], [s * 0.0262, 0.024, -0.03], PAL.teal);
    k.box([0.002, 0.012, 0.004], [s * 0.0262, 0.019, -0.107], PAL.teal);
  }
  // top rail
  k.profile([[-0.11, 0.036], [0.16, 0.036], [0.16, 0.046], [-0.11, 0.046]], 0.03, PAL.graphite, 0.0015);
  railTeeth(k, -0.1, 0.15, 0.046, 0.028);
  // rear aperture sight
  k.profile([[-0.08, 0.046], [-0.045, 0.046], [-0.05, 0.062], [-0.072, 0.062]], 0.022, PAL.graphite2, 0.002);
  k.ring([0, SY, 0.062], 0.0085, 0.0028, PAL.darkSteel);
  k.box([0.004, 0.012, 0.006], [0.009, SY - 0.009, 0.062], PAL.darkSteel);
  k.box([0.004, 0.012, 0.006], [-0.009, SY - 0.009, 0.062], PAL.darkSteel);
  // charging handle, copper latch
  k.box([0.03, 0.008, 0.02], [0, 0.034, 0.122], PAL.graphite2, undefined, 0.002);
  k.box([0.008, 0.009, 0.01], [0.017, 0.034, 0.122], PAL.copper, undefined, 0.002);
  // handguard: bone with see-through vents, teal underside panel
  const vents: V2[][] = [];
  for (let u = 0.2; u < 0.4; u += 0.05) vents.push([[u, -0.006], [u + 0.032, -0.006], [u + 0.028, 0.014], [u + 0.004, 0.014]]);
  k.profile([[0.165, -0.04], [0.42, -0.034], [0.44, -0.024], [0.44, 0.022], [0.425, 0.033], [0.165, 0.033]], 0.054, PAL.bone, 0.004, vents);
  k.profile([[0.18, -0.046], [0.4, -0.04], [0.4, -0.03], [0.18, -0.03]], 0.04, finish.vesperA, 0.003);
  k.box([0.058, 0.012, 0.012], [0, 0, -0.43], PAL.brass, undefined, 0.003);
  // handguard rail and the glowing chevrons on its sides
  k.profile([[0.17, 0.033], [0.425, 0.033], [0.425, 0.042], [0.17, 0.042]], 0.026, PAL.graphite, 0.0015);
  railTeeth(k, 0.18, 0.41, 0.042, 0.024);
  for (const s of [1, -1]) {
    k.profile([[0.39, -0.022], [0.41, -0.008], [0.39, 0.006], [0.383, 0.006], [0.402, -0.008], [0.383, -0.022]], 0.002, PAL.teal, 0, [], s * 0.0285);
  }
  // barrel, gas block, muzzle brake
  k.tube([0, 0.008, -0.43], [0, 0.008, -0.56], 0.0105, PAL.darkSteel);
  k.box([0.026, 0.024, 0.024], [0, 0.012, -0.47], PAL.graphite2, undefined, 0.004);
  k.tube([0, 0.008, -0.56], [0, 0.008, -0.625], 0.0165, PAL.copper, 0.015, 10);
  for (const z of [-0.575, -0.595]) for (const s of [1, -1]) k.box([0.006, 0.02, 0.008], [s * 0.014, 0.008, z], PAL.rubber);
  // front sight tower on the handguard rail
  k.profile([[0.405, 0.042], [0.43, 0.042], [0.428, 0.06], [0.41, 0.06]], 0.02, PAL.graphite2, 0.002);
  k.box([0.006, 0.016, 0.006], [0, 0.066, -0.418], PAL.darkSteel);
  k.box([0.0045, 0.005, 0.004], [0, SY, -0.418], PAL.amber);
  // pistol grip: rubber, raked back, finger groove
  k.profile([[-0.065, -0.045], [-0.018, -0.045], [-0.03, -0.085], [-0.028, -0.1], [-0.04, -0.135], [-0.08, -0.14], [-0.09, -0.128]], 0.032, PAL.rubber, 0.004);
  k.box([0.034, 0.005, 0.045], [0, -0.137, 0.062], PAL.brass, [0.3, 0, 0], 0.002);
  // trigger guard and trigger
  k.profile([[-0.02, -0.046], [0.045, -0.046], [0.045, -0.054], [0.01, -0.075], [-0.022, -0.075], [-0.022, -0.068],
    [0.004, -0.068], [0.036, -0.05], [-0.02, -0.052]], 0.012, PAL.graphite, 0.002);
  k.profile([[0.012, -0.048], [0.02, -0.048], [0.014, -0.066], [0.008, -0.064]], 0.006, PAL.brass, 0.001);
  // stock: bone, skeletonised, rubber pad, teal cheek strip
  k.profile([[-0.12, 0.03], [-0.12, -0.04], [-0.3, -0.07], [-0.38, -0.078], [-0.4, -0.072], [-0.4, 0.036], [-0.36, 0.042], [-0.14, 0.036]], 0.04, PAL.bone, 0.004,
    [[[-0.17, 0.014], [-0.33, 0.02], [-0.33, -0.05], [-0.17, -0.032]]]);
  k.profile([[-0.4, -0.074], [-0.418, -0.07], [-0.418, 0.034], [-0.4, 0.038]], 0.046, PAL.rubber, 0.004);
  k.profile([[-0.15, 0.036], [-0.36, 0.042], [-0.36, 0.048], [-0.15, 0.042]], 0.032, finish.vesperB, 0.003);
  for (const s of [1, -1]) k.box([0.002, 0.004, 0.13], [s * 0.0215, 0.025, 0.25], PAL.teal);
  // sling loop
  k.ring([0.024, -0.03, 0.39], 0.009, 0.002, PAL.darkSteel, [0, Math.PI / 2, 0], 10);
  // hands
  const grip = place([0, -0.09, 0.054], [-0.34, 0, 0]);
  gripHand(k, grip, 0.032, 0.042, 1);
  forearm(k, [0.03, -0.15, 0.115], [0.18, -0.36, 0.46]);
  k.to('lhand');
  const sup = place([0, -0.046, -0.31], [0, 0, 0]);
  supportHand(k, sup, 0.054, 0.07);
  forearm(k, [-0.05, -0.085, -0.275], [-0.28, -0.32, -0.02]);

  // magazine: curved, coral, glowing round counter window, gold base
  k.to('mag');
  k.profile([[0.046, -0.07], [0.112, -0.07], [0.122, -0.13], [0.14, -0.19], [0.086, -0.198], [0.07, -0.14]], 0.03, PAL.graphite2, 0.003);
  k.profile([[0.088, -0.196], [0.142, -0.188], [0.146, -0.2], [0.09, -0.209]], 0.034, PAL.brass, 0.002);
  k.profile([[0.08, -0.09], [0.1, -0.09], [0.108, -0.13], [0.088, -0.132]], 0.002, PAL.teal, 0, [], 0.016);
  k.box([0.026, 0.004, 0.05], [0, -0.068, -0.079], PAL.brass);

  // bolt carrier showing through the ejection port
  k.to('action');
  k.box([0.004, 0.012, 0.05], [0.024, 0.012, -0.04], PAL.steel);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.008, -0.635], port: [0.03, 0.02, -0.04], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.15, 0.2] };
}

// ---------------------------------------------------------------- Ember (pistol)

function ember(): GunModel {
  const k = new Kit();
  const SY = 0.057;
  // frame: graphite polymer with an accessory rail and a gold-trimmed raked grip
  k.profile([[-0.032, -0.012], [0.15, -0.012], [0.15, 0.002], [0.142, 0.014], [-0.034, 0.014]], 0.026, finish.vesperB, 0.003);
  railTeeth(k, 0.08, 0.14, -0.016, 0.02);
  k.profile([[-0.042, 0.0], [0.008, 0.0], [-0.008, -0.06], [-0.012, -0.105], [-0.06, -0.11], [-0.064, -0.02]], 0.028, PAL.rubber, 0.004);
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) {
    k.box([0.002, 0.004, 0.03], [s * 0.0145, -0.03 - i * 0.012, 0.035 + i * 0.0025], PAL.graphite2, [-0.2, 0, 0]);
  }
  k.profile([[-0.066, -0.104], [-0.01, -0.1], [-0.008, -0.112], [-0.066, -0.118]], 0.03, PAL.brass, 0.002);
  // trigger guard with a hole for the finger, and the trigger
  k.profile([[0.002, -0.012], [0.064, -0.012], [0.062, -0.034], [0.044, -0.046], [0.002, -0.046]], 0.014, PAL.graphite, 0.002,
    [[[0.008, -0.017], [0.054, -0.017], [0.05, -0.033], [0.04, -0.04], [0.008, -0.04]]]);
  k.profile([[0.02, -0.014], [0.028, -0.014], [0.024, -0.034], [0.017, -0.032]], 0.006, PAL.brass, 0.001);
  // muzzle
  k.tube([0, 0.03, -0.15], [0, 0.03, -0.162], 0.0075, PAL.darkSteel, 0.0075, 10);
  // hands: right on the grip, left wrapped over it
  const grip = place([0, -0.05, 0.034], [-0.25, 0, 0]);
  gripHand(k, grip, 0.028, 0.042, 1);
  forearm(k, [0.026, -0.108, 0.1], [0.16, -0.34, 0.44]);
  k.to('lhand');
  gripHand(k, place([-0.004, -0.06, 0.02], [-0.25, 0, 0]), 0.05, 0.05, -1, 3, false);
  forearm(k, [-0.04, -0.11, 0.075], [-0.2, -0.34, 0.42]);

  k.to('mag');
  k.profile([[-0.038, -0.002], [0.0, -0.002], [-0.014, -0.098], [-0.052, -0.102]], 0.02, PAL.darkSteel, 0.002);

  // slide: crimson, angular nose, cocking serrations, ember glow strip, sights
  k.to('action');
  k.profile([[-0.036, 0.014], [0.156, 0.014], [0.156, 0.036], [0.14, 0.046], [-0.02, 0.046], [-0.036, 0.04]], 0.028, finish.ember, 0.003,
    [], 0, 2);
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) k.box([0.002, 0.018, 0.003], [s * 0.0152, 0.031, 0.012 + i * 0.006], PAL.rubber);
  for (const s of [1, -1]) k.box([0.002, 0.004, 0.11], [s * 0.0152, 0.022, -0.075], PAL.ember);
  k.box([0.012, 0.004, 0.13], [0, 0.0465, -0.06], PAL.graphite2);
  k.box([0.004, 0.012, 0.028], [0.0148, 0.04, -0.035], PAL.rubber);
  k.box([0.006, 0.011, 0.007], [-0.0085, 0.0515, 0.026], PAL.graphite);
  k.box([0.006, 0.011, 0.007], [0.0085, 0.0515, 0.026], PAL.graphite);
  k.box([0.0055, 0.011, 0.006], [0, 0.0515, -0.146], PAL.graphite);
  k.box([0.0035, 0.0035, 0.003], [0, SY - 0.0005, -0.146], PAL.amber);
  k.box([0.031, 0.003, 0.03], [0, 0.0145, -0.135], PAL.brass);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.03, -0.17], port: [0.016, 0.042, -0.035], action: Action.Slide, pivot: [0, 0, 0], grab: [0.0, -0.07, 0.02] };
}

// ---------------------------------------------------------------- Hornet (SMG)

function hornet(): GunModel {
  const k = new Kit();
  const SY = 0.078;
  // body: yellow wedge with a graphite lower and a stepped nose
  k.profile([[-0.11, -0.028], [0.16, -0.028], [0.2, -0.008], [0.2, 0.024], [0.18, 0.036], [-0.09, 0.036], [-0.11, 0.022]], 0.05, finish.hornet, 0.004);
  k.profile([[-0.1, -0.05], [0.15, -0.05], [0.16, -0.028], [-0.1, -0.028]], 0.046, PAL.graphite, 0.003);
  for (const s of [1, -1]) {
    k.profile([[-0.06, 0.004], [0.12, 0.004], [0.13, 0.012], [-0.05, 0.012]], 0.002, PAL.rubber, 0, [], s * 0.0262);
    k.profile([[0.135, -0.004], [0.175, -0.004], [0.185, 0.008], [0.145, 0.008]], 0.002, PAL.teal, 0, [], s * 0.0262);
    k.box([0.002, 0.004, 0.09], [s * 0.0262, -0.039, -0.03], PAL.teal);
  }
  // barrel shroud with round vents, barrel and a short flash hider
  const holes: V2[][] = [];
  for (let u = 0.215; u < 0.3; u += 0.022) {
    const c: V2[] = [];
    for (let a = 0; a < 6; a++) c.push([u + 0.007 * Math.cos(a / 6 * Math.PI * 2), 0.008 + 0.007 * Math.sin(a / 6 * Math.PI * 2)]);
    holes.push(c);
  }
  k.profile([[0.2, -0.012], [0.31, -0.008], [0.31, 0.024], [0.2, 0.028]], 0.038, PAL.graphite2, 0.003, holes);
  k.tube([0, 0.008, -0.2], [0, 0.008, -0.345], 0.009, PAL.darkSteel);
  k.tube([0, 0.008, -0.345], [0, 0.008, -0.375], 0.013, PAL.brass, 0.012, 8);
  // top rail and a compact red-dot sight
  k.profile([[-0.08, 0.036], [0.17, 0.036], [0.17, 0.044], [-0.08, 0.044]], 0.026, PAL.graphite, 0.0015);
  railTeeth(k, -0.07, 0.16, 0.044, 0.024);
  const dz = -0.03, win = 0.013;
  k.box([0.034, 0.012, 0.042], [0, 0.05, dz], PAL.graphite2, undefined, 0.003);
  k.box([0.034, 0.004, 0.032], [0, SY + win + 0.002, dz], PAL.graphite2, undefined, 0.0015);
  for (const s of [1, -1]) k.box([0.004, 2 * win + 0.004, 0.032], [s * 0.015, SY, dz], PAL.graphite2, undefined, 0.0015);
  k.box([0.034, 0.003, 0.004], [0, SY - win, dz + 0.014], finish.hornet);
  k.box([0.0028, 0.0028, 0.002], [0, SY, dz - 0.012], { color: 0xff4040, glow: 1 });
  k.box([0.008, 0.008, 0.006], [0.019, SY + 0.004, dz], PAL.copper, undefined, 0.002);
  // pistol grip, trigger guard, trigger
  k.profile([[-0.06, -0.05], [-0.018, -0.05], [-0.03, -0.1], [-0.042, -0.138], [-0.078, -0.14], [-0.086, -0.128]], 0.03, PAL.rubber, 0.004);
  k.profile([[-0.018, -0.05], [0.04, -0.05], [0.04, -0.056], [0.008, -0.076], [-0.022, -0.076], [-0.022, -0.069], [0.004, -0.069], [0.032, -0.054], [-0.018, -0.055]], 0.012, PAL.graphite, 0.002);
  k.profile([[0.008, -0.052], [0.015, -0.052], [0.01, -0.068], [0.004, -0.066]], 0.006, PAL.brass, 0.001);
  // vertical foregrip
  k.profile([[0.205, -0.012], [0.24, -0.012], [0.236, -0.09], [0.226, -0.1], [0.212, -0.1], [0.205, -0.09]], 0.028, PAL.rubber, 0.004);
  k.box([0.03, 0.006, 0.034], [0, -0.098, -0.219], finish.hornet, undefined, 0.002);
  // folding wire stock
  for (const s of [1, -1]) k.tube([s * 0.014, 0.012, 0.11], [s * 0.014, -0.01, 0.31], 0.0045, PAL.darkSteel, 0.0045, 8);
  k.profile([[-0.3, -0.07], [-0.322, -0.07], [-0.322, 0.022], [-0.3, 0.022]], 0.04, PAL.rubber, 0.004);
  k.profile([[-0.12, -0.044], [-0.3, -0.055], [-0.3, -0.045], [-0.12, -0.034]], 0.01, PAL.graphite2, 0.002);
  k.box([0.03, 0.03, 0.016], [0, 0.0, 0.112], PAL.graphite2, undefined, 0.004);
  // hands: right on the grip, left on the foregrip
  gripHand(k, place([0, -0.094, 0.052], [-0.32, 0, 0]), 0.03, 0.04, 1);
  forearm(k, [0.03, -0.15, 0.115], [0.18, -0.36, 0.46]);
  k.to('lhand');
  gripHand(k, place([0, -0.06, -0.222], [-0.05, 0, 0]), 0.028, 0.035, -1, 4, false);
  forearm(k, [-0.03, -0.085, -0.17], [-0.26, -0.34, 0.08]);

  k.to('mag');
  k.profile([[0.06, -0.05], [0.1, -0.05], [0.104, -0.17], [0.064, -0.17]], 0.026, PAL.graphite2, 0.003);
  k.profile([[0.06, -0.168], [0.108, -0.168], [0.108, -0.18], [0.06, -0.18]], 0.03, finish.hornet, 0.002);
  k.box([0.002, 0.07, 0.006], [0.0135, -0.11, -0.082], PAL.teal);

  k.to('action');
  k.box([0.006, 0.01, 0.016], [0.028, 0.026, -0.12], PAL.copper, undefined, 0.002);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.008, -0.385], port: [0.03, 0.018, -0.04], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.11, 0.14] };
}

// ---------------------------------------------------------------- Bulwark (shotgun)

function bulwark(): GunModel {
  const k = new Kit();
  const SY = 0.056;
  // receiver: dark steel with a red panel and brass rivets
  k.profile([[-0.13, -0.034], [0.11, -0.034], [0.11, 0.024], [0.1, 0.036], [-0.11, 0.036], [-0.13, 0.02]], 0.05, PAL.graphite2, 0.004);
  for (const s of [1, -1]) {
    k.profile([[-0.1, -0.024], [0.08, -0.024], [0.09, -0.012], [0.09, 0.016], [-0.08, 0.016], [-0.1, 0.004]], 0.002, PAL.red, 0, [], s * 0.0265);
    for (const u of [-0.09, 0.08]) k.tube([s * 0.0262, -0.018, -u], [s * 0.029, -0.018, -u], 0.0035, PAL.brass, 0.0035, 8);
  }
  // side saddle with four shells on the left
  k.box([0.008, 0.04, 0.09], [-0.03, 0.0, -0.0], PAL.rubber, undefined, 0.002);
  for (let i = 0; i < 4; i++) {
    const z = -0.034 + i * 0.022;
    k.tube([-0.036, -0.014, z], [-0.036, 0.016, z], 0.0085, PAL.red, 0.0085, 10);
    k.tube([-0.036, 0.016, z], [-0.036, 0.026, z], 0.009, PAL.brass, 0.009, 10);
  }
  // ventilated top rib with a glowing bead
  k.profile([[0.1, 0.03], [0.64, 0.03], [0.64, 0.036], [0.1, 0.036]], 0.012, PAL.graphite, 0.001);
  for (let u = 0.14; u < 0.62; u += 0.04) k.box([0.008, 0.008, 0.006], [0, 0.026, -u], PAL.graphite);
  k.box([0.008, 0.006, 0.008], [0, 0.04, 0.08], PAL.graphite);
  k.ring([0, SY - 0.004, -0.635], 0.0045, 0.0015, PAL.darkSteel, undefined, 10);
  k.tube([0, 0.036, -0.635], [0, SY - 0.003, -0.635], 0.0035, PAL.amber, 0.0035, 8);
  // barrel and magazine tube, brass band, muzzle
  k.tube([0, 0.012, -0.11], [0, 0.012, -0.64], 0.015, PAL.darkSteel, 0.015, 14);
  k.tube([0, -0.024, -0.11], [0, -0.024, -0.56], 0.013, PAL.graphite2, 0.013, 12);
  k.tube([0, 0.0, -0.548], [0, 0.0, -0.566], 0.0345, PAL.brass, 0.0345, 14, true);
  k.box([0.03, 0.04, 0.018], [0, -0.006, -0.557], PAL.graphite2, undefined, 0.004);
  k.tube([0, 0.012, -0.64], [0, 0.012, -0.648], 0.017, PAL.copper, 0.017, 14);
  // trigger guard, trigger
  k.profile([[-0.03, -0.034], [0.04, -0.034], [0.04, -0.042], [0.01, -0.064], [-0.03, -0.064], [-0.03, -0.057], [0.004, -0.057], [0.032, -0.04], [-0.03, -0.042]], 0.012, PAL.graphite, 0.002);
  k.profile([[0.005, -0.036], [0.012, -0.036], [0.008, -0.054], [0.002, -0.052]], 0.006, PAL.brass, 0.001);
  // walnut stock with a pistol grip, rubber pad, red inlay
  k.profile([[-0.12, 0.024], [-0.12, -0.034], [-0.045, -0.04], [-0.06, -0.08], [-0.075, -0.12], [-0.115, -0.125], [-0.13, -0.09],
    [-0.4, -0.09], [-0.42, -0.085], [-0.42, 0.024], [-0.3, 0.034], [-0.13, 0.032]], 0.044, PAL.wood, 0.005);
  k.profile([[-0.42, -0.088], [-0.44, -0.084], [-0.44, 0.022], [-0.42, 0.026]], 0.05, PAL.rubber, 0.004);
  for (const s of [1, -1]) k.profile([[-0.17, -0.03], [-0.36, -0.05], [-0.37, -0.04], [-0.17, -0.02]], 0.002, PAL.red, 0, [], s * 0.0232);
  k.box([0.048, 0.004, 0.012], [0, -0.06, 0.41], PAL.brass);
  gripHand(k, place([0, -0.08, 0.086], [-0.4, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.14, 0.15], [0.18, -0.36, 0.5]);

  // pump: grooved walnut with the left hand on it
  k.to('action');
  const grooves: V2[] = [[0.2, -0.046], [0.36, -0.046], [0.37, -0.036], [0.37, 0.0], [0.36, 0.008], [0.2, 0.008], [0.19, 0.0], [0.19, -0.036]];
  k.profile(grooves, 0.046, PAL.woodDark, 0.006);
  for (let u = 0.21; u < 0.36; u += 0.018) k.box([0.05, 0.004, 0.006], [0, -0.046, -u], PAL.rubber);
  k.box([0.05, 0.006, 0.01], [0, -0.019, -0.195], PAL.brass, undefined, 0.002);
  supportHand(k, place([0, -0.048, -0.28]), 0.048, 0.05);
  forearm(k, [-0.05, -0.09, -0.245], [-0.28, -0.34, 0.0]);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.012, -0.66], port: [0.03, 0.01, -0.02], action: Action.Pump, pivot: [0, 0, 0] };
}

// ---------------------------------------------------------------- Longshot (sniper)

function longshot(): GunModel {
  const k = new Kit();
  const SY = 0.098;
  // chassis: navy with bone panels, long free-floated handguard
  k.profile([[-0.14, -0.03], [0.17, -0.03], [0.17, 0.026], [0.155, 0.036], [-0.12, 0.036], [-0.14, 0.022]], 0.05, finish.navyHi, 0.004);
  k.profile([[0.16, -0.038], [0.5, -0.03], [0.52, -0.02], [0.52, 0.02], [0.5, 0.03], [0.16, 0.03]], 0.056, PAL.navy, 0.004,
    [[[0.2, -0.016], [0.29, -0.016], [0.29, 0.008], [0.2, 0.008]], [[0.31, -0.016], [0.4, -0.016], [0.4, 0.008], [0.31, 0.008]]]);
  for (const s of [1, -1]) {
    k.box([0.002, 0.004, 0.33], [s * 0.0292, 0.019, -0.34], PAL.teal);
    k.profile([[0.42, -0.02], [0.49, -0.018], [0.49, 0.014], [0.42, 0.016]], 0.002, PAL.bone, 0, [], s * 0.029);
  }
  // folded bipod legs under the handguard
  for (const s of [1, -1]) k.tube([s * 0.012, -0.043, -0.48], [s * 0.012, -0.043, -0.3], 0.004, PAL.darkSteel, 0.004, 6);
  k.box([0.036, 0.014, 0.026], [0, -0.04, -0.49], PAL.graphite, undefined, 0.003);
  // barrel and a big brake
  k.tube([0, 0.006, -0.52], [0, 0.006, -0.73], 0.012, PAL.darkSteel, 0.0105, 12);
  k.box([0.04, 0.026, 0.07], [0, 0.006, -0.765], PAL.graphite2, undefined, 0.004);
  for (const z of [-0.748, -0.768, -0.788]) for (const s of [1, -1]) k.box([0.006, 0.02, 0.009], [s * 0.019, 0.006, z], PAL.rubber);
  k.box([0.042, 0.004, 0.072], [0, 0.0205, -0.765], PAL.copper, undefined, 0.001);
  // stock: bone with a thumbhole, adjustable cheek piece, rubber pad
  k.profile([[-0.13, 0.03], [-0.13, -0.03], [-0.07, -0.04], [-0.08, -0.08], [-0.095, -0.13], [-0.14, -0.135], [-0.15, -0.09],
    [-0.42, -0.09], [-0.44, -0.084], [-0.44, 0.03], [-0.18, 0.034]], 0.044, PAL.bone, 0.005,
  [[[-0.17, -0.03], [-0.2, -0.08], [-0.34, -0.075], [-0.34, -0.04]]]);
  k.profile([[-0.2, 0.034], [-0.38, 0.032], [-0.38, 0.05], [-0.2, 0.052]], 0.034, PAL.navy, 0.004);
  k.profile([[-0.44, -0.086], [-0.46, -0.08], [-0.46, 0.028], [-0.44, 0.032]], 0.05, PAL.rubber, 0.004);
  // trigger guard, trigger
  k.profile([[-0.04, -0.03], [0.03, -0.03], [0.03, -0.038], [0.0, -0.06], [-0.04, -0.06], [-0.04, -0.053], [-0.006, -0.053], [0.022, -0.036], [-0.04, -0.038]], 0.012, PAL.graphite, 0.002);
  k.profile([[-0.006, -0.032], [0.001, -0.032], [-0.003, -0.05], [-0.009, -0.048]], 0.006, PAL.brass, 0.001);
  // rail and scope rings
  k.profile([[-0.1, 0.036], [0.3, 0.036], [0.3, 0.046], [-0.1, 0.046]], 0.028, PAL.graphite, 0.0015);
  railTeeth(k, -0.09, 0.29, 0.046, 0.026);
  for (const u of [-0.02, 0.17]) {
    k.box([0.03, 0.03, 0.02], [0, 0.062, -u], PAL.graphite2, undefined, 0.003);
    k.ring([0, SY, -u], 0.0215, 0.004, PAL.graphite2, undefined, 18);
  }
  // scope: tube, objective bell, ocular, turrets, lenses with a faint glow
  k.tube([0, SY, 0.06], [0, SY, -0.25], 0.017, PAL.graphite, 0.017, 18);
  k.tube([0, SY, -0.25], [0, SY, -0.3], 0.018, PAL.navy, 0.027, 18);
  k.tube([0, SY, -0.3], [0, SY, -0.34], 0.027, PAL.navy, 0.027, 18);
  k.ring([0, SY, -0.338], 0.027, 0.003, PAL.brass, undefined, 20);
  k.tube([0, SY, 0.06], [0, SY, 0.09], 0.017, PAL.navy, 0.022, 18);
  k.tube([0, SY, 0.09], [0, SY, 0.12], 0.022, PAL.rubber, 0.022, 18);
  k.tube([0, SY, -0.341], [0, SY, -0.343], 0.024, PAL.lens, 0.024, 18);
  k.tube([0, SY, 0.118], [0, SY, 0.121], 0.019, { color: 0x1a5a64, glow: 0.35 }, 0.019, 18);
  k.tube([0, SY + 0.016, -0.08], [0, SY + 0.032, -0.08], 0.011, PAL.graphite2, 0.011, 12);
  k.tube([0, SY + 0.032, -0.08], [0, SY + 0.036, -0.08], 0.0115, PAL.brass, 0.0115, 12);
  k.tube([0.016, SY, -0.08], [0.032, SY, -0.08], 0.011, PAL.graphite2, 0.011, 12);
  k.tube([0.032, SY, -0.08], [0.036, SY, -0.08], 0.0115, PAL.brass, 0.0115, 12);
  // hands: right on the thumbhole grip, left under the handguard
  gripHand(k, place([0, -0.085, 0.105], [-0.33, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.145, 0.17], [0.18, -0.36, 0.52]);
  k.to('lhand');
  supportHand(k, place([0, -0.042, -0.33]), 0.056, 0.06);
  forearm(k, [-0.05, -0.085, -0.295], [-0.28, -0.32, -0.04]);

  k.to('mag');
  k.profile([[0.04, -0.03], [0.11, -0.03], [0.112, -0.085], [0.04, -0.085]], 0.034, PAL.graphite2, 0.003);
  k.profile([[0.038, -0.083], [0.114, -0.083], [0.114, -0.094], [0.038, -0.094]], 0.038, PAL.brass, 0.002);

  // bolt: handle sticking out to the right with a navy knob, turns about the bore
  k.to('action');
  k.tube([0.0, 0.012, 0.02], [0.0, 0.012, 0.1], 0.012, PAL.steel, 0.012, 12);
  k.tube([0.008, 0.012, 0.03], [0.048, -0.004, 0.035], 0.0045, PAL.steel, 0.0045, 8);
  k.ball([0.05, -0.006, 0.035], 0.012, PAL.navy);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.81], port: [0.03, 0.02, 0.0], action: Action.Bolt, pivot: [0, 0.012, 0], grab: [0.01, -0.055, 0.25] };
}

export function buildGuns(): GunModel[] {
  return [vesper(), ember(), hornet(), bulwark(), longshot()];
}
