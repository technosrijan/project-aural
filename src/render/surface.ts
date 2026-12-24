import { Color, Vector3 } from 'three';
import { MAP, Mat, type Box } from '../sim/map';
import type { CollisionWorld } from '../sim/collision';
import { L } from '../world/tex';
import { Surface } from './effects';
import { giScene } from './giScene';
import { LAYER_AVG, matLook } from './matLook';
import type { Skin } from '../world/skin';
import type { Parts } from '../world/rows';

/**
 * What a bullet landed on: how the thing behaves (stone, wood, metal, glass) and the colour of
 * its dust, read from the same painted colours the walls are drawn and lit with.
 */
const kindOf = (l: L): Surface => {
  if (own.includes(l)) return Surface.Stone; // painted plaster and marble
  switch (l) {
    case L.Wood: case L.Siding: return Surface.Wood;
    case L.Metal: case L.Panel: case L.Grate: case L.Hazard: return Surface.Metal;
    case L.Window: case L.Solar: case L.Sign: return Surface.Glass;
    case L.Dirt: case L.Grass: case L.Leaves: case L.Hedge: case L.Awning: return Surface.Soft;
    default: return Surface.Stone;
  }
};
let own: number[] = [];
const from = new Vector3(), dir = new Vector3();
let gi: ReturnType<typeof giScene> | null = null, layers: number[] = [], tints: Color[] = [], skin: Skin | null = null, parts: ReadonlyMap<Box, Parts> | undefined;

/** what is drawn on the walls, and how the blocks are parted into houses; set once the map is built */
export function setSkin(s: Skin, p?: ReadonlyMap<Box, Parts>): void { skin = s; parts = p; gi = null; }
/** how far the drawn surface stood off the block at the last hit asked about: + out, - set back (a door, a window) */
export const stood = { off: 0 };

/** Fills colour and returns the kind of surface at a hit point facing nx..nz. */
export function surfaceAt(world: CollisionWorld, x: number, y: number, z: number, nx: number, ny: number, nz: number, colour: Color): Surface {
  if (!gi) { gi = giScene(parts); const k = matLook(); layers = k.layer; tints = k.tint; own = Object.values(MAP.look.own ?? {}).filter((l) => l! >= L.Hazard) as number[]; }
  stood.off = 0;
  world.raycast(from.set(x + nx * 0.08, y + ny * 0.08, z + nz * 0.08), dir.set(-nx, -ny, -nz), 0.2);
  const b = world.hitBox >= 0 ? world.solid[world.hitBox] : null;
  if (!b) { colour.setRGB(0.5, 0.46, 0.4); return Surface.Stone; }
  // a trim, a door or a pane drawn there takes the hit
  const d = skin && b.mat !== Mat.Floor ? skin.depth(x, y, z, nx, ny, nz) : NaN;
  if (d === d) {
    stood.off = d;
    const m = skin!.mat & 31;
    if (m !== Mat.Wall) {
      const K = MAP.look, a = m === Mat.Shutter || m === Mat.Awning || m === Mat.Door ? (z > K.attackZ ? K.accents.attack : z < K.defendZ ? K.accents.defend : x < K.aX ? K.accents.a : x > K.bX ? K.accents.b : K.accents.mid) : [tints[m].r, tints[m].g, tints[m].b], l = LAYER_AVG[layers[m]];
      colour.setRGB(a[0] * l[0], a[1] * l[1], a[2] * l[2]);
      return kindOf(layers[m]);
    }
  }
  const c = gi.albedo(b, nx, ny, nz, x, y, z);
  colour.setRGB(c[0], c[1], c[2]);
  return b.mat === Mat.Floor ? (Math.abs(ny) > 0.5 && layers[b.mat] === L.Dirt ? Surface.Soft : Surface.Stone) : kindOf(layers[b.mat]);
}
