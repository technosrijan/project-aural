import { Color, Vector3 } from 'three';
import { Mat } from '../sim/map';
import type { CollisionWorld } from '../sim/collision';
import { L } from '../world/tex';
import { Surface } from './effects';
import { giScene } from './giScene';
import { matLook } from './matLook';

/**
 * What a bullet landed on: how the thing behaves (stone, wood, metal, glass) and the colour of
 * its dust, read from the same painted colours the walls are drawn and lit with.
 */
const kindOf = (l: L): Surface => {
  switch (l) {
    case L.Wood: case L.Siding: return Surface.Wood;
    case L.Metal: case L.Panel: case L.Grate: case L.Hazard: return Surface.Metal;
    case L.Window: case L.Solar: case L.Sign: return Surface.Glass;
    case L.Dirt: case L.Grass: case L.Leaves: case L.Awning: return Surface.Soft;
    default: return Surface.Stone;
  }
};
const from = new Vector3(), dir = new Vector3();
let gi: ReturnType<typeof giScene> | null = null, layers: number[] = [];

/** Fills colour and returns the kind of surface at a hit point facing nx..nz. */
export function surfaceAt(world: CollisionWorld, x: number, y: number, z: number, nx: number, ny: number, nz: number, colour: Color): Surface {
  if (!gi) { gi = giScene(); layers = matLook().layer; }
  world.raycast(from.set(x + nx * 0.08, y + ny * 0.08, z + nz * 0.08), dir.set(-nx, -ny, -nz), 0.2);
  const b = world.hitBox >= 0 ? world.solid[world.hitBox] : null;
  if (!b) { colour.setRGB(0.5, 0.46, 0.4); return Surface.Stone; }
  const c = gi.albedo(b, nx, ny, nz, x, y, z);
  colour.setRGB(c[0], c[1], c[2]);
  return b.mat === Mat.Floor ? (Math.abs(ny) > 0.5 && layers[b.mat] === L.Dirt ? Surface.Soft : Surface.Stone) : kindOf(layers[b.mat]);
}
