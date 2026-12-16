import type { Box } from './map';

// Face order: +x, -x, +y, -y, +z, -z. Each face lists 4 corner sign triples (CCW seen from outside).
const FACES: ReadonlyArray<{ n: [number, number, number]; c: ReadonlyArray<[number, number, number]> }> = [
  { n: [1, 0, 0],  c: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0],  c: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], c: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { n: [0, 0, 1],  c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

export interface FaceVisitor {
  /** called once per face with its 4 world-space corners (xyz * 4) and world normal */
  (box: Box, corners: Float32Array, normal: Float32Array): void;
}

const corners = new Float32Array(12);
const normal = new Float32Array(3);

/** Walks every face of every box in world space. */
export function forEachBoxFace(boxes: readonly Box[], visit: FaceVisitor, filter?: (b: Box) => boolean): void {
  for (const b of boxes) {
    if (filter && !filter(b)) continue;
    const cr = Math.cos(b.rx), sr = Math.sin(b.rx);
    for (const f of FACES) {
      for (let i = 0; i < 4; i++) {
        const lx = f.c[i][0] * b.sx / 2, ly = f.c[i][1] * b.sy / 2, lz = f.c[i][2] * b.sz / 2;
        // rotate about x: y' = y cos - z sin, z' = y sin + z cos
        corners[i * 3] = b.cx + lx;
        corners[i * 3 + 1] = b.cy + ly * cr - lz * sr;
        corners[i * 3 + 2] = b.cz + ly * sr + lz * cr;
      }
      normal[0] = f.n[0];
      normal[1] = f.n[1] * cr - f.n[2] * sr;
      normal[2] = f.n[1] * sr + f.n[2] * cr;
      visit(b, corners, normal);
    }
  }
}

/** Position-only triangle soup (non-indexed) for collision. */
export function buildCollisionPositions(boxes: readonly Box[]): Float32Array {
  const out: number[] = [];
  forEachBoxFace(boxes, (_b, c) => {
    // two triangles: 0-1-2, 0-2-3
    out.push(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]);
    out.push(c[0], c[1], c[2], c[6], c[7], c[8], c[9], c[10], c[11]);
  }, (b) => b.collide);
  return new Float32Array(out);
}
