import { Kit, M, forearm, gripHand, place, type V2 } from '../kit';
import { Action, type GunModel } from './types';

/** The shared two-handed pistol hold and its forearms. */
function pistolHands(k: Kit, gripAt: [number, number, number], gripW = 0.028, gripD = 0.042): void {
  k.to('rhand');
  gripHand(k, place(gripAt, [-0.25, 0, 0]), gripW, gripD, 1);
  forearm(k, [gripAt[0] + 0.026, gripAt[1] - 0.058, gripAt[2] + 0.066], [0.16, -0.34, 0.44]);
  k.to('lhand');
  gripHand(k, place([gripAt[0] - 0.004, gripAt[1] - 0.01, gripAt[2] - 0.014], [-0.25, 0, 0]), 0.05, 0.05, -1, 3, false);
  forearm(k, [-0.04, gripAt[1] - 0.06, gripAt[2] + 0.041], [-0.2, -0.34, 0.42]);
}

/** A raked polymer grip with stippled panels, a beavertail and a cap. */
function pistolGrip(k: Kit, w: number, rake = 0, cap = M.accent): void {
  const pts: V2[] = [[-0.042, 0.0], [0.008, 0.0], [-0.008 - rake, -0.06], [-0.012 - rake, -0.105], [-0.06 - rake, -0.11], [-0.064, -0.02]];
  k.profile(pts, w, M.grip, 0.004);
  for (const s of [1, -1]) k.profile([[-0.036, -0.014], [-0.006, -0.014], [-0.014 - rake, -0.06], [-0.016 - rake, -0.096], [-0.054 - rake, -0.1], [-0.056, -0.03]], 0.0016, { slot: M.grip.slot, shade: 1.3 }, 0, [], s * (w / 2 + 0.0004));
  k.profile([[-0.034, 0.002], [-0.058, -0.006], [-0.064, -0.016], [-0.042, -0.01]], w - 0.002, M.B, 0.003);
  k.profile([[-0.066 - rake, -0.104], [-0.01 - rake, -0.1], [-0.008 - rake, -0.112], [-0.066 - rake, -0.118]], w + 0.002, cap, 0.002);
}

function triggerGroup(k: Kit, w = 0.014): void {
  k.profile([[0.002, -0.012], [0.066, -0.012], [0.066, -0.026], [0.06, -0.036], [0.044, -0.046], [0.002, -0.046]], w, M.B, 0.002,
    [[[0.008, -0.017], [0.056, -0.017], [0.054, -0.03], [0.04, -0.04], [0.008, -0.04]]]);
  k.profile([[0.02, -0.014], [0.028, -0.014], [0.026, -0.024], [0.024, -0.034], [0.017, -0.032], [0.019, -0.022]], 0.007, M.accent, 0.001);
}

