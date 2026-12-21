import { Kit, M, forearm, gripHand, place, supportHand, type V2 } from '../kit';
import { Action, type GunModel } from './types';
import { slotHole } from './tempest';

/** Rattler: the fast SMG. Angular teal shell, a slanted magazine, a stubby compensator, a side-folding stock. */
export function rattler(): GunModel {
  const k = new Kit();
  const SY = 0.074, HW = 0.022;
  // upper shell: faceted, a raised spine
  k.profile([[-0.1, -0.026], [0.13, -0.026], [0.18, -0.012], [0.18, 0.02], [0.16, 0.032], [0.02, 0.034], [-0.06, 0.034], [-0.1, 0.02]], 2 * HW, M.A, 0.004);
  k.profile([[-0.08, 0.034], [0.12, 0.034], [0.11, 0.038], [-0.07, 0.038]], 0.02, M.A2, 0.002);
  for (const s of [1, -1]) {
    k.profile([[0.02, -0.018], [0.15, -0.018], [0.17, -0.006], [0.17, 0.006], [0.03, 0.006]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    k.profile([[0.1, -0.012], [0.16, -0.012], [0.165, -0.004], [0.105, -0.004]], 0.002, M.glow, 0, [], s * (HW + 0.0012));
    k.box([0.0016, 0.003, 0.06], [s * (HW + 0.0008), 0.024, 0.03], M.glow);
    k.screw([s * (HW + 0.0004), -0.016, 0.06], 0.0026, s);
    k.screw([s * (HW + 0.0004), 0.012, -0.12], 0.0026, s);
  }
  // lower: polymer with a magwell slanted forward
  k.profile([[-0.09, -0.05], [0.14, -0.05], [0.15, -0.026], [-0.09, -0.026]], 0.04, M.B, 0.003);
  k.profile([[0.05, -0.05], [0.115, -0.05], [0.125, -0.07], [0.06, -0.07]], 0.036, M.B, 0.003);
  // short barrel and a compensator with slots on top
  k.tube([0, 0.006, -0.18], [0, 0.006, -0.25], 0.009, M.metal, 0.009, 12);
  k.box([0.028, 0.026, 0.05], [0, 0.006, -0.272], M.polymer2, undefined, 0.004);
  for (let i = 0; i < 3; i++) k.box([0.018, 0.004, 0.007], [0, 0.0195, -0.258 - i * 0.012], M.black);
  for (const s of [1, -1]) k.box([0.004, 0.012, 0.03], [s * 0.0138, 0.006, -0.272], M.black);
  // rail with a low red dot
  k.rail(-0.06, 0.14, 0.046, 0.024);
  const dz = -0.02, win = 0.012;
  k.box([0.03, 0.01, 0.036], [0, 0.051, dz], M.polymer2, undefined, 0.003);
  k.box([0.03, 0.004, 0.03], [0, SY + win + 0.002, dz], M.polymer2, undefined, 0.0015);
  for (const s of [1, -1]) k.box([0.004, 2 * win + 0.004, 0.03], [s * 0.0135, SY, dz], M.polymer2, undefined, 0.0015);
  // (no glass: the gun's material can't be see-through, and a tinted slab hid the view through the sight)
  k.box([0.0024, 0.0024, 0.0015], [0, SY, dz - 0.0105], M.dot);
  // grip, guard, trigger
  k.profile([[-0.055, -0.05], [-0.014, -0.05], [-0.026, -0.1], [-0.038, -0.136], [-0.074, -0.138], [-0.08, -0.126], [-0.066, -0.07]], 0.03, M.grip, 0.004);
  for (const s of [1, -1]) k.profile([[-0.048, -0.062], [-0.026, -0.062], [-0.034, -0.11], [-0.066, -0.126], [-0.064, -0.08]], 0.0016, { slot: M.grip.slot, shade: 1.3 }, 0, [], s * 0.0152);
  k.profile([[-0.014, -0.05], [0.044, -0.05], [0.044, -0.056], [0.012, -0.076], [-0.018, -0.076], [-0.018, -0.069], [0.008, -0.069], [0.036, -0.054], [-0.014, -0.055]], 0.012, M.polymer, 0.002);
  k.profile([[0.012, -0.052], [0.019, -0.052], [0.014, -0.068], [0.008, -0.066]], 0.006, M.accent, 0.001);
  // side-folding stock, folded along the right side
  k.box([0.026, 0.03, 0.02], [0, -0.004, 0.11], M.polymer2, undefined, 0.004);
  k.tube([0.019, -0.004, 0.11], [0.022, -0.004, 0.11], 0.007, M.accent, 0.007, 10);
  k.profile([[-0.12, -0.03], [-0.29, -0.034], [-0.3, -0.024], [-0.3, 0.012], [-0.12, 0.012]], 0.012, M.B, 0.003,
    [[[-0.15, -0.02], [-0.27, -0.022], [-0.27, 0.002], [-0.15, 0.002]]], -0.012);
  k.profile([[-0.3, -0.06], [-0.318, -0.06], [-0.318, 0.02], [-0.3, 0.02]], 0.036, M.grip, 0.004);
  // hands: right on the grip, left cupping the magwell
  k.to('rhand');
  gripHand(k, place([0, -0.094, 0.05], [-0.32, 0, 0]), 0.03, 0.04, 1);
  forearm(k, [0.03, -0.15, 0.113], [0.18, -0.36, 0.46]);
  k.to('lhand');
  supportHand(k, place([0, -0.072, -0.16]), 0.042, 0.05);
  forearm(k, [-0.045, -0.11, -0.125], [-0.26, -0.34, 0.1]);
  // magazine: slanted forward, ribbed, pink counter
  k.to('mag');
  k.mark('magWell', place([0, -0.07, -0.088]));
  k.profile([[0.062, -0.068], [0.114, -0.068], [0.134, -0.19], [0.094, -0.196]], 0.024, M.polymer2, 0.003);
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) k.box([0.0014, 0.003, 0.03], [s * 0.0125, -0.09 - i * 0.026, -0.096 - i * 0.0042], M.polymer, [0.17, 0, 0]);
  k.box([0.0018, 0.07, 0.004], [0.0122, -0.13, -0.1], M.glow, [0.17, 0, 0]);
  k.profile([[0.092, -0.194], [0.136, -0.188], [0.138, -0.2], [0.094, -0.206]], 0.028, M.A, 0.002);
  k.to('action');
  k.box([0.008, 0.012, 0.018], [0.026, 0.018, -0.05], M.accent, undefined, 0.002);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.3], port: [0.026, 0.014, -0.03], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.0, -0.08, 0.06], points: k.points };
}

