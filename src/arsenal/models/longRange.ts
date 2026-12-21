import { Kit, M, forearm, gripHand, place, supportHand, type V2 } from '../kit';
import { Action, type GunModel } from './types';
import { slotHole } from './tempest';

/** The usual rifle hold: right hand on a raked grip at (gu, gv), left hand under the handguard at u. */
function rifleHands(k: Kit, grip: [number, number, number], support: [number, number, number], supW = 0.054, supH = 0.07): void {
  k.to('rhand');
  gripHand(k, place(grip, [-0.34, 0, 0]), 0.032, 0.042, 1);
  forearm(k, [0.03, grip[1] - 0.06, grip[2] + 0.06], [0.18, -0.36, 0.46]);
  k.to('lhand');
  supportHand(k, place(support), supW, supH);
  forearm(k, [-0.05, support[1] - 0.04, support[2] + 0.035], [-0.28, -0.32, -0.02]);
  k.to('body');
}

function rifleGrip(k: Kit, m = M.grip): void {
  k.profile([[-0.065, -0.045], [-0.018, -0.045], [-0.03, -0.085], [-0.026, -0.098], [-0.038, -0.135], [-0.08, -0.14], [-0.09, -0.128], [-0.076, -0.07]], 0.032, m, 0.004);
  for (const s of [1, -1]) k.profile([[-0.058, -0.06], [-0.032, -0.06], [-0.038, -0.12], [-0.07, -0.124], [-0.074, -0.08]], 0.0016, { slot: m.slot, shade: 1.25 }, 0, [], s * 0.0162);
  k.profile([[-0.02, -0.046], [0.045, -0.046], [0.045, -0.054], [0.01, -0.075], [-0.022, -0.075], [-0.022, -0.068], [0.004, -0.068], [0.036, -0.05], [-0.02, -0.052]], 0.012, M.polymer, 0.002);
  k.profile([[0.012, -0.048], [0.02, -0.048], [0.016, -0.058], [0.014, -0.066], [0.008, -0.064], [0.01, -0.056]], 0.006, M.accent, 0.001);
}

/** A compact optic: a tube with a lens at each end and an adjustment turret; ADS looks through it at sightY. */
function optic(k: Kit, sy: number, z0: number, z1: number, r: number, body = M.polymer2): void {
  k.tube([0, sy, z0], [0, sy, z1], r, body, r, 18);
  k.ring([0, sy, z0], r, 0.0022, M.accent, undefined, 18);
  k.tube([0, sy, z1 - 0.002], [0, sy, z1 - 0.004], r - 0.002, M.lens, r - 0.002, 18);
  k.tube([0, sy, z0 + 0.002], [0, sy, z0 + 0.004], r - 0.002, M.lens, r - 0.002, 18);
  const mid = (z0 + z1) / 2;
  k.tube([0, sy + r, mid], [0, sy + r + 0.01, mid], 0.008, body, 0.008, 12);
  k.tube([0, sy + r + 0.01, mid], [0, sy + r + 0.013, mid], 0.0085, M.accent, 0.0085, 12);
  for (const z of [z0 - 0.012 + (z1 - z0) * 0.2, z0 + (z1 - z0) * 0.8]) k.box([0.026, sy - 0.05, 0.016], [0, 0.05 + (sy - 0.05) / 2 - 0.004, z], M.polymer, undefined, 0.002);
}