/** Needle: a suppressed pistol. Slim graphite slide, a long ribbed can, cyan fibre sights. */
export function needle(): GunModel {
  const k = new Kit();
  const SY = 0.055, FW = 0.0125;
  k.profile([[-0.032, -0.012], [0.14, -0.012], [0.14, 0.002], [0.132, 0.014], [-0.034, 0.014]], 2 * FW, M.B, 0.003);
  k.rail(0.08, 0.13, -0.012, 0.02, M.B2, M.B);
  pistolGrip(k, 0.027, 0.004, M.polymer2);
  triggerGroup(k);
  for (const s of [1, -1]) k.box([0.0016, 0.0035, 0.045], [s * (FW + 0.0006), -0.005, -0.1], M.glow);
  k.pins(0.03, -0.004, FW, 0.0016);
  // threaded barrel and the suppressor: a long can with rings, flats and a glowing end cap
  k.tube([0, 0.03, 0.01], [0, 0.03, -0.165], 0.0074, M.metal, 0.0074, 12);
  k.tube([0, 0.03, -0.165], [0, 0.03, -0.18], 0.006, M.steel, 0.006, 10);
  k.tube([0, 0.03, -0.18], [0, 0.03, -0.33], 0.0165, M.A, 0.0165, 18);
  for (let z = -0.2; z > -0.32; z -= 0.022) k.ring([0, 0.03, z], 0.0165, 0.0011, M.A2, undefined, 18);
  for (const s of [1, -1]) k.box([0.002, 0.012, 0.08], [s * 0.0162, 0.03, -0.255], M.polymer, undefined, 0.0008);
  k.tube([0, 0.03, -0.33], [0, 0.03, -0.336], 0.0165, M.accent, 0.014, 18);
  k.ring([0, 0.03, -0.337], 0.007, 0.0016, M.glow, undefined, 14);
  k.tube([0, 0.03, -0.18], [0, 0.03, -0.186], 0.0172, M.accent, 0.0172, 18);
  pistolHands(k, [0, -0.05, 0.034]);
  k.to('mag');
  k.mark('magWell', place([0, -0.002, 0.02]));
  k.profile([[-0.038, -0.002], [0.0, -0.002], [-0.014, -0.098], [-0.052, -0.102]], 0.019, M.metal, 0.002);
  k.profile([[-0.052, -0.1], [-0.012, -0.096], [-0.01, -0.108], [-0.056, -0.112]], 0.023, M.polymer2, 0.002);
  k.to('action');
  k.profile([[-0.036, 0.014], [0.146, 0.014], [0.146, 0.034], [0.136, 0.044], [-0.022, 0.044], [-0.036, 0.038]], 0.026, M.A, 0.003, [], 0, 2);
  for (let i = 0; i < 7; i++) for (const s of [1, -1]) k.box([0.0022, 0.018, 0.0024], [s * 0.0135, 0.03, 0.008 + i * 0.005], M.black);
  for (const s of [1, -1]) k.box([0.0016, 0.003, 0.1], [s * 0.0138, 0.02, -0.06], M.A2);
  k.box([0.01, 0.006, 0.03], [0.005, 0.044, -0.02], M.black, undefined, 0.001);
  // tall suppressor sights so they clear the can, with fibre dots
  for (const s of [1, -1]) { k.box([0.006, 0.014, 0.008], [s * 0.0075, 0.05, 0.024], M.polymer); k.box([0.0018, 0.0018, 0.001], [s * 0.0075, SY + 0.001, 0.0195], M.glow); }
  k.box([0.005, 0.014, 0.007], [0, 0.05, -0.136], M.polymer);
  k.box([0.003, 0.003, 0.002], [0, SY + 0.0012, -0.1405], M.glow);
  return { parts: k.build(), sightY: SY + 0.002, muzzle: [0, 0.03, -0.345], port: [0.015, 0.04, -0.03], action: Action.Slide, pivot: [0, 0, 0], grab: [0.0, -0.07, 0.02], points: k.points };
}

