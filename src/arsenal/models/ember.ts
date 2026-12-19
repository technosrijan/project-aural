import { Kit, M, forearm, gripHand, place } from '../kit';
import { Action, type GunModel } from './types';

/** Ember: the free sidearm. Tan polymer frame, dark slide with windows over a gold barrel, ember glow. */
export function ember(): GunModel {
  const k = new Kit();
  const SY = 0.057;
  const FW = 0.013; // half width of the frame

  // ---------------- frame: rail, raked grip, beavertail
  k.profile([[-0.032, -0.012], [0.15, -0.012], [0.15, 0.002], [0.142, 0.014], [-0.034, 0.014]], 2 * FW, M.B, 0.003);
  k.rail(0.085, 0.14, -0.012, 0.02, M.B2, M.B);
  k.profile([[-0.042, 0.0], [0.008, 0.0], [-0.008, -0.06], [-0.012, -0.105], [-0.06, -0.11], [-0.064, -0.02]], 0.028, M.grip, 0.004);
  // stippled side panels and a thumb shelf
  for (const s of [1, -1]) {
    k.profile([[-0.036, -0.014], [-0.006, -0.014], [-0.014, -0.06], [-0.016, -0.096], [-0.054, -0.1], [-0.056, -0.03]], 0.0016, { slot: M.grip.slot, shade: 1.3 }, 0, [], s * 0.0142);
    for (let i = 0; i < 5; i++) k.box([0.0014, 0.0032, 0.03], [s * 0.0152, -0.034 - i * 0.012, 0.033 + i * 0.0026], M.grip, [-0.2, 0, 0]);
  }
  k.profile([[-0.034, 0.002], [-0.058, -0.006], [-0.064, -0.016], [-0.042, -0.01]], 0.026, M.B, 0.003);
  // grip cap
  k.profile([[-0.066, -0.104], [-0.01, -0.1], [-0.008, -0.112], [-0.066, -0.118]], 0.03, M.accent, 0.002);
  // trigger guard (square front), trigger with a safety blade
  k.profile([[0.002, -0.012], [0.066, -0.012], [0.066, -0.026], [0.06, -0.036], [0.044, -0.046], [0.002, -0.046]], 0.014, M.B, 0.002,
    [[[0.008, -0.017], [0.056, -0.017], [0.054, -0.03], [0.04, -0.04], [0.008, -0.04]]]);
  k.profile([[0.02, -0.014], [0.028, -0.014], [0.026, -0.024], [0.024, -0.034], [0.017, -0.032], [0.019, -0.022]], 0.007, M.accent, 0.001);
  k.box([0.0022, 0.012, 0.003], [0, -0.025, -0.0245], M.black);
  // slide stop lever and takedown lever (left), magazine release (both)
  k.profile([[0.0, 0.004], [0.05, 0.004], [0.052, 0.0], [0.004, -0.002]], 0.003, M.metal, 0.0008, [], -FW - 0.0012);
  k.box([0.003, 0.006, 0.012], [-FW - 0.0016, 0.006, -0.064], M.metal, undefined, 0.001);
  for (const s of [1, -1]) k.box([0.003, 0.008, 0.006], [s * (FW + 0.0005), -0.006, -0.0], M.polymer2, undefined, 0.0012);
  k.pins(0.03, -0.004, FW, 0.0016);
  k.pins(-0.018, -0.006, FW, 0.0016);
  // ember glow under the rail
  for (const s of [1, -1]) k.box([0.0016, 0.0035, 0.05], [s * (FW + 0.0006), -0.005, -0.11], M.glow);

  // ---------------- barrel: gold, shows in the port and through the slide windows; recoil guide at the muzzle
  k.tube([0, 0.03, 0.01], [0, 0.03, -0.152], 0.0078, M.accent, 0.0078, 12);
  k.box([0.016, 0.012, 0.03], [0, 0.036, -0.02], M.accent, undefined, 0.002);
  k.tube([0, 0.006, -0.12], [0, 0.006, -0.152], 0.0048, M.metal, 0.0048, 10);

  // ---------------- hands
  k.to('rhand');
  gripHand(k, place([0, -0.05, 0.034], [-0.25, 0, 0]), 0.028, 0.042, 1);
  forearm(k, [0.026, -0.108, 0.1], [0.16, -0.34, 0.44]);
  k.to('lhand');
  gripHand(k, place([-0.004, -0.06, 0.02], [-0.25, 0, 0]), 0.05, 0.05, -1, 3, false);
  forearm(k, [-0.04, -0.11, 0.075], [-0.2, -0.34, 0.42]);

  // ---------------- magazine with a polymer base pad
  k.to('mag');
  k.mark('magWell', place([0, -0.002, 0.02]));
  k.profile([[-0.038, -0.002], [0.0, -0.002], [-0.014, -0.098], [-0.052, -0.102]], 0.02, M.metal, 0.002);
  k.profile([[-0.052, -0.1], [-0.012, -0.096], [-0.01, -0.108], [-0.056, -0.112]], 0.024, M.polymer2, 0.002);
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) k.box([0.0012, 0.003, 0.003], [s * 0.01, -0.03 - i * 0.02, 0.018 + i * 0.0035], M.black);

  // ---------------- slide: windows, serrations, sights with glowing dots
  k.to('action');
  k.profile([[-0.036, 0.014], [0.156, 0.014], [0.156, 0.034], [0.144, 0.046], [-0.022, 0.046], [-0.036, 0.04]], 0.028, M.A, 0.003, [], 0, 2);
  // top windows (cut as a lighter-edged dark recess over the gold barrel)
  k.box([0.012, 0.004, 0.042], [0, 0.0465, -0.09], M.black, undefined, 0.001);
  k.box([0.0075, 0.003, 0.036], [0, 0.0475, -0.09], M.accent);
  // rear and front cocking serrations
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) k.box([0.0022, 0.02, 0.0028], [s * 0.0145, 0.031, 0.008 + i * 0.0055], M.black);
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) k.box([0.0022, 0.014, 0.0026], [s * 0.0145, 0.03, -0.125 - i * 0.0055], M.black);
  for (const s of [1, -1]) k.box([0.0016, 0.0035, 0.1], [s * 0.0148, 0.02, -0.06], M.glow);
  // ejection port and extractor
  k.box([0.012, 0.006, 0.034], [0.006, 0.046, -0.02], M.black, undefined, 0.001);
  k.box([0.002, 0.005, 0.018], [0.0146, 0.037, -0.008], M.metal);
  // sights: rear notch with two dots, front post with one
  for (const s of [1, -1]) {
    k.box([0.007, 0.011, 0.008], [s * 0.0085, 0.0515, 0.024], M.polymer);
    k.box([0.0018, 0.0018, 0.001], [s * 0.0085, SY - 0.002, 0.0195], M.glow);
  }
  k.box([0.0055, 0.011, 0.007], [0, 0.0515, -0.146], M.polymer);
  k.box([0.0032, 0.0032, 0.002], [0, SY - 0.0005, -0.1505], M.amber);
  // nose chamfer plate
  k.box([0.031, 0.003, 0.03], [0, 0.0145, -0.135], M.accent);

  return {
    parts: k.build(), sightY: SY, muzzle: [0, 0.03, -0.17], port: [0.016, 0.042, -0.035], action: Action.Slide,
    pivot: [0, 0, 0], grab: [0.0, -0.07, 0.02], points: k.points,
  };
}
