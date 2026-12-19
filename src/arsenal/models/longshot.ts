import { Kit, M, forearm, gripHand, place, supportHand } from '../kit';
import { Action, type GunModel } from './types';
import { slotHole } from './tempest';

/** Longshot: the bolt-action sniper. Navy chassis, bone panels, a long scope, a big brake. */
export function longshot(): GunModel {
  const k = new Kit();
  const SY = 0.098;
  const HW = 0.025;

  // ---------------- chassis and free-floated handguard
  k.profile([[-0.14, -0.03], [0.17, -0.03], [0.17, 0.026], [0.155, 0.036], [-0.12, 0.036], [-0.14, 0.022]], 2 * HW, M.A, 0.004);
  const hg = [slotHole(0.235, -0.004, 0.08, 0.02), slotHole(0.345, -0.004, 0.08, 0.02), slotHole(0.44, -0.004, 0.06, 0.02)];
  k.profile([[0.16, -0.038], [0.5, -0.03], [0.52, -0.02], [0.52, 0.02], [0.5, 0.03], [0.16, 0.03]], 0.056, M.polymer, 0.004, hg);
  k.tube([0, 0.006, -0.17], [0, 0.006, -0.52], 0.012, M.metal, 0.0115, 14);
  for (const s of [1, -1]) {
    k.box([0.002, 0.004, 0.33], [s * 0.0292, 0.019, -0.34], M.glow);
    k.profile([[0.42, -0.02], [0.49, -0.018], [0.49, 0.014], [0.42, 0.016]], 0.002, M.B, 0, [], s * 0.029);
    // receiver side: bolt release, screws, an engraved line
    k.screw([s * (HW + 0.0004), -0.02, -0.12], 0.0028, s);
    k.screw([s * (HW + 0.0004), -0.02, 0.1], 0.0028, s);
    k.box([0.0008, 0.0016, 0.24], [s * (HW + 0.0005), 0.028, -0.01], M.A2);
    k.screw([s * 0.0285, -0.026, -0.18], 0.0026, s);
    k.screw([s * 0.0285, -0.026, -0.5], 0.0026, s);
  }
  // bolt raceway and the ejection port on the right
  k.box([0.004, 0.022, 0.09], [HW + 0.0003, 0.012, -0.0], M.black);
  // magazine well and release lever
  k.profile([[0.03, -0.03], [0.12, -0.03], [0.12, -0.04], [0.03, -0.04]], 0.046, M.A2, 0.002);
  k.box([0.016, 0.006, 0.012], [0, -0.042, -0.125], M.metal, undefined, 0.002);
  // folded bipod legs and their mount
  for (const s of [1, -1]) {
    k.tube([s * 0.012, -0.043, -0.48], [s * 0.012, -0.043, -0.3], 0.0042, M.metal, 0.004, 8);
    k.tube([s * 0.012, -0.043, -0.3], [s * 0.012, -0.043, -0.285], 0.0055, M.grip, 0.0055, 8);
  }
  k.box([0.036, 0.014, 0.026], [0, -0.04, -0.49], M.polymer2, undefined, 0.003);
  k.tube([-0.02, -0.04, -0.49], [0.02, -0.04, -0.49], 0.004, M.steel, 0.004, 8);

  // ---------------- barrel and a big brake
  k.tube([0, 0.006, -0.52], [0, 0.006, -0.73], 0.012, M.metal, 0.0105, 14);
  for (let z = -0.56; z > -0.72; z -= 0.022) k.ring([0, 0.006, z], 0.0108, 0.0014, M.metalHi, undefined, 12);
  k.box([0.04, 0.026, 0.07], [0, 0.006, -0.765], M.polymer2, undefined, 0.004);
  for (const z of [-0.748, -0.768, -0.788]) for (const s of [1, -1]) k.box([0.006, 0.02, 0.009], [s * 0.019, 0.006, z], M.black);
  k.box([0.042, 0.004, 0.072], [0, 0.0205, -0.765], M.accent, undefined, 0.001);
  k.ring([0, 0.006, -0.8], 0.009, 0.003, M.steel, undefined, 14);

  // ---------------- stock: bone with a thumbhole, adjustable cheek piece, ribbed pad
  k.profile([[-0.13, 0.03], [-0.13, -0.03], [-0.07, -0.04], [-0.08, -0.08], [-0.095, -0.13], [-0.14, -0.135], [-0.15, -0.09],
    [-0.42, -0.09], [-0.44, -0.084], [-0.44, 0.03], [-0.18, 0.034]], 0.044, M.B, 0.005,
  [[[-0.17, -0.03], [-0.2, -0.08], [-0.34, -0.075], [-0.34, -0.04]]]);
  k.profile([[-0.2, 0.034], [-0.38, 0.032], [-0.38, 0.05], [-0.2, 0.052]], 0.034, M.A, 0.004);
  for (const s of [1, -1]) {
    k.tube([s * 0.0004, 0.034, 0.25], [s * 0.0004, 0.044, 0.25], 0.0035, M.steel, 0.0035, 8);
    k.tube([s * 0.0004, 0.034, 0.33], [s * 0.0004, 0.044, 0.33], 0.0035, M.steel, 0.0035, 8);
    for (let i = 0; i < 4; i++) k.box([0.0012, 0.004, 0.024], [s * 0.0222, -0.05 - i * 0.012, 0.11 + i * 0.004], M.B2, [-0.25, 0, 0]);
  }
  k.tube([0.024, 0.02, 0.29], [0.034, 0.02, 0.29], 0.006, M.accent, 0.006, 10);
  k.profile([[-0.44, -0.086], [-0.46, -0.08], [-0.46, 0.028], [-0.44, 0.032]], 0.05, M.grip, 0.004);
  for (let v = -0.076; v < 0.024; v += 0.012) k.box([0.048, 0.0035, 0.003], [0, v, 0.4605], M.black);
  k.ring([0, -0.09, 0.4], 0.008, 0.002, M.metal, [0, Math.PI / 2, 0], 10);
  // guard and trigger
  k.profile([[-0.04, -0.03], [0.03, -0.03], [0.03, -0.038], [0.0, -0.06], [-0.04, -0.06], [-0.04, -0.053], [-0.006, -0.053], [0.022, -0.036], [-0.04, -0.038]], 0.012, M.polymer, 0.002);
  k.profile([[-0.006, -0.032], [0.001, -0.032], [-0.003, -0.05], [-0.009, -0.048]], 0.006, M.accent, 0.001);

  // ---------------- rail, rings, scope
  k.rail(-0.1, 0.3, 0.046, 0.028);
  for (const u of [-0.02, 0.17]) {
    k.box([0.03, 0.03, 0.02], [0, 0.062, -u], M.polymer2, undefined, 0.003);
    k.ring([0, SY, -u], 0.0215, 0.004, M.polymer2, undefined, 18);
    for (const s of [1, -1]) k.screw([s * 0.0155, 0.06, -u], 0.0024, s);
  }
  k.tube([0, SY, 0.06], [0, SY, -0.25], 0.017, M.polymer, 0.017, 20);
  k.tube([0, SY, -0.25], [0, SY, -0.3], 0.018, M.A, 0.027, 20);
  k.tube([0, SY, -0.3], [0, SY, -0.34], 0.027, M.A, 0.027, 20);
  k.ring([0, SY, -0.338], 0.027, 0.003, M.accent, undefined, 20);
  k.tube([0, SY, 0.06], [0, SY, 0.09], 0.017, M.A, 0.022, 20);
  k.tube([0, SY, 0.09], [0, SY, 0.12], 0.022, M.grip, 0.022, 20);
  for (let z = 0.095; z < 0.12; z += 0.006) k.ring([0, SY, z], 0.0222, 0.0012, M.polymerDk, undefined, 18);
  k.tube([0, SY, -0.341], [0, SY, -0.343], 0.024, M.lens, 0.024, 20);
  k.tube([0, SY, 0.118], [0, SY, 0.121], 0.019, M.lens, 0.019, 18);
  // turrets: elevation on top, windage on the right, parallax on the left, each knurled with an accent cap
  const turret = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    k.tube(a, b, 0.011, M.polymer2, 0.011, 14);
    k.tube(b, c, 0.0115, M.accent, 0.0115, 14);
  };
  turret([0, SY + 0.016, -0.08], [0, SY + 0.032, -0.08], [0, SY + 0.036, -0.08]);
  turret([0.016, SY, -0.08], [0.032, SY, -0.08], [0.036, SY, -0.08]);
  turret([-0.016, SY, -0.08], [-0.03, SY, -0.08], [-0.033, SY, -0.08]);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    k.box([0.0016, 0.012, 0.0016], [Math.cos(a) * 0.0112, SY + 0.024, -0.08 + Math.sin(a) * 0.0112], M.polymerDk);
  }
  k.box([0.004, 0.004, 0.002], [0.0012, SY + 0.0365, -0.0805], M.glow);
  // power ring with a throw lever
  k.ring([0, SY, 0.075], 0.0175, 0.002, M.accent, undefined, 18);
  k.box([0.004, 0.012, 0.004], [0.012, SY + 0.016, 0.075], M.polymer2, [0, 0, -0.6], 0.001);

  // ---------------- hands
  k.to('rhand');
  gripHand(k, place([0, -0.085, 0.105], [-0.33, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.145, 0.17], [0.18, -0.36, 0.52]);
  k.to('lhand');
  supportHand(k, place([0, -0.042, -0.33]), 0.056, 0.06);
  forearm(k, [-0.05, -0.085, -0.295], [-0.28, -0.32, -0.04]);

  // ---------------- magazine
  k.to('mag');
  k.mark('magWell', place([0, -0.03, -0.075]));
  k.profile([[0.04, -0.03], [0.11, -0.03], [0.112, -0.085], [0.04, -0.085]], 0.034, M.polymer2, 0.003);
  for (const s of [1, -1]) k.box([0.0015, 0.03, 0.05], [s * 0.0172, -0.058, -0.076], M.polymer);
  k.profile([[0.038, -0.083], [0.114, -0.083], [0.116, -0.09], [0.112, -0.096], [0.038, -0.096]], 0.038, M.accent, 0.002);

  // ---------------- bolt: body, handle out to the right with a knob, turns about the bore
  k.to('action');
  k.tube([0.0, 0.012, 0.02], [0.0, 0.012, 0.1], 0.012, M.steel, 0.012, 14);
  for (let z = 0.03; z < 0.09; z += 0.012) k.box([0.0035, 0.003, 0.008], [0, 0.0245, z], M.steelDk);
  k.tube([0.0, 0.012, 0.1], [0.0, 0.012, 0.115], 0.0135, M.A, 0.0125, 14);
  k.tube([0.008, 0.012, 0.03], [0.048, -0.004, 0.035], 0.0045, M.steel, 0.0045, 8);
  k.ball([0.05, -0.006, 0.035], 0.0125, M.A, 12);
  return {
    parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.82], port: [0.03, 0.02, 0.0], action: Action.Bolt,
    pivot: [0, 0.012, 0], grab: [0.01, -0.055, 0.25], points: k.points,
  };
}