/** Quill: a bullpup burst rifle. Clean white shell, dark core, ice-blue glow, a built-in optic. */
export function quill(): GunModel {
  const k = new Kit();
  const SY = 0.082, HW = 0.026;
  // the shell: one long smooth profile from butt to nose, magazine behind the grip
  k.profile([[-0.36, -0.07], [-0.12, -0.06], [-0.1, -0.04], [0.18, -0.036], [0.3, -0.02], [0.33, 0.0], [0.33, 0.02], [0.3, 0.036], [-0.06, 0.044], [-0.3, 0.04], [-0.36, 0.024]], 2 * HW, M.A, 0.006);
  // dark core panels and the ejection window
  for (const s of [1, -1]) {
    k.profile([[-0.3, -0.05], [-0.14, -0.044], [-0.12, -0.024], [0.2, -0.022], [0.26, -0.008], [0.26, 0.012], [-0.3, 0.018]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    k.box([0.0016, 0.004, 0.36], [s * (HW + 0.0014), 0.026, 0.0], M.glow);
    k.profile([[0.22, -0.004], [0.28, -0.004], [0.295, 0.006], [0.235, 0.006]], 0.002, M.glow, 0, [], s * (HW + 0.0014));
    k.screw([s * (HW + 0.0008), -0.03, 0.26], 0.0028, s);
  }
  k.box([0.004, 0.02, 0.06], [HW + 0.0012, 0.006, 0.17], M.black);
  // barrel stub and a slim muzzle device
  k.tube([0, 0.008, -0.33], [0, 0.008, -0.4], 0.0105, M.metal, 0.0105, 14);
  k.tube([0, 0.008, -0.4], [0, 0.008, -0.44], 0.014, M.B, 0.0125, 14);
  for (const s of [1, -1]) k.box([0.004, 0.01, 0.02], [s * 0.0118, 0.008, -0.425], M.black);
  // built-in optic on a raised bridge
  k.profile([[-0.08, 0.044], [0.12, 0.044], [0.1, 0.054], [-0.06, 0.054]], 0.024, M.A, 0.003);
  optic(k, SY, -0.02, 0.1, 0.016, M.B);
  k.box([0.0026, 0.0026, 0.0012], [0, SY, -0.095], M.dot);
  // grip ahead of the magazine, trigger, ambi selector
  k.profile([[0.05, -0.036], [0.1, -0.036], [0.088, -0.08], [0.09, -0.12], [0.05, -0.128], [0.04, -0.116], [0.052, -0.07]], 0.034, M.grip, 0.004);
  k.profile([[0.1, -0.036], [0.15, -0.036], [0.15, -0.044], [0.12, -0.064], [0.09, -0.064], [0.09, -0.058], [0.114, -0.058], [0.142, -0.04]], 0.012, M.B, 0.002);
  k.profile([[0.118, -0.038], [0.126, -0.038], [0.12, -0.056], [0.114, -0.054]], 0.006, M.accent, 0.001);
  for (const s of [1, -1]) k.box([0.003, 0.004, 0.014], [s * (HW + 0.0016), -0.026, -0.04], M.accent, [0.4, 0, 0], 0.001);
  // ribbed butt pad
  for (let v = -0.06; v < 0.03; v += 0.011) k.box([2 * HW, 0.003, 0.003], [0, v, 0.361], M.black);
  k.to('rhand');
  gripHand(k, place([0, -0.08, -0.07], [-0.2, 0, 0]), 0.034, 0.044, 1);
  forearm(k, [0.03, -0.14, -0.01], [0.18, -0.36, 0.42]);
  k.to('lhand');
  supportHand(k, place([0, -0.036, -0.25]), 0.052, 0.06);
  forearm(k, [-0.05, -0.076, -0.215], [-0.28, -0.32, 0.02]);
  // magazine behind the grip
  k.to('mag');
  k.mark('magWell', place([0, -0.05, 0.04]));
  k.profile([[-0.09, -0.05], [-0.03, -0.05], [-0.02, -0.12], [-0.01, -0.17], [-0.068, -0.178], [-0.082, -0.12]], 0.028, M.B, 0.003);
  for (const s of [1, -1]) k.box([0.0016, 0.08, 0.004], [s * 0.0142, -0.11, 0.05], M.glow, [0.12, 0, 0]);
  k.profile([[-0.07, -0.176], [-0.008, -0.168], [-0.006, -0.18], [-0.07, -0.188]], 0.032, M.A, 0.002);
  k.to('action');
  k.box([0.004, 0.014, 0.05], [HW - 0.001, 0.006, 0.17], M.steel);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.008, -0.45], port: [0.03, 0.01, 0.17], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.1, 0.3], points: k.points };
}

