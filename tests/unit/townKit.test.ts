import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/sim/allMaps';
import { Mat, type Box } from '../../src/sim/mapTypes';
import { buildTownKit } from '../../src/world/townKit';

/** distance from a point to a box, with the box's top raised by `up` (roofs and parapets sit on top of houses) */
function dist(b: Box, x: number, y: number, z: number, up = 0): number {
  const y0 = b.cy - b.sy / 2, y1 = b.cy + b.sy / 2 + up;
  const dx = Math.max(0, Math.abs(x - b.cx) - b.sx / 2), dz = Math.max(0, Math.abs(z - b.cz) - b.sz / 2);
  const dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
  return Math.hypot(dx, dy, dz);
}
const inside = (b: Box, x: number, y: number, z: number) =>
  Math.abs(x - b.cx) < b.sx / 2 && Math.abs(y - b.cy) < b.sy / 2 && Math.abs(z - b.cz) < b.sz / 2;

describe.each(MAPS.map((m) => [m.id, m] as const))('town kit: %s', (_id, map) => {
  const K = map.look, kit = buildTownKit(map.boxes, map.geom!, { roofs: K.roofs, modern: K.modern, monastery: K.monastery, festival: K.festival, harbour: K.backdrop === 'sea' });
  const solid = map.boxes.filter((b) => b.collide && b.rx === 0 && b.cy > 0);
  const near = (x: number, y: number, z: number, up = 0) => {
    let best = Infinity;
    for (const b of solid) best = Math.min(best, dist(b, x, y, z, up));
    return best;
  };

  it('builds finite geometry within its budget', () => {
    const g = kit.geo;
    expect(g.triangles).toBeGreaterThan(10_000);
    expect(g.triangles).toBeLessThan(300_000);
    let bad = 0;
    for (const v of g.pos) if (!Number.isFinite(v)) bad++;
    for (const i of g.idx) if (i < 0 || i >= g.pos.length / 3) bad++;
    expect(bad).toBe(0);
  });

  it('dresses real street fronts: windows, doors, lamps and greenery on every map', () => {
    const n = (k: string) => kit.anchors.filter((a) => a.kind === k).length;
    expect(n('window')).toBeGreaterThan(100);
    expect(n('door')).toBeGreaterThan(30);
    expect(n('lamp')).toBeGreaterThan(15);
    if (!K.modern) expect(n('pot')).toBeGreaterThan(12);
  });

  it('has no floating pieces: every vertex is on or just off a wall, a crate, or the top of a house', () => {
    const g = kit.geo;
    const off: string[] = [];
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      // things stand on the roofs: a house can be drawn a storey taller than its block, with chimneys, rooms and masts on top
      if (near(x, y, z, map.look.roofs === 'flat' ? 9.5 : 5.2) > 1.3) off.push(`${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
    }
    expect(off.slice(0, 10)).toEqual([]);
  });

  it('keeps everything below head height within 0.1 m of a wall, so nothing changes how the map plays', () => {
    const g = kit.geo;
    let far = 0;
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      if (y > 2.3 || y < 0.01) continue;
      if (near(x, y, z) > 0.1) far++;
    }
    expect(far).toBe(0);
    // grass and pot plants stay close too
    const f = kit.foliage;
    const ffar: string[] = [];
    for (let i = 0; i < f.pos.length; i += 3) {
      const x = f.pos[i], y = f.pos[i + 1], z = f.pos[i + 2];
      if (y > 2.3) continue;
      if (near(x, y, z) > 0.25) ffar.push(`${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`);
    }
    expect(ffar.slice(0, 8)).toEqual([]);
  });

  it('fixes every piece to a house wall that looks onto open street', () => {
    const bad: string[] = [];
    for (const a of kit.anchors) {
      const bx = a.x - a.nx * 0.05, bz = a.z - a.nz * 0.05;
      const wall = map.boxes.some((b) => b.collide && b.mat === Mat.Wall && inside(b, bx, Math.min(a.y, 5), bz));
      const ox = a.x + a.nx * 0.3, oz = a.z + a.nz * 0.3;
      const open = oz > 48.6 || map.geom!.heightAt(ox, oz) === 0; // the practice range is open ground too
      if (!wall || !open) bad.push(`${a.kind} at ${a.x.toFixed(1)},${a.y.toFixed(1)},${a.z.toFixed(1)}`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('cuts every door and window out of its own block, no two overlapping, none reaching past the block', () => {
    const bad: string[] = [];
    kit.openings.forEach((o, i) => {
      const b = o.box, along = Math.abs(o.nx) > 0.5, c = along ? b.cz : b.cx, h = (along ? b.sz : b.sx) / 2;
      if (o.a0 < c - h || o.a1 > c + h || o.y0 < 0 || o.y1 > b.cy + b.sy / 2) bad.push(`past the block: ${i}`);
      for (let k = i + 1; k < kit.openings.length; k++) { const p = kit.openings[k]; if (p.box === b && p.nx === o.nx && p.nz === o.nz && p.a0 < o.a1 && p.a1 > o.a0 && p.y0 < o.y1 && p.y1 > o.y0) bad.push(`${i} over ${k}`); }
    });
    expect(bad).toEqual([]);
  });

  it('signs say something: every shop sign has a name and a picture', () => {
    expect(kit.plates.length).toBeGreaterThan(8);
    // no two shops with the same name side by side
    const shops = kit.plates.filter((p) => p.look && !p.look.poster && !p.look.square);
    for (const p of shops) for (const q of shops) if (p !== q && p.text === q.text) expect(Math.hypot(p.x - q.x, p.z - q.z), p.text).toBeGreaterThan(6);
    for (const p of kit.plates) { expect(p.text).toMatch(/^[A-Z0-9À-Ý&' ]{2,}$/); expect(p.look?.icon).toBeTruthy(); }
  });

  it('leaves doors clear: nothing solid stands in front of one', () => {
    const blocked: string[] = [];
    for (const a of kit.anchors.filter((k) => k.kind === 'door')) {
      for (const d of [0.3, 0.7]) {
        const x = a.x + a.nx * d, z = a.z + a.nz * d;
        if (solid.some((b) => inside(b, x, 1.0, z))) blocked.push(`${a.x.toFixed(1)},${a.z.toFixed(1)}`);
      }
    }
    expect(blocked).toEqual([]);
  });
});
