/**
 * A quick software render of the guns for review without a browser:
 *   npx vite-node scripts/renderGun.ts -- [key ...] [--out dir]
 * Writes <dir>/<key>.png with a side view and a three-quarter view, lit roughly
 * like the game's gun shader (slot colours, baked occlusion and wear).
 */
import { Matrix4 } from 'three';
import { CATALOG } from '../src/arsenal/catalog';
import { MODELS } from '../src/arsenal/models';
import { weldAndBake } from './gunBake';
import { render } from './gunRaster';

const args = process.argv.slice(2).filter((a) => a !== '--');
const oi = args.indexOf('--out');
const outDir = oi >= 0 ? args[oi + 1] : '/tmp/guns';
const fi = args.indexOf('--finish');
const finish = fi >= 0 ? Number(args[fi + 1]) : 0;
const keys = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));

import { mkdirSync } from 'node:fs';
mkdirSync(outDir, { recursive: true });
const ids = keys.length ? keys.map((k) => CATALOG.findIndex((g) => g.key === k)) : CATALOG.map((_, i) => i);
for (const id of ids) {
  const spec = CATALOG[id];
  const model = MODELS[spec.key]();
  const parts = weldAndBake(model.parts);
  let tris = 0; for (const g of parts.values()) tris += (g.getIndex()?.count ?? 0) / 3;
  // side view (right side of the gun, muzzle to the right) and a three-quarter view from the left
  const fitZ = 0.5;
  const side = new Matrix4().makeRotationY(-Math.PI / 2).premultiply(new Matrix4().makeScale(1 / (2 * fitZ * 1.05), 1 / (2 * fitZ * 1.05), 1 / (2 * fitZ * 1.05)));
  side.premultiply(new Matrix4().makeTranslation(-0.05, 0.08, 0));
  const tq = new Matrix4().makeRotationY(Math.PI / 2 + 0.6).premultiply(new Matrix4().makeRotationX(0.32)).premultiply(new Matrix4().makeScale(0.85, 0.85, 0.85));
  tq.premultiply(new Matrix4().makeTranslation(0.0, 0.07, 0));
  render(parts, id, [side, tq], `${outDir}/${spec.key}${finish ? '-f' + finish : ''}.png`, { finish });
  // a close look at the middle of the gun, from the right
  const close = new Matrix4().makeRotationY(-Math.PI / 2 + 0.25).premultiply(new Matrix4().makeRotationX(0.12)).premultiply(new Matrix4().makeScale(1.9, 1.9, 1.9));
  close.premultiply(new Matrix4().makeTranslation(-0.1, 0.12, 0));
  render(parts, id, [close], `${outDir}/${spec.key}${finish ? '-f' + finish : ''}-close.png`, { finish });
  console.log(spec.key, Math.round(tris), 'tris');
}
