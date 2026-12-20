import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Sim, PLAYER_HEIGHT, PLAYER_RADIUS, moveActor, PlayerState, makeCommand, TICK_RATE } from '../../src/sim/sim';
import { defaultTuning } from '../../src/config/tuning';
import { MAPS, mapById } from '../../src/sim/allMaps';
import type { MapDef } from '../../src/sim/map';

function setup(map: MapDef = mapById('piazza')) {
  const t = defaultTuning();
  t.bots.count = 0;
  const sim = new Sim(t, undefined, 1, map);
  return { sim, t };
}

/** Walks a capsule from node a toward node b with the real movement code; returns metres short of b. */
function walk(sim: Sim, a: number, b: number): number {
  const nav = sim.nav, p = new PlayerState(), c = makeCommand();
  p.pos.set(nav.x[a], nav.y[a] + 0.05, nav.z[a]); p.prevPos.copy(p.pos);
  const limit = Math.ceil((nav.dist(a, b) / 4 + 3) * TICK_RATE);
  let jumps = 0, last = Infinity;
  for (let i = 0; i < limit; i++) {
    const dx = nav.x[b] - p.pos.x, dz = nav.z[b] - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.7 && Math.abs(nav.y[b] - p.pos.y) < 1.6) return 0;
    c.yaw = Math.atan2(-dx, -dz); c.moveX = 0; c.moveY = 1; c.buttons = 0;
    if (i % 30 === 29) { if (d > last - 0.4) { c.buttons = 1; jumps++; } last = d; }
    moveActor(p, c, sim.tuning.movement, sim.world, i);
  }
  return Math.hypot(nav.x[b] - p.pos.x, nav.z[b] - p.pos.z) + jumps * 0.01;
}

describe.each(MAPS.map((m) => [m.id, m] as const))('bot nav graph: %s', (id, map) => {
  it('every node stands on the floor, clear of walls', () => {
    const { sim } = setup(map);
    const nav = sim.nav, pos = new Vector3();
    for (let i = 0; i < nav.n; i++) {
      pos.set(nav.x[i], nav.y[i] + 0.02, nav.z[i]);
      expect(sim.world.overlapsCapsule(pos, PLAYER_RADIUS, PLAYER_HEIGHT), nav.names[i]).toBe(false);
      expect(nav.y[i], nav.names[i]).toBeGreaterThan(-0.1);
    }
  });

  it('every edge can be walked both ways with the real movement', () => {
    const { sim } = setup(map);
    const nav = sim.nav, bad: string[] = [];
    for (const [a, b] of map.navEdges) {
      const ia = nav.names.indexOf(a), ib = nav.names.indexOf(b);
      const fwd = walk(sim, ia, ib), back = walk(sim, ib, ia);
      if (fwd > 0) bad.push(`${a}->${b} short ${fwd.toFixed(2)}`);
      if (back > 0) bad.push(`${b}->${a} short ${back.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
    // and the check itself catches a route through the buildings (mid street to the A lane)
    const [wa, wb] = map.geom!.layout.wallCheck;
    expect(walk(sim, nav.names.indexOf(wa), nav.names.indexOf(wb))).toBeGreaterThan(1);
  });

  it('is connected, and A* finds routes from defender spawn to every node', () => {
    const { sim } = setup(map);
    const nav = sim.nav, out = new Int16Array(64), ds = nav.names.indexOf('DS');
    for (let i = 0; i < nav.n; i++) expect(nav.path(ds, i, out), nav.names[i]).toBeGreaterThan(0);
    const len = nav.path(ds, nav.names.indexOf('S0'), out);
    expect(out[0]).toBe(ds);
    expect(nav.names[out[len - 1]]).toBe('S0');
  });

  it('platform posts sit on top of the platforms', () => {
    const { sim } = setup(map);
    const y = (n: string) => sim.nav.y[sim.nav.names.indexOf(n)];
    if (id === 'piazza') { expect(y('AHEAVEN')).toBeCloseTo(1.8, 1); expect(y('BBALC')).toBeCloseTo(1.6, 1); }
    if (id === 'cayo') { expect(y('AFORT')).toBeCloseTo(1.8, 1); expect(y('BOFFICE')).toBeCloseTo(2.8, 1); expect(y('RAMPART')).toBeCloseTo(3.4, 1); expect(y('CISTERN')).toBeCloseTo(0, 1); }
    if (id === 'kora') { expect(y('AHEAVEN')).toBeCloseTo(2.4, 1); expect(y('BBALC')).toBeCloseTo(3.0, 1); expect(y('TERRACE')).toBeCloseTo(1.2, 1); }
    if (id === 'bazaar') { expect(y('AROOF')).toBeCloseTo(2.6, 1); expect(y('BDOCK')).toBeCloseTo(1.2, 1); expect(y('GALLERY')).toBeCloseTo(3.0, 1); }
  });

  it('push targets and posts exist', () => {
    const { sim } = setup(map);
    for (const n of map.pushTargets) expect(sim.nav.names, n).toContain(n);
    expect(sim.nav.posts.length).toBeGreaterThanOrEqual(5);
  });
});