/** Verdict: a semi-auto marksman rifle. Ash receiver, walnut-tan furniture, a prism optic, a long fluted barrel. */
export function verdict(): GunModel {
  const k = new Kit();
  const SY = 0.088, HW = 0.024;
  k.profile([[-0.13, -0.022], [0.18, -0.022], [0.18, 0.026], [0.165, 0.038], [-0.11, 0.038], [-0.13, 0.028]], 2 * HW, M.A, 0.003);
  k.profile([[-0.13, -0.036], [-0.13, -0.02], [0.15, -0.02], [0.15, -0.046], [0.128, -0.058], [0.128, -0.07], [0.05, -0.07], [0.05, -0.05], [-0.02, -0.05], [-0.07, -0.044]], 0.044, M.A2, 0.003);
  for (const s of [1, -1]) {
    k.box([0.0016, 0.004, 0.22], [s * (HW + 0.0008), 0.02, -0.02], M.glow);
    k.pins(0.15, -0.028, 0.022, 0.0024);
    k.screw([s * (HW + 0.0004), -0.01, 0.09], 0.0028, s);
  }
  k.box([0.004, 0.02, 0.07], [HW + 0.0002, 0.012, -0.04], M.black);
  k.rail(-0.12, 0.17, 0.046, 0.03);
  // long free-floated handguard with tall slots
  const holes: V2[][] = [];
  for (let u = 0.21; u < 0.48; u += 0.055) holes.push(slotHole(u + 0.02, 0.0, 0.04, 0.016));
  k.profile([[0.18, -0.036], [0.5, -0.03], [0.52, -0.02], [0.52, 0.026], [0.5, 0.034], [0.18, 0.034]], 0.052, M.B, 0.004, holes);
  k.rail(0.19, 0.5, 0.042, 0.024, M.polymer, M.B);
  // fluted barrel to a three-port brake
  k.tube([0, 0.006, -0.18], [0, 0.006, -0.74], 0.0112, M.metal, 0.0102, 14);
  for (let a = 0; a < 6; a++) {
    const r = a / 6 * Math.PI * 2;
    k.box([0.0024, 0.0024, 0.2], [Math.cos(r) * 0.0106, 0.006 + Math.sin(r) * 0.0106, -0.63], M.black, [0, 0, r]);
  }
  k.box([0.034, 0.024, 0.06], [0, 0.006, -0.77], M.polymer2, undefined, 0.004);
  for (const z of [-0.756, -0.772, -0.788]) for (const s of [1, -1]) k.box([0.006, 0.016, 0.008], [s * 0.0162, 0.006, z], M.black);
  // prism optic: a squat block with a hood, lens front and back
  k.box([0.03, 0.028, 0.07], [0, SY - 0.004, -0.04], M.polymer2, undefined, 0.004);
  k.box([0.034, 0.006, 0.08], [0, SY + 0.014, -0.044], M.A, undefined, 0.002);
  k.tube([0, SY, -0.075], [0, SY, -0.09], 0.016, M.polymer2, 0.018, 16);
  // (no glass: the gun's material can't be see-through, and a tinted slab hid the view through the sight)
  k.tube([0, SY, -0.005], [0, SY, 0.012], 0.013, M.grip, 0.013, 16);
  // (no glass: the gun's material can't be see-through, and a tinted slab hid the view through the sight)
  k.tube([0.015, SY - 0.004, -0.04], [0.022, SY - 0.004, -0.04], 0.007, M.accent, 0.007, 10);
  k.box([0.024, 0.014, 0.05], [0, 0.054, -0.04], M.polymer, undefined, 0.002);
  k.box([0.0024, 0.0024, 0.0012], [0, SY, -0.0885], M.dot);
  rifleGrip(k);
  // adjustable stock: tan with a cheek riser and a ribbed pad, mounted on a tube
  k.tube([0, -0.002, 0.13], [0, -0.002, 0.3], 0.015, M.polymer, 0.015, 14);
  k.profile([[-0.22, 0.03], [-0.22, -0.05], [-0.33, -0.074], [-0.4, -0.078], [-0.4, 0.036], [-0.24, 0.036]], 0.04, M.B, 0.004,
    [[[-0.26, 0.012], [-0.34, 0.016], [-0.34, -0.052], [-0.26, -0.04]]]);
  k.profile([[-0.24, 0.036], [-0.38, 0.04], [-0.38, 0.056], [-0.25, 0.052]], 0.032, M.A, 0.003);
  k.tube([0.016, 0.046, 0.3], [0.024, 0.046, 0.3], 0.006, M.accent, 0.006, 10);
  k.profile([[-0.4, -0.078], [-0.418, -0.074], [-0.418, 0.034], [-0.4, 0.038]], 0.046, M.grip, 0.004);
  for (let v = -0.068; v < 0.03; v += 0.012) k.box([0.044, 0.003, 0.003], [0, v, 0.419], M.black);
  rifleHands(k, [0, -0.09, 0.054], [0, -0.042, -0.33]);
  k.to('mag');
  k.mark('magWell', place([0, -0.07, -0.09]));
  k.profile([[0.054, -0.066], [0.124, -0.066], [0.13, -0.15], [0.06, -0.154]], 0.03, M.polymer2, 0.003);
  for (const s of [1, -1]) k.box([0.0014, 0.05, 0.04], [s * 0.0152, -0.11, -0.092], M.polymer);
  k.profile([[0.058, -0.152], [0.132, -0.148], [0.134, -0.16], [0.056, -0.164]], 0.034, M.accent, 0.002);
  k.to('action');
  k.box([0.004, 0.012, 0.06], [HW - 0.001, 0.012, -0.04], M.steel);
  k.box([0.03, 0.008, 0.012], [0, 0.036, 0.122], M.polymer2, undefined, 0.002);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.8], port: [0.03, 0.02, -0.04], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.13, 0.22], points: k.points };
}

