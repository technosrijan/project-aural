import { Kit, M, forearm, gripHand, place, type V2 } from '../kit';
import { Action, type GunModel } from './types';

/** Hornet: the all-round SMG. Olive wedge body, graphite lower, vented shroud, compact red dot. */
export function hornet(): GunModel {
  const k = new Kit();
  const SY = 0.078;
  const HW = 0.025;

  // ---------------- body and lower
  k.profile([[-0.11, -0.028], [0.16, -0.028], [0.2, -0.008], [0.2, 0.024], [0.18, 0.036], [-0.09, 0.036], [-0.11, 0.022]], 2 * HW, M.A, 0.004);
  k.profile([[-0.1, -0.05], [0.15, -0.05], [0.16, -0.028], [-0.1, -0.028]], 0.046, M.B, 0.003);
  for (const s of [1, -1]) {
    // recessed side panel with a grip texture, glow accents
    k.profile([[-0.06, 0.004], [0.12, 0.004], [0.13, 0.014], [-0.05, 0.014]], 0.002, M.grip, 0, [], s * (HW + 0.0006));
    for (let u = -0.05; u < 0.12; u += 0.012) k.box([0.0012, 0.008, 0.002], [s * (HW + 0.0016), 0.009, -u], M.polymerDk);
    k.profile([[0.135, -0.004], [0.175, -0.004], [0.185, 0.008], [0.145, 0.008]], 0.002, M.glow, 0, [], s * (HW + 0.0006));
    k.box([0.0018, 0.004, 0.09], [s * 0.0238, -0.039, -0.03], M.glow);
    // charging slot along the left
    if (s < 0) k.box([0.002, 0.005, 0.12], [-HW - 0.0004, 0.022, -0.06], M.black);
    k.screw([s * (HW + 0.0004), -0.016, 0.07], 0.0028, s);
    k.screw([s * (HW + 0.0004), -0.016, -0.14], 0.0028, s);
  }
  // selector with ambidextrous levers and marks
  for (const s of [1, -1]) {
    k.tube([s * 0.023, -0.04, 0.045], [s * 0.0265, -0.04, 0.045], 0.0055, M.metal, 0.0055, 10);
    k.box([0.0025, 0.0035, 0.016], [s * 0.027, -0.04, 0.04], M.metal, [0.4, 0, 0], 0.001);
  }
  k.box([0.0008, 0.0022, 0.0022], [-0.0234, -0.034, 0.045], M.amber);
  k.box([0.0008, 0.0022, 0.0022], [-0.0234, -0.046, 0.036], M.dot);
  // magazine release paddle behind the magwell
  k.box([0.018, 0.008, 0.006], [0, -0.054, -0.054], M.polymer2, undefined, 0.002);

  // ---------------- shroud with round vents, barrel, flash hider
  const holes: V2[][] = [];
  for (let u = 0.215; u < 0.3; u += 0.022) {
    const c: V2[] = [];
    for (let a = 0; a < 8; a++) c.push([u + 0.007 * Math.cos(a / 8 * Math.PI * 2), 0.008 + 0.007 * Math.sin(a / 8 * Math.PI * 2)]);
    holes.push(c);
  }
  k.profile([[0.2, -0.012], [0.31, -0.008], [0.312, 0.0], [0.312, 0.022], [0.31, 0.024], [0.2, 0.028]], 0.038, M.polymer2, 0.003, holes);
  k.tube([0, 0.008, -0.2], [0, 0.008, -0.345], 0.009, M.metal);
  k.tube([0, 0.008, -0.345], [0, 0.008, -0.378], 0.0125, M.accent, 0.012, 10);
  for (let a = 0; a < 4; a++) {
    const r = a / 4 * Math.PI * 2 + Math.PI / 4;
    k.box([0.0035, 0.0035, 0.02], [Math.cos(r) * 0.0115, 0.008 + Math.sin(r) * 0.0115, -0.368], M.black, [0, 0, r]);
  }
  k.ring([0, 0.008, -0.378], 0.0085, 0.0025, M.steel, undefined, 12);

  // ---------------- rail and red dot: housing, hood, tinted glass, glowing dot
  k.rail(-0.08, 0.17, 0.044, 0.026);
  const dz = -0.03, win = 0.013;
  k.box([0.034, 0.012, 0.044], [0, 0.05, dz], M.polymer2, undefined, 0.003);
  k.box([0.036, 0.0045, 0.034], [0, SY + win + 0.002, dz], M.polymer2, undefined, 0.0015);
  for (const s of [1, -1]) k.box([0.0045, 2 * win + 0.004, 0.034], [s * 0.0155, SY, dz], M.polymer2, undefined, 0.0015);
  // (no glass: the gun's material can't be see-through, and a tinted slab hid the view through the sight)
  k.box([0.0026, 0.0026, 0.0015], [0, SY, dz - 0.0125], M.dot);
  k.box([0.034, 0.003, 0.004], [0, SY - win, dz + 0.015], M.A);
  k.tube([0.019, SY + 0.004, dz], [0.024, SY + 0.004, dz], 0.005, M.accent, 0.005, 10);
  k.tube([0, SY + win + 0.004, dz - 0.004], [0, SY + win + 0.0075, dz - 0.004], 0.0045, M.polymer, 0.0045, 10);

  // ---------------- grip, guard, trigger, vertical foregrip
  k.profile([[-0.06, -0.05], [-0.018, -0.05], [-0.03, -0.1], [-0.042, -0.138], [-0.078, -0.14], [-0.086, -0.128], [-0.07, -0.07]], 0.03, M.grip, 0.004);
  for (const s of [1, -1]) k.profile([[-0.052, -0.062], [-0.03, -0.062], [-0.038, -0.11], [-0.07, -0.128], [-0.068, -0.08]], 0.0016, { slot: M.grip.slot, shade: 1.3 }, 0, [], s * 0.0152);
  k.profile([[-0.018, -0.05], [0.04, -0.05], [0.04, -0.056], [0.008, -0.076], [-0.022, -0.076], [-0.022, -0.069], [0.004, -0.069], [0.032, -0.054], [-0.018, -0.055]], 0.012, M.polymer, 0.002);
  k.profile([[0.008, -0.052], [0.015, -0.052], [0.01, -0.068], [0.004, -0.066]], 0.006, M.accent, 0.001);
  k.profile([[0.205, -0.012], [0.24, -0.012], [0.236, -0.09], [0.226, -0.1], [0.212, -0.1], [0.205, -0.09]], 0.028, M.grip, 0.004);
  for (let i = 0; i < 4; i++) k.box([0.03, 0.004, 0.004], [0, -0.03 - i * 0.016, -0.2045], M.polymerDk);
  k.box([0.03, 0.006, 0.034], [0, -0.098, -0.219], M.A, undefined, 0.002);

  // ---------------- folding wire stock
  for (const s of [1, -1]) k.tube([s * 0.014, 0.012, 0.11], [s * 0.014, -0.01, 0.31], 0.0045, M.metal, 0.0045, 8);
  k.profile([[-0.3, -0.07], [-0.322, -0.07], [-0.322, 0.022], [-0.3, 0.022]], 0.04, M.grip, 0.004);
  for (let v = -0.06; v < 0.02; v += 0.012) k.box([0.038, 0.0025, 0.003], [0, v, 0.3225], M.black);
  k.profile([[-0.12, -0.044], [-0.3, -0.055], [-0.3, -0.045], [-0.12, -0.034]], 0.01, M.polymer2, 0.002);
  k.box([0.03, 0.03, 0.016], [0, 0.0, 0.112], M.polymer2, undefined, 0.004);
  k.tube([0.016, 0.0, 0.112], [0.019, 0.0, 0.112], 0.006, M.accent, 0.006, 10);

  // ---------------- hands
  k.to('rhand');
  gripHand(k, place([0, -0.094, 0.052], [-0.32, 0, 0]), 0.03, 0.04, 1);
  forearm(k, [0.03, -0.15, 0.115], [0.18, -0.36, 0.46]);
  k.to('lhand');
  gripHand(k, place([0, -0.06, -0.222], [-0.05, 0, 0]), 0.028, 0.035, -1, 4, false);
  forearm(k, [-0.03, -0.085, -0.17], [-0.26, -0.34, 0.08]);

  // ---------------- straight magazine with ribs and a glow counter
  k.to('mag');
  k.mark('magWell', place([0, -0.05, -0.08]));
  k.profile([[0.06, -0.05], [0.1, -0.05], [0.104, -0.17], [0.064, -0.17]], 0.026, M.polymer2, 0.003);
  for (const s of [1, -1]) for (let i = 0; i < 5; i++) k.box([0.0016, 0.0035, 0.034], [s * 0.0135, -0.065 - i * 0.022, -0.082], M.polymer);
  k.profile([[0.06, -0.168], [0.108, -0.168], [0.11, -0.176], [0.106, -0.182], [0.06, -0.182]], 0.03, M.A, 0.002);
  k.box([0.002, 0.07, 0.006], [0.0135, -0.11, -0.082], M.glow);

  k.to('action');
  k.box([0.006, 0.01, 0.016], [-0.028, 0.022, -0.12], M.accent, undefined, 0.002);
  return {
    parts: k.build(), sightY: SY, muzzle: [0, 0.008, -0.39], port: [0.03, 0.018, -0.04], action: Action.Carrier,
    pivot: [0, 0, 0], grab: [0.01, -0.11, 0.14], points: k.points,
  };
}