/** Flicker: a full-auto machine pistol. Boxy slide, ported nose, long magazine, a fold-down front grip. */
export function flicker(): GunModel {
  const k = new Kit();
  const SY = 0.058, FW = 0.0145;
  k.profile([[-0.034, -0.014], [0.13, -0.014], [0.13, 0.002], [0.122, 0.014], [-0.036, 0.014]], 2 * FW, M.B, 0.003);
  pistolGrip(k, 0.03, 0.002);
  triggerGroup(k, 0.016);
  // fold-down front grip under the dust cover
  k.profile([[0.09, -0.014], [0.11, -0.014], [0.108, -0.05], [0.1, -0.056], [0.092, -0.05]], 0.02, M.grip, 0.003);
  k.tube([-0.012, -0.016, -0.1], [0.012, -0.016, -0.1], 0.004, M.steel, 0.004, 8);
  // selector switch on the slide's rear, auto mark
  k.box([0.004, 0.008, 0.012], [-FW - 0.0016, 0.006, 0.022], M.accent, undefined, 0.0012);
  k.box([0.0008, 0.0024, 0.0024], [-FW - 0.0006, 0.0, 0.012], M.dot);
  for (const s of [1, -1]) k.box([0.0016, 0.0035, 0.07], [s * (FW + 0.0006), -0.004, -0.07], M.glow);
  k.pins(0.03, -0.006, FW, 0.0016);
  k.tube([0, 0.032, 0.0], [0, 0.032, -0.146], 0.0076, M.metal, 0.0076, 12);
  pistolHands(k, [0, -0.05, 0.034], 0.03, 0.044);
  k.to('mag');
  k.mark('magWell', place([0, -0.002, 0.02]));
  // an extended magazine with a grip sleeve and a glowing counter strip
  k.profile([[-0.038, -0.002], [0.0, -0.002], [-0.022, -0.17], [-0.062, -0.174]], 0.022, M.polymer2, 0.002);
  for (let i = 0; i < 4; i++) k.box([0.024, 0.003, 0.03], [0, -0.115 - i * 0.012, 0.045 + i * 0.0018], M.polymer, [-0.13, 0, 0]);
  k.box([0.0018, 0.06, 0.004], [0.0112, -0.075, 0.03], M.glow, [-0.13, 0, 0]);
  k.profile([[-0.064, -0.172], [-0.02, -0.168], [-0.018, -0.18], [-0.066, -0.184]], 0.026, M.B, 0.002);
  k.to('action');
  k.profile([[-0.038, 0.014], [0.14, 0.014], [0.14, 0.038], [0.132, 0.048], [-0.024, 0.048], [-0.038, 0.042]], 0.03, M.A, 0.003, [], 0, 2);
  // compensator ports on top of the nose
  for (let i = 0; i < 3; i++) k.box([0.014, 0.004, 0.008], [0, 0.0485, -0.105 - i * 0.012], M.black);
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) k.box([0.0022, 0.02, 0.003], [s * 0.0156, 0.032, 0.008 + i * 0.006], M.black);
  for (const s of [1, -1]) k.profile([[0.04, 0.02], [0.13, 0.02], [0.13, 0.026], [0.04, 0.026]], 0.0016, M.B, 0, [], s * 0.0156);
  k.box([0.014, 0.006, 0.034], [0.006, 0.048, -0.02], M.black, undefined, 0.001);
  for (const s of [1, -1]) { k.box([0.006, 0.011, 0.007], [s * 0.0085, 0.0535, 0.026], M.polymer); k.box([0.0018, 0.0018, 0.001], [s * 0.0085, SY - 0.002, 0.0215], M.glow); }
  k.box([0.0055, 0.011, 0.007], [0, 0.0535, -0.132], M.polymer);
  k.box([0.0032, 0.0032, 0.002], [0, SY - 0.0005, -0.1365], M.amber);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.032, -0.155], port: [0.016, 0.044, -0.035], action: Action.Slide, pivot: [0, 0, 0], grab: [0.0, -0.09, 0.03], points: k.points };
}

