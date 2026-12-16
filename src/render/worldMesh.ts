import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, LinearMipmapLinearFilter, Mesh,
  MeshLambertMaterial, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { forEachBoxFace } from '../sim/boxGeometry';
import { Mat, type Box } from '../sim/map';

// sRGB colours per material; converted to linear when written into the vertex buffer.
const MAT_COLOURS: Record<number, number> = {
  [Mat.Floor]: 0x8d9097,
  [Mat.Wall]: 0xb9b2a6,
  [Mat.Cover]: 0x9a7b5a,
  [Mat.SiteA]: 0x7f9bb8,
  [Mat.SiteB]: 0xb98f7a,
  [Mat.Spawn]: 0x7fae8c,
  [Mat.Range]: 0xd9c46a,
  [Mat.Trim]: 0xa9aeb8,
};

/** A grey-box grid texture drawn once on a canvas: 1 m cells, 2 m per tile. */
function makeGridTexture(maxAnisotropy: number): CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e9e9';
  g.fillRect(0, 0, size, size);
  // faint noise so large flat walls are not perfectly uniform
  const img = g.getImageData(0, 0, size, size);
  let seed = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = ((seed >> 16) & 15) - 8;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, size - 3, size - 3);
  g.strokeStyle = 'rgba(0,0,0,0.10)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(size / 2, 0); g.lineTo(size / 2, size);
  g.moveTo(0, size / 2); g.lineTo(size, size / 2);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = Math.min(4, maxAnisotropy);
  return t;
}

/**
 * Builds the whole static map as one indexed mesh: one draw call.
 * Vertex colours carry the material tint and a cheap baked darkening near the
 * floor (stand-in for lightmaps until M4). UVs are world-planar, 2 m per tile.
 */
export function buildWorldMesh(boxes: readonly Box[], maxAnisotropy: number): Mesh {
  let faces = 0;
  forEachBoxFace(boxes, () => { faces++; });
  const pos = new Float32Array(faces * 12);
  const nor = new Float32Array(faces * 12);
  const uv = new Float32Array(faces * 8);
  const col = new Float32Array(faces * 12);
  const idx = new Uint32Array(faces * 6);
  const colour = new Color();
  let f = 0;
  forEachBoxFace(boxes, (b, c, n) => {
    // skip faces nobody can see: undersides sitting on the floor
    colour.setHex(MAT_COLOURS[b.mat] ?? 0xff00ff);
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const shade = n[1] < -0.5 ? 0.6 : 1; // undersides (lintel) darker
    for (let i = 0; i < 4; i++) {
      const x = c[i * 3], y = c[i * 3 + 1], z = c[i * 3 + 2];
      const o = (f * 4 + i) * 3;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      nor[o] = n[0]; nor[o + 1] = n[1]; nor[o + 2] = n[2];
      let u: number, v: number;
      if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
      uv[(f * 4 + i) * 2] = u * 0.5;
      uv[(f * 4 + i) * 2 + 1] = v * 0.5;
      // contact darkening: vertical faces get darker toward the ground
      let ao = 1;
      if (ay < 0.5) ao = y <= 0.01 ? 0.62 : y < 1.2 ? 0.62 + 0.38 * (y / 1.2) : 1;
      const k = ao * shade;
      col[o] = colour.r * k; col[o + 1] = colour.g * k; col[o + 2] = colour.b * k;
    }
    const base = f * 4, io = f * 6;
    idx[io] = base; idx[io + 1] = base + 1; idx[io + 2] = base + 2;
    idx[io + 3] = base; idx[io + 4] = base + 2; idx[io + 5] = base + 3;
    f++;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const mat = new MeshLambertMaterial({ vertexColors: true, map: makeGridTexture(maxAnisotropy) });
  const mesh = new Mesh(g, mat);
  mesh.matrixAutoUpdate = false;
  mesh.name = 'world';
  return mesh;
}