/** Saber: a heavy full-auto rifle. Dark stamped steel, crimson panels, wood furniture, a curved magazine. */
export function saber(): GunModel {
  const k = new Kit();
  const SY = 0.068, HW = 0.025;
  // stamped receiver with rivets and a dust cover
  k.profile([[-0.13, -0.044], [0.16, -0.044], [0.16, 0.022], [-0.13, 0.022]], 2 * HW, M.A, 0.003);
  k.profile([[-0.13, 0.022], [0.16, 0.022], [0.15, 0.04], [-0.12, 0.042], [-0.14, 0.034]], 2 * HW - 0.004, M.A2, 0.004);
  for (let u = -0.11; u < 0.16; u += 0.022) k.box([0.044, 0.002, 0.003], [0, 0.041, -u], M.black);
  for (const s of [1, -1]) {
    for (const [u, v] of [[-0.11, -0.03], [-0.05, -0.034], [0.0, -0.034], [0.06, -0.034], [0.14, -0.03], [0.14, 0.01], [-0.11, 0.01]]) {
      k.tube([s * (HW - 0.0004), v, -u], [s * (HW + 0.0016), v, -u], 0.0022, M.metalHi, 0.002, 8);
    }
    k.profile([[-0.08, -0.03], [0.1, -0.03], [0.11, -0.02], [0.11, 0.01], [-0.08, 0.01]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    k.box([0.0016, 0.004, 0.17], [s * (HW + 0.0014), -0.035, -0.0], M.glow);
  }
  // big selector lever on the right over the port
  k.profile([[-0.08, 0.004], [0.06, 0.012], [0.06, 0.018], [-0.08, 0.012]], 0.003, M.metal, 0.0008, [], HW + 0.0016);
  k.box([0.004, 0.022, 0.07], [HW + 0.0004, 0.006, -0.05], M.black);
  // gas tube over the barrel, wooden handguard top and bottom
  k.profile([[0.16, 0.012], [0.38, 0.012], [0.38, 0.036], [0.36, 0.044], [0.18, 0.044], [0.16, 0.036]], 0.04, M.wood, 0.004);
  k.profile([[0.16, -0.04], [0.37, -0.036], [0.38, -0.02], [0.38, 0.008], [0.16, 0.008]], 0.052, M.wood, 0.005);
  for (const s of [1, -1]) for (let u = 0.19; u < 0.35; u += 0.032) k.box([0.0014, 0.032, 0.006], [s * 0.026, -0.016, -u], M.woodDk);
  k.box([0.056, 0.014, 0.012], [0, -0.014, -0.385], M.A, undefined, 0.002);
  // barrel, front sight block with a hooded post, a slanted brake
  k.tube([0, 0.0, -0.38], [0, 0.0, -0.6], 0.0108, M.metal, 0.0104, 14);
  k.tube([0, 0.028, -0.38], [0, 0.028, -0.48], 0.0085, M.metal, 0.0085, 12);
  k.profile([[0.48, -0.012], [0.51, -0.012], [0.51, 0.045], [0.5, 0.052], [0.488, 0.052], [0.48, 0.04]], 0.028, M.A, 0.003);
  for (const s of [1, -1]) k.box([0.003, 0.02, 0.014], [s * 0.009, 0.062, -0.495], M.A);
  k.box([0.0035, 0.016, 0.005], [0, 0.058, -0.495], M.metal);
  k.box([0.0045, 0.005, 0.004], [0, SY, -0.495], M.amber);
  k.tube([0, 0.0, -0.6], [0, 0.0, -0.66], 0.0145, M.polymer2, 0.0145, 12);
  k.box([0.03, 0.01, 0.05], [0, 0.012, -0.632], M.polymer2, [0.2, 0, 0], 0.002);
  for (let i = 0; i < 3; i++) k.box([0.02, 0.004, 0.008], [0, 0.0175, -0.612 - i * 0.016], M.black);
  // tangent rear sight on the cover
  k.profile([[0.02, 0.04], [0.07, 0.04], [0.066, 0.052], [0.026, 0.05]], 0.03, M.A2, 0.002);
  k.box([0.006, 0.012, 0.006], [0, 0.058, -0.045], M.metal);
  k.box([0.012, 0.004, 0.004], [0, 0.062, -0.045], M.A2);
  rifleGrip(k, M.wood);
  // wooden stock with a brass butt plate and a crimson cheek inlay
  k.profile([[-0.13, 0.02], [-0.13, -0.04], [-0.39, -0.082], [-0.41, -0.078], [-0.41, 0.024], [-0.3, 0.032], [-0.14, 0.028]], 0.042, M.wood, 0.005);
  for (const s of [1, -1]) k.profile([[-0.17, -0.012], [-0.34, -0.03], [-0.35, -0.018], [-0.17, 0.002]], 0.002, M.B, 0, [], s * 0.0216);
  k.profile([[-0.41, -0.08], [-0.42, -0.078], [-0.42, 0.024], [-0.41, 0.026]], 0.046, M.accent, 0.002);
  k.ring([0.022, -0.05, 0.35], 0.008, 0.002, M.metal, [0, Math.PI / 2, 0], 10);
  rifleHands(k, [0, -0.09, 0.054], [0, -0.042, -0.28], 0.056, 0.07);
  k.to('mag');
  k.mark('magWell', place([0, -0.044, -0.08]));
  // the classic deep curve, with ribs and a glowing round counter
  k.profile([[0.04, -0.044], [0.12, -0.044], [0.13, -0.1], [0.16, -0.17], [0.19, -0.22], [0.13, -0.236], [0.1, -0.18], [0.075, -0.11]], 0.032, M.A2, 0.003);
  for (const s of [1, -1]) {
    k.profile([[0.075, -0.06], [0.085, -0.06], [0.11, -0.14], [0.14, -0.2], [0.13, -0.204], [0.1, -0.144]], 0.0018, M.A, 0, [], s * 0.0162);
    k.profile([[0.09, -0.07], [0.1, -0.07], [0.12, -0.13], [0.11, -0.132]], 0.002, M.glow, 0, [], s * 0.0168);
  }
  k.profile([[0.128, -0.234], [0.19, -0.218], [0.194, -0.228], [0.13, -0.246]], 0.036, M.accent, 0.002);
  k.to('action');
  k.profile([[0.02, 0.012], [0.08, 0.012], [0.08, 0.02], [0.02, 0.02]], 0.004, M.steel, 0.001, [], HW + 0.002);
  k.ball([HW + 0.006, 0.016, -0.08], 0.0055, M.steel, 10);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.0, -0.67], port: [0.03, 0.01, -0.05], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.01, -0.17, 0.2], points: k.points };
}

