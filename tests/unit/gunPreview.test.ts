import { describe, expect, it } from 'vitest';
import { Euler, Vector3 } from 'three';
import { FILL, standBack } from '../../src/render/gunPreview';

/** the corners of a gun this tall, long and wide, round its middle */
const block = (w: number, h: number, l: number) => [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new Vector3(x * w / 2, y * h / 2, z * l / 2))));

/** how far out from the middle of the glow the furthest corner comes, over the whole turn (1: its dark rim) */
function reach(points: Vector3[], fov: number, aspect: number, d: number): number {
  const th = Math.tan((fov * Math.PI) / 360), v = new Vector3(), e = new Euler();
  let most = 0;
  for (let t = 0; t < 60; t += 0.1) {
    e.set(0.12 + 0.05 * Math.sin(t * 0.7), Math.PI / 2 + 0.95 * Math.sin(t * 0.45), 0);
    for (const p of points) { v.copy(p).applyEuler(e); most = Math.max(most, Math.hypot(v.x / (th * aspect), v.y / th) / (d - v.z)); }
  }
  return most;
}

describe('the armory\'s turning gun', () => {
  for (const [name, w, h, l] of [['a pistol', 0.04, 0.16, 0.2], ['a rifle', 0.07, 0.3, 0.9], ['a sniper rifle', 0.08, 0.28, 1.25]] as const)
    for (const aspect of [0.8, 1.15, 2]) it(`${name} fills the glow and stays inside it all the way round, window ${aspect} wide`, () => {
      const p = block(w, h, l), most = reach(p, 24, aspect, standBack(p, 24, aspect));
      expect(most).toBeLessThan(FILL * 1.01);
      expect(most).toBeGreaterThan(FILL * 0.97);
    });
});
