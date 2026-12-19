import { Kit, M, forearm, gripHand, place, supportHand, type V2 } from '../kit';
import { Action, type GunModel } from './types';

/** Rounded slot outline (M-LOK style) centred at (u, v), length l, height h. */
export function slotHole(u: number, v: number, l: number, h: number, n = 4): V2[] {
  const r = h / 2, pts: V2[] = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pts.push([u + l / 2 - r + r * Math.cos(a), v + r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + Math.PI * i / n; pts.push([u - l / 2 + r + r * Math.cos(a), v + r * Math.sin(a)]); }
  return pts;
}

/** Tempest: the all-round assault rifle. Slate upper, tan furniture, teal trim. */
export function tempest(): GunModel {
  const k = new Kit();
  const SY = 0.074;
  const HW = 0.024; // half width of the upper

  // ---------------- upper receiver
  k.profile([[-0.12, -0.02], [0.17, -0.02], [0.17, 0.026], [0.155, 0.038], [-0.105, 0.038], [-0.12, 0.028]], 2 * HW, M.A, 0.003);
  for (const s of [1, -1]) {
    // two machined flutes along each side
    k.box([0.0016, 0.0035, 0.16], [s * (HW + 0.0002), 0.026, -0.035], M.A2, undefined, 0.0006);
    k.box([0.0016, 0.0035, 0.1], [s * (HW + 0.0002), 0.017, -0.075], M.A2, undefined, 0.0006);
    // glow strip and its end tick
    k.box([0.0018, 0.0045, 0.12], [s * (HW + 0.0009), 0.008, -0.1], M.glow);
    k.box([0.0018, 0.012, 0.0035], [s * (HW + 0.0009), 0.0048, -0.162], M.glow);
  }
  // ejection port: dark recess, a dust cover plate hinged at the bottom, the shell deflector bump behind it
  k.box([0.0035, 0.019, 0.072], [HW + 0.0003, 0.012, -0.04], M.black);
  k.box([0.0016, 0.0055, 0.074], [HW + 0.0018, 0.0005, -0.04], M.polymer2, undefined, 0.0007);
  k.tube([HW + 0.0026, -0.002, -0.004], [HW + 0.0026, -0.002, -0.078], 0.0013, M.steel, 0.0013, 6);
  k.box([0.006, 0.012, 0.012], [HW + 0.002, 0.024, 0.006], M.A, undefined, 0.002);
  // forward assist: a knurled plunger on the right rear
  k.tube([HW - 0.004, 0.016, 0.07], [HW + 0.009, 0.019, 0.09], 0.0065, M.A, 0.0065, 10);
  k.tube([HW + 0.008, 0.019, 0.089], [HW + 0.013, 0.02, 0.096], 0.0078, M.metal, 0.0078, 12);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.box([0.0012, 0.0016, 0.006], [HW + 0.0105 + Math.cos(a) * 0.0078 * 0.3, 0.0195 + Math.sin(a) * 0.0078, 0.0925 + Math.cos(a) * 0.0078], M.black, [a, 0, 0]); }
  // charging handle with its latch
  k.profile([[-0.13, 0.03], [-0.105, 0.03], [-0.105, 0.04], [-0.13, 0.04]], 0.03, M.polymer2, 0.0015);
  k.box([0.04, 0.008, 0.012], [0, 0.035, 0.128], M.polymer2, undefined, 0.002);
  k.box([0.008, 0.009, 0.012], [0.022, 0.035, 0.126], M.accent, undefined, 0.002);
  // top rail with teeth
  k.rail(-0.11, 0.16, 0.046, 0.03);
  // rear aperture sight with a windage knob
  k.profile([[-0.085, 0.046], [-0.045, 0.046], [-0.05, 0.062], [-0.078, 0.062]], 0.024, M.polymer2, 0.002);
  k.ring([0, SY, 0.062], 0.0085, 0.0028, M.metal);
  for (const s of [1, -1]) k.box([0.004, 0.013, 0.006], [s * 0.009, SY - 0.009, 0.062], M.metal);
  k.tube([0.012, 0.052, 0.065], [0.02, 0.052, 0.065], 0.004, M.metal, 0.004, 10);
  k.ring([0.02, 0.052, 0.065], 0.0035, 0.0009, M.steelDk, [0, Math.PI / 2, 0], 8);

  // ---------------- lower receiver
  const HL = 0.022;
  k.profile([[-0.12, -0.036], [-0.12, -0.018], [0.14, -0.018], [0.14, -0.044], [0.118, -0.056], [0.118, -0.074],
    [0.04, -0.074], [0.04, -0.048], [-0.02, -0.048], [-0.07, -0.042]], 2 * HL, M.B, 0.003);
  // accent seam between upper and lower
  k.box([0.05, 0.0035, 0.252], [0, -0.019, -0.02], M.accent);
  // magwell flare lip and front pivot lug
  k.profile([[0.036, -0.074], [0.122, -0.074], [0.124, -0.08], [0.034, -0.08]], 2 * HL + 0.006, M.B2, 0.0015);
  k.box([0.018, 0.014, 0.016], [0, -0.026, -0.15], M.B, undefined, 0.003);
  // takedown pins
  k.pins(0.15, -0.026, HL + 0.009, 0.0024);
  k.pins(-0.1, -0.03, HL, 0.0024);
  k.pins(-0.006, -0.036, HL, 0.0017);
  k.pins(0.018, -0.036, HL, 0.0017);
  // fire selector on the left, with safe and fire marks
  k.tube([-HL - 0.001, -0.031, 0.03], [-HL - 0.0045, -0.031, 0.03], 0.006, M.metal, 0.006, 12);
  k.box([0.0025, 0.004, 0.018], [-HL - 0.0045, -0.031, 0.024], M.metal, [0.5, 0, 0], 0.001);
  k.box([0.0008, 0.0024, 0.0024], [-HL - 0.0006, -0.022, 0.03], M.amber);
  k.box([0.0008, 0.0024, 0.0024], [-HL - 0.0006, -0.037, 0.018], M.dot);
  // magazine release (right), bolt catch (left)
  k.tube([HL - 0.001, -0.045, -0.035], [HL + 0.004, -0.045, -0.035], 0.0055, M.polymer2, 0.0055, 10);
  k.profile([[0.045, -0.025], [0.075, -0.025], [0.075, -0.034], [0.05, -0.04]], 0.003, M.metal, 0.0008, [], -HL - 0.0012);
  for (let i = 0; i < 3; i++) k.box([0.0008, 0.006, 0.0012], [-HL - 0.0028, -0.029, -0.052 - i * 0.006], M.black);
  // serial plate
  k.box([0.0008, 0.008, 0.03], [-HL - 0.0005, -0.052, -0.085], M.metalHi);

  // ---------------- handguard: tan, slotted, a slate underside panel, chevrons
  const holes: V2[][] = [];
  for (let u = 0.205; u < 0.41; u += 0.05) holes.push(slotHole(u + 0.016, 0.006, 0.032, 0.011));
  k.profile([[0.165, -0.04], [0.42, -0.034], [0.44, -0.024], [0.44, 0.022], [0.425, 0.033], [0.165, 0.033]], 0.054, M.B, 0.004, holes);
  // the barrel shows through the slots
  k.tube([0, 0.006, -0.17], [0, 0.006, -0.43], 0.0105, M.metal, 0.0105, 12);
  k.profile([[0.18, -0.046], [0.4, -0.04], [0.4, -0.03], [0.18, -0.03]], 0.04, M.A, 0.003);
  for (let u = 0.2; u < 0.39; u += 0.03) k.box([0.03, 0.002, 0.012], [0, -0.0465, -u], M.A2, undefined, 0.0006);
  // barrel nut ring and the screws holding the handguard
  k.box([0.058, 0.012, 0.012], [0, 0, -0.43], M.accent, undefined, 0.003);
  k.box([0.06, 0.05, 0.01], [0, -0.003, -0.17], M.B2, undefined, 0.003);
  for (const s of [1, -1]) { k.screw([s * 0.0272, -0.016, -0.18], 0.0028, s); k.screw([s * 0.0272, 0.018, -0.18], 0.0028, s); }
  k.rail(0.17, 0.425, 0.042, 0.026);
  for (const s of [1, -1]) {
    k.profile([[0.39, -0.022], [0.41, -0.008], [0.39, 0.006], [0.383, 0.006], [0.402, -0.008], [0.383, -0.022]], 0.002, M.glow, 0, [], s * 0.0285);
    k.profile([[0.372, -0.022], [0.392, -0.008], [0.372, 0.006], [0.365, 0.006], [0.384, -0.008], [0.365, -0.022]], 0.002, M.A2, 0, [], s * 0.0285);
  }
  // QD sling cup on the left of the handguard
  k.tube([-0.0285, -0.016, -0.22], [-0.031, -0.016, -0.22], 0.0065, M.metal, 0.0065, 12);
  k.tube([-0.031, -0.016, -0.22], [-0.0315, -0.016, -0.22], 0.0035, M.black, 0.0035, 10);

  // ---------------- barrel, gas block, muzzle brake
  k.tube([0, 0.008, -0.43], [0, 0.008, -0.56], 0.0105, M.metal, 0.0098, 12);
  k.box([0.026, 0.024, 0.026], [0, 0.012, -0.47], M.polymer2, undefined, 0.004);
  for (const s of [1, -1]) k.screw([s * 0.0132, 0.012, -0.47], 0.0024, s);
  k.tube([0, 0.008, -0.556], [0, 0.008, -0.628], 0.016, M.accent, 0.0148, 12);
  for (const z of [-0.574, -0.592, -0.61]) for (const s of [1, -1]) k.box([0.006, 0.018, 0.009], [s * 0.0138, 0.008, z], M.black);
  for (const z of [-0.574, -0.592]) k.box([0.008, 0.004, 0.008], [0, 0.0235, z], M.black);
  k.ring([0, 0.008, -0.628], 0.0105, 0.0035, M.steel, undefined, 14);
  // front sight tower with a glowing post
  k.profile([[0.405, 0.042], [0.432, 0.042], [0.43, 0.058], [0.426, 0.064], [0.414, 0.064], [0.41, 0.058]], 0.022, M.polymer2, 0.002,
    [[[0.413, 0.05], [0.427, 0.05], [0.425, 0.061], [0.415, 0.061]]]);
  k.box([0.0035, 0.015, 0.005], [0, 0.0655, -0.42], M.metal);
  k.box([0.0045, 0.005, 0.004], [0, SY, -0.42], M.amber);

  // ---------------- grip: raked, finger groove, beavertail, cap
  k.profile([[-0.065, -0.045], [-0.018, -0.045], [-0.03, -0.085], [-0.026, -0.098], [-0.038, -0.135], [-0.08, -0.14], [-0.09, -0.128], [-0.076, -0.07]], 0.032, M.grip, 0.004);
  k.profile([[-0.085, -0.036], [-0.06, -0.044], [-0.064, -0.052], [-0.092, -0.044]], 0.03, M.grip, 0.003);
  for (const s of [1, -1]) k.profile([[-0.058, -0.06], [-0.032, -0.06], [-0.038, -0.12], [-0.07, -0.124], [-0.074, -0.08]], 0.0016, { slot: M.grip.slot, shade: 1.25 }, 0, [], s * 0.0162);
  k.profile([[-0.04, -0.132], [-0.082, -0.138], [-0.085, -0.146], [-0.04, -0.14]], 0.034, M.accent, 0.002);
  k.screw([0, -0.146, 0.06], 0.003, 1);
  // trigger guard and trigger
  k.profile([[-0.02, -0.046], [0.045, -0.046], [0.045, -0.054], [0.01, -0.075], [-0.022, -0.075], [-0.022, -0.068],
    [0.004, -0.068], [0.036, -0.05], [-0.02, -0.052]], 0.012, M.polymer, 0.002);
  k.profile([[0.012, -0.048], [0.02, -0.048], [0.016, -0.058], [0.014, -0.066], [0.008, -0.064], [0.01, -0.056]], 0.006, M.accent, 0.001);

  // ---------------- stock: buffer tube, skeleton stock, cheek riser, ribbed pad
  k.tube([0, -0.004, 0.12], [0, -0.004, 0.34], 0.015, M.polymer, 0.015, 14);
  for (let z = 0.2; z < 0.33; z += 0.022) k.box([0.006, 0.004, 0.006], [0, -0.019, z], M.black);
  k.profile([[-0.22, 0.03], [-0.22, -0.048], [-0.3, -0.07], [-0.38, -0.078], [-0.4, -0.072], [-0.4, 0.036], [-0.36, 0.042], [-0.24, 0.036]], 0.04, M.B, 0.004,
    [[[-0.265, 0.012], [-0.33, 0.018], [-0.33, -0.05], [-0.265, -0.04]]]);
  k.profile([[-0.12, 0.012], [-0.22, 0.012], [-0.22, -0.024], [-0.12, -0.024]], 0.036, M.B2, 0.003);
  k.profile([[-0.4, -0.074], [-0.418, -0.07], [-0.418, 0.034], [-0.4, 0.038]], 0.046, M.grip, 0.004);
  for (let v = -0.064; v < 0.03; v += 0.012) k.box([0.044, 0.003, 0.003], [0, v, 0.419], M.black);
  k.profile([[-0.24, 0.036], [-0.36, 0.042], [-0.36, 0.052], [-0.25, 0.046]], 0.032, M.A, 0.003);
  for (const s of [1, -1]) k.box([0.002, 0.004, 0.1], [s * 0.0212, 0.02, 0.3], M.glow);
  // adjustment lever under the tube
  k.box([0.01, 0.006, 0.04], [0, -0.052, 0.23], M.accent, undefined, 0.002);
  k.ring([0.022, -0.032, 0.39], 0.008, 0.002, M.metal, [0, Math.PI / 2, 0], 10);

  // ---------------- hands (first-person arms replace these)
  k.to('rhand');
  gripHand(k, place([0, -0.09, 0.054], [-0.34, 0, 0]), 0.032, 0.042, 1);
  forearm(k, [0.03, -0.15, 0.115], [0.18, -0.36, 0.46]);
  k.to('lhand');
  supportHand(k, place([0, -0.046, -0.31]), 0.054, 0.07);
  forearm(k, [-0.05, -0.085, -0.275], [-0.28, -0.32, -0.02]);

  // ---------------- magazine: curved, ribbed, witness holes, accent base, glow counter
  k.to('mag');
  k.mark('magWell', place([0, -0.074, -0.08]));
  k.profile([[0.046, -0.07], [0.112, -0.07], [0.122, -0.13], [0.14, -0.19], [0.086, -0.198], [0.07, -0.14]], 0.03, M.polymer2, 0.003);
  for (const s of [1, -1]) {
    k.profile([[0.05, -0.078], [0.058, -0.078], [0.076, -0.15], [0.094, -0.19], [0.086, -0.19], [0.068, -0.15]], 0.0018, M.polymer, 0, [], s * 0.0152);
    for (let i = 0; i < 4; i++) k.box([0.0012, 0.004, 0.004], [s * 0.0152, -0.09 - i * 0.022, -0.098 - i * 0.0075], M.black);
  }
  k.profile([[0.084, -0.196], [0.142, -0.188], [0.147, -0.2], [0.144, -0.21], [0.088, -0.214]], 0.035, M.accent, 0.002);
  k.profile([[0.08, -0.09], [0.1, -0.09], [0.108, -0.13], [0.088, -0.132]], 0.002, M.glow, 0, [], 0.016);
  k.box([0.026, 0.0035, 0.05], [0, -0.068, -0.079], M.brass);
  k.tube([0, -0.064, -0.07], [0, -0.064, -0.09], 0.0045, M.brass, 0.0045, 8);

  // ---------------- bolt carrier in the port
  k.to('action');
  k.box([0.004, 0.012, 0.05], [HW - 0.001, 0.012, -0.04], M.steel);
  k.box([0.0015, 0.006, 0.01], [HW + 0.0008, 0.012, -0.03], M.steelDk);

  return {
    parts: k.build(), sightY: SY, muzzle: [0, 0.008, -0.638], port: [0.03, 0.02, -0.04], action: Action.Carrier,
    pivot: [0, 0, 0], grab: [0.01, -0.15, 0.2], points: k.points,
  };
}
