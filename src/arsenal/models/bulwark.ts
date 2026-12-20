import { Kit, M, forearm, gripHand, place, supportHand, type V2 } from '../kit';
import { Action, type GunModel } from './types';

/** Bulwark: the pump shotgun. Graphite receiver with oxblood panels, walnut furniture, a side saddle of shells. */
export function bulwark(): GunModel {
  const k = new Kit();
  const SY = 0.056;
  const HW = 0.025;

  // ---------------- receiver
  k.profile([[-0.13, -0.034], [0.11, -0.034], [0.11, 0.024], [0.1, 0.036], [-0.11, 0.036], [-0.13, 0.02]], 2 * HW, M.A, 0.004);
  for (const s of [1, -1]) {
    k.profile([[-0.1, -0.024], [0.08, -0.024], [0.09, -0.012], [0.09, 0.016], [-0.08, 0.016], [-0.1, 0.004]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    // engraved border lines on the panel
    k.box([0.0008, 0.0016, 0.17], [s * (HW + 0.0018), 0.012, 0.005], M.accent);
    k.box([0.0008, 0.0016, 0.17], [s * (HW + 0.0018), -0.02, 0.01], M.accent);
    for (const u of [-0.09, 0.08]) k.tube([s * (HW - 0.0005), -0.018, -u], [s * (HW + 0.004), -0.018, -u], 0.0038, M.accent, 0.0034, 8);
    k.pins(0.02, -0.026, HW, 0.002);
  }
  // loading port underneath, ejection port on the right, shell lifter
  k.box([0.028, 0.004, 0.09], [0, -0.0345, -0.0], M.black);
  k.box([0.003, 0.022, 0.06], [HW + 0.0003, 0.012, -0.02], M.black);
  k.box([0.022, 0.003, 0.07], [0, -0.034, 0.004], M.metal);
  // safety button behind the trigger, slide release ahead of the guard
  k.tube([-HW - 0.002, -0.03, 0.028], [HW + 0.002, -0.03, 0.028], 0.0042, M.dot, 0.0042, 10);
  k.box([0.004, 0.008, 0.012], [-HW - 0.001, -0.03, -0.05], M.metal, undefined, 0.001);

  // ---------------- side saddle: four shells on the left
  k.box([0.008, 0.042, 0.092], [-HW - 0.006, 0.0, 0.0], M.grip, undefined, 0.002);
  for (let i = 0; i < 4; i++) {
    const z = -0.034 + i * 0.022;
    k.tube([-HW - 0.012, -0.014, z], [-HW - 0.012, 0.016, z], 0.0085, M.shellRed, 0.0085, 12);
    k.tube([-HW - 0.012, 0.016, z], [-HW - 0.012, 0.027, z], 0.0091, M.brass, 0.0091, 12);
    k.ring([-HW - 0.012, 0.0275, z], 0.0074, 0.0014, M.brass, [Math.PI / 2, 0, 0], 12);
    for (const y of [-0.004, 0.008]) k.box([0.0015, 0.002, 0.002], [-HW - 0.0204, y, z], M.black);
  }

  // ---------------- ventilated rib with a glowing bead
  k.profile([[0.1, 0.03], [0.64, 0.03], [0.64, 0.037], [0.1, 0.037]], 0.012, M.polymer, 0.001);
  for (let u = 0.14; u < 0.62; u += 0.04) k.box([0.008, 0.008, 0.006], [0, 0.026, -u], M.polymer);
  k.box([0.012, 0.006, 0.012], [0, 0.04, 0.08], M.polymer, undefined, 0.002);
  k.box([0.003, 0.003, 0.012], [0, 0.044, 0.08], M.glow);
  k.ring([0, SY - 0.004, -0.635], 0.0045, 0.0015, M.metal, undefined, 10);
  k.tube([0, 0.036, -0.635], [0, SY - 0.003, -0.635], 0.0035, M.amber, 0.0035, 8);

  // ---------------- barrel, magazine tube, band, choke
  k.tube([0, 0.012, -0.11], [0, 0.012, -0.64], 0.015, M.metal, 0.015, 16);
  k.tube([0, -0.024, -0.11], [0, -0.024, -0.56], 0.013, M.polymer2, 0.013, 14);
  k.tube([0, -0.024, -0.56], [0, -0.024, -0.575], 0.0135, M.steel, 0.0125, 14);
  k.tube([0, 0.0, -0.546], [0, 0.0, -0.566], 0.0345, M.accent, 0.0345, 16, true);
  k.box([0.03, 0.04, 0.018], [0, -0.006, -0.556], M.polymer2, undefined, 0.004);
  k.screw([0.0155, -0.006, -0.556], 0.003, 1);
  k.tube([0, 0.012, -0.64], [0, 0.012, -0.66], 0.0175, M.steelDk, 0.0175, 16);
  for (let a = 0; a < 6; a++) {
    const r = a / 6 * Math.PI * 2;
    k.box([0.0035, 0.0035, 0.014], [Math.cos(r) * 0.0172, 0.012 + Math.sin(r) * 0.0172, -0.652], M.black, [0, 0, r]);
  }
  k.ring([0, 0.012, -0.66], 0.0125, 0.0035, M.steel, undefined, 14);

  // ---------------- guard, trigger
  k.profile([[-0.03, -0.034], [0.04, -0.034], [0.04, -0.042], [0.01, -0.064], [-0.03, -0.064], [-0.03, -0.057], [0.004, -0.057], [0.032, -0.04], [-0.03, -0.042]], 0.012, M.polymer, 0.002);
  k.profile([[0.005, -0.036], [0.012, -0.036], [0.008, -0.054], [0.002, -0.052]], 0.006, M.accent, 0.001);

  // ---------------- walnut stock: pistol grip with checkering, ribbed pad, oxblood inlay
  k.profile([[-0.12, 0.024], [-0.12, -0.034], [-0.045, -0.04], [-0.06, -0.08], [-0.075, -0.12], [-0.115, -0.125], [-0.13, -0.09],
    [-0.4, -0.09], [-0.42, -0.085], [-0.42, 0.024], [-0.3, 0.034], [-0.13, 0.032]], 0.044, M.wood, 0.005);
  for (const s of [1, -1]) {
    // checkering: a diamond grid on the grip
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
      k.box([0.0012, 0.0045, 0.0045], [s * 0.0222, -0.05 - i * 0.012, 0.07 + j * 0.0085 + (i % 2) * 0.004], M.woodDk, [Math.PI / 4, 0, 0]);
    }
    k.profile([[-0.17, -0.03], [-0.36, -0.05], [-0.37, -0.04], [-0.17, -0.02]], 0.002, M.B, 0, [], s * 0.0232);
    k.profile([[-0.17, -0.016], [-0.33, -0.032], [-0.335, -0.028], [-0.17, -0.012]], 0.002, M.accent, 0, [], s * 0.0238);
  }
  k.profile([[-0.42, -0.088], [-0.44, -0.084], [-0.44, 0.022], [-0.42, 0.026]], 0.05, M.grip, 0.004);
  for (let v = -0.078; v < 0.02; v += 0.012) k.box([0.048, 0.0035, 0.003], [0, v, 0.4405], M.black);
  k.box([0.048, 0.004, 0.012], [0, -0.06, 0.41], M.accent);
  k.ring([0, -0.09, 0.36], 0.008, 0.002, M.metal, [0, Math.PI / 2, 0], 10);

  // ---------------- hands
  k.to('rhand');
  gripHand(k, place([0, -0.08, 0.086], [-0.4, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.14, 0.15], [0.18, -0.36, 0.5]);

  // ---------------- pump: grooved walnut, with the left hand on it
  k.to('action');
  const grooves: V2[] = [[0.2, -0.046], [0.36, -0.046], [0.37, -0.036], [0.37, 0.0], [0.36, 0.008], [0.2, 0.008], [0.19, 0.0], [0.19, -0.036]];
  k.profile(grooves, 0.046, M.woodDk, 0.006);
  for (let u = 0.21; u < 0.36; u += 0.018) k.box([0.05, 0.004, 0.006], [0, -0.046, -u], M.black);
  for (const s of [1, -1]) for (let u = 0.21; u < 0.36; u += 0.018) k.box([0.003, 0.04, 0.005], [s * 0.0236, -0.02, -u], M.woodDk);
  k.box([0.05, 0.006, 0.01], [0, -0.019, -0.195], M.accent, undefined, 0.002);
  k.box([0.05, 0.006, 0.01], [0, -0.019, -0.365], M.accent, undefined, 0.002);
  for (const s of [1, -1]) k.tube([s * 0.008, -0.02, -0.19], [s * 0.008, -0.02, -0.08], 0.0022, M.steel, 0.0022, 6);
  // the left hand rides the pump (the game moves it with the action)
  k.to('lhand');
  supportHand(k, place([0, -0.048, -0.28]), 0.048, 0.05);
  forearm(k, [-0.05, -0.09, -0.245], [-0.28, -0.34, 0.0]);
  return {
    parts: k.build(), sightY: SY, muzzle: [0, 0.012, -0.67], port: [0.03, 0.01, -0.02], action: Action.Pump,
    pivot: [0, 0, 0], points: k.points,
  };
}