/** Brawler: a semi-auto box-magazine shotgun. Graphite receiver, riot-blue panels, a ribbed handguard, ghost-ring sights. */
export function brawler(): GunModel {
  const k = new Kit();
  const SY = 0.07, HW = 0.026;
  k.profile([[-0.13, -0.034], [0.14, -0.034], [0.14, 0.028], [0.13, 0.04], [-0.11, 0.04], [-0.13, 0.024]], 2 * HW, M.A, 0.004);
  for (const s of [1, -1]) {
    k.profile([[-0.1, -0.026], [0.12, -0.026], [0.13, -0.014], [0.13, 0.02], [-0.09, 0.02], [-0.1, 0.008]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    for (const u of [-0.08, 0.1]) k.screw([s * (HW + 0.0016), -0.016, -u], 0.003, s);
    k.box([0.0016, 0.004, 0.16], [s * (HW + 0.0018), 0.03, -0.02], M.glow);
  }
  // ejection port with a big charging handle on the right
  k.box([0.004, 0.022, 0.06], [HW + 0.0004, 0.01, -0.02], M.black);
  k.tube([HW, 0.016, -0.09], [HW + 0.03, 0.016, -0.09], 0.0045, M.steel, 0.0045, 8);
  k.ball([HW + 0.032, 0.016, -0.09], 0.008, M.B, 10);
  // magwell, mag release lever
  k.profile([[0.03, -0.034], [0.13, -0.034], [0.13, -0.05], [0.03, -0.05]], 0.05, M.A2, 0.003);
  k.box([0.024, 0.008, 0.01], [0, -0.05, -0.135], M.accent, undefined, 0.002);
  // handguard: ribbed, slotted, with the barrel showing
  const holes: V2[][] = [];
  for (let u = 0.17; u < 0.36; u += 0.045) holes.push(slotHole(u + 0.015, 0.004, 0.028, 0.012));
  k.profile([[0.14, -0.036], [0.38, -0.03], [0.4, -0.02], [0.4, 0.024], [0.385, 0.034], [0.14, 0.034]], 0.056, M.polymer, 0.004, holes);
  k.tube([0, 0.006, -0.14], [0, 0.006, -0.39], 0.0155, M.metal, 0.0155, 14);
  for (let u = 0.155; u < 0.38; u += 0.022) k.box([0.06, 0.003, 0.006], [0, -0.035, -u], M.black);
  // barrel past the handguard, a breaching choke with teeth
  k.tube([0, 0.006, -0.39], [0, 0.006, -0.52], 0.0155, M.metal, 0.015, 16);
  k.tube([0, 0.006, -0.52], [0, 0.006, -0.56], 0.0185, M.polymer2, 0.0185, 16);
  for (let a = 0; a < 6; a++) {
    const r = a / 6 * Math.PI * 2;
    k.box([0.006, 0.006, 0.012], [Math.cos(r) * 0.016, 0.006 + Math.sin(r) * 0.016, -0.566], M.steelDk, [0, 0, r]);
  }
  // ghost-ring rear on the receiver, a post up front
  k.rail(-0.1, 0.12, 0.048, 0.028);
  k.profile([[-0.04, 0.048], [-0.01, 0.048], [-0.012, 0.064], [-0.038, 0.064]], 0.026, M.polymer2, 0.002);
  k.ring([0, SY, 0.025], 0.008, 0.0028, M.metal, undefined, 14);
  k.profile([[0.37, 0.034], [0.39, 0.034], [0.388, 0.062], [0.374, 0.062]], 0.012, M.polymer2, 0.0015);
  k.box([0.0035, 0.004, 0.004], [0, SY, -0.381], M.amber);
  // grip, guard, trigger, stock with a ribbed pad
  k.profile([[-0.065, -0.042], [-0.018, -0.042], [-0.03, -0.085], [-0.04, -0.13], [-0.08, -0.134], [-0.09, -0.12], [-0.076, -0.068]], 0.034, M.grip, 0.004);
  k.profile([[-0.02, -0.042], [0.045, -0.042], [0.045, -0.05], [0.012, -0.07], [-0.022, -0.07], [-0.022, -0.063], [0.006, -0.063], [0.036, -0.046], [-0.02, -0.048]], 0.012, M.polymer, 0.002);
  k.profile([[0.012, -0.044], [0.02, -0.044], [0.015, -0.062], [0.008, -0.06]], 0.006, M.accent, 0.001);
  k.profile([[-0.13, 0.03], [-0.13, -0.034], [-0.38, -0.07], [-0.4, -0.064], [-0.4, 0.034], [-0.15, 0.036]], 0.042, M.A, 0.004,
    [[[-0.17, 0.012], [-0.33, 0.016], [-0.33, -0.046], [-0.17, -0.028]]]);
  k.profile([[-0.4, -0.066], [-0.42, -0.062], [-0.42, 0.032], [-0.4, 0.036]], 0.048, M.grip, 0.004);
  for (let v = -0.056; v < 0.03; v += 0.011) k.box([0.046, 0.003, 0.003], [0, v, 0.4205], M.black);
  for (const s of [1, -1]) k.box([0.002, 0.004, 0.12], [s * 0.0212, 0.02, 0.27], M.B);
  k.to('rhand');
  gripHand(k, place([0, -0.084, 0.056], [-0.34, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.144, 0.118], [0.18, -0.36, 0.48]);
  k.to('lhand');
  supportHand(k, place([0, -0.036, -0.29]), 0.056, 0.07);
  forearm(k, [-0.05, -0.078, -0.255], [-0.28, -0.32, -0.0]);
  // box magazine: chunky, ribbed, a window showing the blue shells
  k.to('mag');
  k.mark('magWell', place([0, -0.05, -0.08]));
  k.profile([[0.036, -0.05], [0.126, -0.05], [0.13, -0.15], [0.04, -0.154]], 0.044, M.polymer2, 0.003);
  for (const s of [1, -1]) {
    k.box([0.0016, 0.07, 0.05], [s * 0.0222, -0.1, -0.084], M.polymer);
    k.box([0.0012, 0.05, 0.012], [s * 0.0232, -0.1, -0.084], M.shellRed);
  }
  k.profile([[0.038, -0.152], [0.132, -0.148], [0.134, -0.162], [0.036, -0.166]], 0.048, M.B, 0.002);
  k.to('action');
  k.box([0.004, 0.012, 0.05], [HW - 0.001, 0.01, -0.02], M.steel);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.575], port: [0.03, 0.012, -0.02], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.14, 0.2], points: k.points };
}