/** Kestrel: a light bolt-action sniper. Sand shell, a skeleton stock, a slim scope, a short fluted barrel. */
export function kestrel(): GunModel {
  const k = new Kit();
  const SY = 0.09, HW = 0.023;
  k.profile([[-0.12, -0.028], [0.16, -0.028], [0.16, 0.026], [0.148, 0.034], [-0.11, 0.034], [-0.12, 0.022]], 2 * HW, M.B, 0.004);
  // one-piece sand stock: skeleton butt, thumbhole, slim fore-end
  k.profile([[-0.12, 0.02], [-0.12, -0.03], [-0.07, -0.038], [-0.082, -0.08], [-0.096, -0.124], [-0.14, -0.128], [-0.15, -0.088],
    [-0.4, -0.088], [-0.42, -0.08], [-0.42, 0.032], [-0.16, 0.03]], 0.04, M.A, 0.005,
  [[[-0.17, -0.02], [-0.2, -0.074], [-0.38, -0.07], [-0.38, 0.016], [-0.19, 0.014]]]);
  k.profile([[0.16, -0.04], [0.44, -0.03], [0.46, -0.018], [0.46, 0.012], [0.16, 0.024]], 0.046, M.A, 0.004,
    [slotHole(0.25, -0.008, 0.06, 0.014), slotHole(0.35, -0.008, 0.06, 0.014)]);
  for (const s of [1, -1]) {
    k.box([0.0016, 0.004, 0.26], [s * 0.0238, 0.004, -0.31], M.glow);
    k.screw([s * (HW + 0.0004), -0.014, -0.1], 0.0026, s);
  }
  k.profile([[-0.42, -0.082], [-0.44, -0.078], [-0.44, 0.03], [-0.42, 0.034]], 0.044, M.grip, 0.004);
  for (let v = -0.072; v < 0.026; v += 0.012) k.box([0.042, 0.003, 0.003], [0, v, 0.4405], M.black);
  // fluted barrel and a slim brake
  k.tube([0, 0.006, -0.16], [0, 0.006, -0.62], 0.0105, M.metal, 0.0095, 14);
  for (let a = 0; a < 6; a++) {
    const r = a / 6 * Math.PI * 2;
    k.box([0.0022, 0.0022, 0.14], [Math.cos(r) * 0.0098, 0.006 + Math.sin(r) * 0.0098, -0.54], M.black, [0, 0, r]);
  }
  k.tube([0, 0.006, -0.62], [0, 0.006, -0.66], 0.0135, M.polymer2, 0.0135, 14);
  for (const z of [-0.632, -0.648]) for (const s of [1, -1]) k.box([0.005, 0.012, 0.007], [s * 0.012, 0.006, z], M.black);
  // trigger, guard, magazine well
  k.profile([[-0.04, -0.03], [0.03, -0.03], [0.03, -0.038], [0.0, -0.06], [-0.04, -0.06], [-0.04, -0.053], [-0.006, -0.053], [0.022, -0.036], [-0.04, -0.038]], 0.012, M.polymer, 0.002);
  k.profile([[-0.006, -0.032], [0.001, -0.032], [-0.003, -0.05], [-0.009, -0.048]], 0.006, M.accent, 0.001);
  // scope: slim tube, flared ends, two turrets
  k.rail(-0.08, 0.24, 0.042, 0.026, M.polymer, M.B);
  for (const u of [-0.0, 0.15]) { k.box([0.026, 0.03, 0.018], [0, 0.058, -u], M.polymer2, undefined, 0.003); k.ring([0, SY, -u], 0.0175, 0.0035, M.polymer2, undefined, 18); }
  k.tube([0, SY, 0.05], [0, SY, -0.21], 0.014, M.polymer, 0.014, 18);
  k.tube([0, SY, -0.21], [0, SY, -0.25], 0.015, M.B, 0.022, 18);
  k.tube([0, SY, -0.25], [0, SY, -0.27], 0.022, M.B, 0.022, 18);
  k.tube([0, SY, -0.2705], [0, SY, -0.2715], 0.019, M.lens, 0.019, 18);
  k.tube([0, SY, 0.05], [0, SY, 0.08], 0.014, M.B, 0.018, 18);
  k.tube([0, SY, 0.08], [0, SY, 0.1], 0.018, M.grip, 0.018, 18);
  k.tube([0, SY, 0.099], [0, SY, 0.1], 0.016, M.lens, 0.016, 18);
  k.tube([0, SY + 0.013, -0.07], [0, SY + 0.026, -0.07], 0.009, M.polymer2, 0.009, 12);
  k.tube([0, SY + 0.026, -0.07], [0, SY + 0.029, -0.07], 0.0095, M.accent, 0.0095, 12);
  k.tube([0.013, SY, -0.07], [0.026, SY, -0.07], 0.009, M.polymer2, 0.009, 12);
  k.ring([0, SY, -0.271], 0.022, 0.0024, M.accent, undefined, 18);
  k.to('rhand');
  gripHand(k, place([0, -0.08, 0.1], [-0.33, 0, 0]), 0.032, 0.042, 1);
  forearm(k, [0.03, -0.14, 0.165], [0.18, -0.36, 0.5]);
  k.to('lhand');
  supportHand(k, place([0, -0.044, -0.32]), 0.05, 0.06);
  forearm(k, [-0.05, -0.084, -0.285], [-0.28, -0.32, -0.04]);
  k.to('mag');
  k.mark('magWell', place([0, -0.028, -0.07]));
  k.profile([[0.036, -0.028], [0.1, -0.028], [0.102, -0.075], [0.036, -0.075]], 0.03, M.polymer2, 0.003);
  k.profile([[0.034, -0.073], [0.104, -0.073], [0.104, -0.084], [0.034, -0.084]], 0.034, M.B, 0.002);
  k.to('action');
  k.tube([0.0, 0.012, 0.02], [0.0, 0.012, 0.09], 0.0108, M.steel, 0.0108, 14);
  k.tube([0.0, 0.012, 0.09], [0.0, 0.012, 0.104], 0.012, M.B, 0.0115, 14);
  k.tube([0.006, 0.012, 0.03], [0.042, -0.002, 0.03], 0.004, M.steel, 0.004, 8);
  k.ball([0.044, -0.004, 0.03], 0.0105, M.A, 12);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.006, -0.67], port: [0.03, 0.02, 0.0], action: Action.Bolt, pivot: [0, 0.012, 0], grab: [0.01, -0.05, 0.25], points: k.points };
}