/** Warden: a six-shot revolver. Gunsmoke frame, ribbed barrel, walnut grip, a cylinder that turns each shot. */
export function warden(): GunModel {
  const k = new Kit();
  const SY = 0.062, BY = 0.034; // sight line, bore height
  // frame: top strap, recoil shield, the window for the cylinder
  k.profile([[-0.05, -0.01], [0.03, -0.01], [0.03, 0.018], [0.07, 0.018], [0.07, 0.052], [-0.02, 0.054], [-0.05, 0.04]], 0.03, M.A, 0.003,
    [[[-0.012, 0.012], [0.026, 0.012], [0.026, 0.05], [-0.012, 0.05]]]);
  k.box([0.03, 0.006, 0.07], [0, 0.0525, -0.02], M.A2, undefined, 0.002);
  // barrel with a vent rib and an underlug, crowned muzzle with a glowing ring
  k.profile([[0.07, 0.016], [0.22, 0.016], [0.22, 0.05], [0.07, 0.052]], 0.026, M.A, 0.003);
  for (const s of [1, -1]) k.profile([[0.08, 0.024], [0.2, 0.024], [0.2, 0.03], [0.08, 0.03]], 0.0016, M.B, 0, [], s * 0.0133);
  for (let u = 0.085; u < 0.21; u += 0.016) k.box([0.008, 0.004, 0.008], [0, 0.054, -u], M.black);
  k.box([0.008, 0.004, 0.14], [0, 0.0565, -0.145], M.A2);
  k.tube([0, BY, -0.218], [0, BY, -0.226], 0.0105, M.steel, 0.0105, 14);
  k.ring([0, BY, -0.226], 0.006, 0.0014, M.glow, undefined, 12);
  // front blade with an amber insert, rear notch in the top strap
  k.profile([[0.205, 0.056], [0.218, 0.056], [0.216, 0.066], [0.21, 0.066]], 0.004, M.A2, 0.0008);
  k.box([0.0032, 0.0032, 0.002], [0, SY, -0.214], M.amber);
  for (const s of [1, -1]) k.box([0.005, 0.008, 0.008], [s * 0.005, 0.058, 0.035], M.A2);
  // hammer and trigger, guard
  k.profile([[-0.048, 0.03], [-0.04, 0.034], [-0.054, 0.064], [-0.066, 0.064], [-0.06, 0.05]], 0.009, M.metal, 0.0015);
  for (let i = 0; i < 3; i++) k.box([0.01, 0.0015, 0.003], [0, 0.058 - i * 0.004, 0.062 + i * 0.0015], M.black);
  k.profile([[-0.01, -0.01], [0.035, -0.01], [0.034, -0.024], [0.02, -0.04], [-0.01, -0.04]], 0.012, M.A, 0.002,
    [[[-0.004, -0.014], [0.028, -0.014], [0.026, -0.022], [0.016, -0.034], [-0.004, -0.034]]]);
  k.profile([[0.006, -0.012], [0.013, -0.012], [0.01, -0.03], [0.004, -0.028]], 0.006, M.accent, 0.001);
  // walnut grip with a brass escutcheon and a screw
  k.profile([[-0.05, -0.01], [-0.012, -0.01], [-0.022, -0.05], [-0.03, -0.1], [-0.072, -0.104], [-0.074, -0.07], [-0.062, -0.03]], 0.032, M.wood, 0.005);
  for (const s of [1, -1]) {
    k.tube([s * 0.0158, -0.055, 0.045], [s * 0.0172, -0.055, 0.045], 0.0055, M.accent, 0.0055, 10);
    for (let i = 0; i < 4; i++) k.box([0.0012, 0.003, 0.03], [s * 0.0162, -0.07 - i * 0.008, 0.05], M.woodDk, [-0.2, 0, 0]);
  }
  k.profile([[-0.073, -0.098], [-0.03, -0.096], [-0.028, -0.106], [-0.074, -0.108]], 0.034, M.metal, 0.0015);
  // cylinder release
  k.box([0.004, 0.008, 0.012], [-0.0165, 0.03, 0.04], M.steel, undefined, 0.0012);
  pistolHands(k, [0, -0.052, 0.04], 0.03, 0.044);
  // the cylinder: six chambers with flutes, turns about its own axis (pivot) each shot
  k.to('action');
  const CY = 0.03;
  k.tube([0, CY, 0.008], [0, CY, -0.034], 0.0185, M.metal, 0.0185, 18);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const y = CY + Math.sin(a) * 0.011, x = Math.cos(a) * 0.011;
    k.tube([x, y, 0.0085], [x, y, 0.009], 0.0042, M.black, 0.0042, 10);
    k.ring([x, y, 0.0086], 0.0042, 0.0009, M.brass, undefined, 10);
    const fa = a + Math.PI / 6;
    k.box([0.004, 0.004, 0.03], [Math.cos(fa) * 0.0182, CY + Math.sin(fa) * 0.0182, -0.013], M.A2, [0, 0, fa]);
  }
  k.tube([0, CY, -0.034], [0, CY, -0.04], 0.006, M.steel, 0.006, 10);
  return {
    parts: k.build(), sightY: SY, muzzle: [0, BY, -0.235], port: [0, 0, 0], action: Action.Cylinder,
    pivot: [0, CY, 0], grab: [0.0, -0.04, 0.0], points: k.points,
  };
}