/** Anvil: a belt-and-box machine gun. Olive steel, foundry-orange panels, a 100-round box, a perforated barrel shroud. */
export function anvil(): GunModel {
  const k = new Kit();
  const SY = 0.084, HW = 0.03;
  // receiver, a hinged feed cover on top with a latch
  k.profile([[-0.14, -0.048], [0.18, -0.048], [0.18, 0.024], [-0.12, 0.024], [-0.14, 0.01]], 2 * HW, M.A, 0.004);
  k.profile([[-0.1, 0.024], [0.14, 0.024], [0.14, 0.04], [0.12, 0.05], [-0.08, 0.05], [-0.1, 0.04]], 2 * HW - 0.004, M.A2, 0.004);
  k.box([0.04, 0.008, 0.014], [0, 0.052, 0.09], M.accent, undefined, 0.002);
  for (const s of [1, -1]) {
    k.profile([[-0.1, -0.04], [0.16, -0.04], [0.17, -0.03], [0.17, 0.014], [-0.09, 0.014], [-0.1, 0.004]], 0.002, M.B, 0, [], s * (HW + 0.0006));
    for (const [u, v] of [[-0.08, -0.03], [0.0, -0.03], [0.1, -0.03], [-0.08, 0.008], [0.1, 0.008]]) k.screw([s * (HW + 0.0016), v, -u], 0.0028, s);
    k.box([0.0016, 0.004, 0.22], [s * (HW + 0.0018), 0.018, -0.02], M.glow);
  }
  // cocking handle on the left, feed tray window on the right
  k.box([0.02, 0.012, 0.02], [-HW - 0.01, 0.0, -0.12], M.accent, undefined, 0.003);
  k.box([0.004, 0.018, 0.06], [HW + 0.0012, -0.014, -0.05], M.black);
  // perforated barrel shroud and the heavy barrel, flash hider
  const holes: V2[][] = [];
  for (let u = 0.21; u < 0.46; u += 0.03) for (const v of [-0.012, 0.012]) {
    const c: V2[] = [];
    for (let a = 0; a < 8; a++) c.push([u + 0.008 * Math.cos(a / 8 * Math.PI * 2), v + 0.008 * Math.sin(a / 8 * Math.PI * 2)]);
    holes.push(c);
  }
  k.profile([[0.18, -0.034], [0.48, -0.03], [0.48, 0.03], [0.18, 0.034]], 0.052, M.polymer2, 0.004, holes);
  k.tube([0, 0.0, -0.18], [0, 0.0, -0.66], 0.0135, M.metal, 0.0125, 16);
  k.tube([0, 0.0, -0.66], [0, 0.0, -0.71], 0.017, M.polymer, 0.017, 16);
  for (let a = 0; a < 4; a++) {
    const r = a / 4 * Math.PI * 2 + Math.PI / 4;
    k.box([0.004, 0.004, 0.04], [Math.cos(r) * 0.0165, Math.sin(r) * 0.0165, -0.69], M.black, [0, 0, r]);
  }
  // carry handle over the shroud, front sight post
  k.tube([0, 0.034, -0.24], [0, 0.07, -0.28], 0.006, M.A, 0.006, 8);
  k.tube([0, 0.07, -0.28], [0, 0.07, -0.4], 0.008, M.grip, 0.008, 10);
  k.tube([0, 0.07, -0.4], [0, 0.034, -0.44], 0.006, M.A, 0.006, 8);
  k.profile([[0.58, 0.012], [0.6, 0.012], [0.6, 0.074], [0.585, 0.08]], 0.006, M.A, 0.001);
  k.box([0.0045, 0.005, 0.004], [0, SY - 0.002, -0.592], M.amber);
  // rear sight on the feed cover
  k.profile([[-0.06, 0.05], [-0.02, 0.05], [-0.024, 0.07], [-0.056, 0.07]], 0.032, M.A2, 0.002);
  k.ring([0, SY, 0.04], 0.0085, 0.0028, M.metal, undefined, 14);
  // folded bipod
  for (const s of [1, -1]) {
    k.tube([s * 0.014, -0.036, -0.6], [s * 0.016, -0.036, -0.4], 0.0048, M.metal, 0.0045, 8);
    k.tube([s * 0.016, -0.036, -0.4], [s * 0.016, -0.036, -0.39], 0.006, M.grip, 0.006, 8);
  }
  k.box([0.04, 0.016, 0.026], [0, -0.03, -0.6], M.polymer2, undefined, 0.003);
  rifleGrip(k);
  // a skeleton stock with a monopod knob, ribbed pad
  k.profile([[-0.14, 0.02], [-0.14, -0.044], [-0.38, -0.08], [-0.42, -0.08], [-0.42, 0.034], [-0.16, 0.03]], 0.044, M.A, 0.004,
    [[[-0.18, 0.006], [-0.36, 0.014], [-0.36, -0.056], [-0.18, -0.03]]]);
  k.profile([[-0.42, -0.082], [-0.44, -0.078], [-0.44, 0.032], [-0.42, 0.036]], 0.048, M.grip, 0.004);
  for (let v = -0.07; v < 0.028; v += 0.012) k.box([0.046, 0.003, 0.003], [0, v, 0.4405], M.black);
  k.tube([0, -0.08, 0.4], [0, -0.1, 0.4], 0.008, M.accent, 0.008, 10);
  rifleHands(k, [0, -0.094, 0.054], [0, -0.036, -0.3], 0.054, 0.07);
  // the 100-round box hanging under the receiver, with a glowing count window
  k.to('mag');
  k.mark('magWell', place([0, -0.048, -0.06]));
  k.box([0.074, 0.1, 0.1], [-0.012, -0.1, -0.06], M.B, undefined, 0.006);
  k.box([0.076, 0.012, 0.104], [-0.012, -0.146, -0.06], M.A2, undefined, 0.003);
  for (let i = 0; i < 3; i++) k.box([0.0016, 0.07, 0.006], [0.0255, -0.098, -0.03 - i * 0.03], M.A2);
  k.box([0.0016, 0.05, 0.012], [-0.0498, -0.1, -0.06], M.glow);
  k.box([0.03, 0.006, 0.05], [-0.012, -0.153, -0.06], M.grip, undefined, 0.002);
  k.to('action');
  k.box([0.004, 0.014, 0.05], [HW - 0.001, -0.014, -0.05], M.steel);
  return { parts: k.build(), sightY: SY, muzzle: [0, 0.0, -0.72], port: [0.035, -0.01, -0.05], action: Action.Carrier, pivot: [0, 0, 0], grab: [0.0, -0.12, 0.24], points: k.points };
}
