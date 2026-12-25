import { describe, expect, it, vi } from 'vitest';

/** Agents keep their own space: a full match on every map, then doorways, corners, stairs and friends. */
const MAPS = ['piazza', 'bazaar', 'relay', 'kora', 'cayo', 'hanabi', 'jantar', 'taj'];
/** closest two living agents may ever be, centre to centre (they aim for 0.8) */
const NEVER = 0.7;

async function load(mapId: string) {
  vi.resetModules();
  (globalThis as { name?: string }).name = mapId;
  const S = await import('../../src/sim/sim');
  const { defaultTuning } = await import('../../src/config/tuning');
  const { setupMode } = await import('../../src/sim/modes');
  const { Phase } = await import('../../src/sim/match');
  const { CollisionWorld } = await import('../../src/sim/collision');
  const start = (allies: number, bots: number, humans: { name: string; squad: number }[] = []) => {
    const sim = new S.Sim(defaultTuning(), undefined, 11);
    const s = setupMode('tdm', { size: 5, length: 'quick', primary: 0, buyS: 3, roundS: 60 });
    sim.startMatch(bots, 'normal', s.rules, { kind: 'tdm', allies, primary: 0, humans });
    return sim;
  };
  return { ...S, LIVE: Phase.Live as number, OVER: Phase.Over as number, CollisionWorld, start };
}
type Loaded = Awaited<ReturnType<typeof load>>;
type SimT = InstanceType<Loaded['Sim']>;

/** The closest two living agents on the same level, and who. */
function closest(sim: SimT): [number, string] {
  let min = Infinity, who = '';
  const A = sim.actors;
  for (let i = 1; i < A.length; i++) for (let j = 0; j < i; j++) {
    if (!A[i].alive || !A[j].alive || Math.abs(A[i].s.pos.y - A[j].s.pos.y) > 1.4) continue;
    const d = Math.hypot(A[i].s.pos.x - A[j].s.pos.x, A[i].s.pos.z - A[j].s.pos.z);
    if (d < min) { min = d; who = `${A[i].name} and ${A[j].name} at ${A[i].s.pos.x.toFixed(1)},${A[i].s.pos.y.toFixed(1)},${A[i].s.pos.z.toFixed(1)}`; }
  }
  return [min, who];
}

describe('agents keep their own space', () => {
  for (const mapId of MAPS) {
    it(`a full team match on ${mapId}`, async () => {
      const L = await load(mapId);
      const sim = L.start(4, 5);
      let min = Infinity, who = '', walls = 0;
      for (let k = 0; k < L.TICK_RATE * 60 * 8 && sim.match!.phase !== L.OVER; k++) {
        // the person runs about, turning as they go
        sim.step(sim.commands.write(sim.tick + 1, 0, 1, Math.sin(k * 0.004) * 3, 0, 0, 0));
        if (sim.match!.phase !== L.LIVE) continue;
        const [d, w] = closest(sim);
        if (d < min) { min = d; who = w; }
        if (k % 20 === 0) for (const a of sim.actors) if (a.alive && sim.world.overlapsCapsule(a.s.pos, 0.31, 1.75)) walls++;
      }
      expect(sim.match!.phase).toBe(L.OVER);
      expect(min, `closest: ${who}`).toBeGreaterThan(NEVER);
      expect(walls, 'agents inside a wall').toBe(0);
      // nobody was held up so long that it had to be lifted back onto its path
      expect(sim.actors.reduce((n, a) => n + (a.brain?.rescues ?? 0), 0)).toBeLessThan(2);
    }, 60_000);
  }

  /** An empty yard with a wall across it at z = 0 and a doorway `gap` wide in the middle. */
  function yard(L: Loaded, sim: SimT, gap: number) {
    const b = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => ({ cx, cy, cz, sx, sy, sz, rx: 0, collide: true });
    const world = new L.CollisionWorld([
      b(0, -0.5, 0, 40, 1, 40), b(-(gap / 2 + 5), 1.5, 0, 10, 3, 1.2), b(gap / 2 + 5, 1.5, 0, 10, 3, 1.2),
    ] as never);
    (sim as { world: unknown }).world = world;
    for (const a of sim.actors) { a.s.pos.set(15 - a.index, 0, 15); a.s.vel.set(0, 0, 0); a.s.grounded = true; a.guardUntil = 1e9; }
  }
  const put = (sim: SimT, i: number, x: number, z: number, yaw = 0) => { const s = sim.actors[i].s; s.pos.set(x, 0, z); s.prevPos.copy(s.pos); s.vel.set(0, 0, 0); s.yaw = yaw; };
  const warm = (L: Loaded, sim: SimT) => { while (sim.match!.phase !== L.LIVE) sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0, 0)); };

  it('a teammate in a doorway gives way to you', async () => {
    const L = await load('piazza');
    const sim = L.start(1, 0); warm(L, sim); yard(L, sim, 1.1);
    put(sim, 0, 0, 5); put(sim, 1, 0, 0);
    const bot = sim.actors[1]; bot.brain!.mode = 1 as never; bot.brain!.holdUntil = 1e9;
    let min = Infinity, t = 0;
    for (; t < 180 && sim.player.pos.z > -4; t++) { sim.step(sim.commands.write(sim.tick + 1, 0, 1, 0, 0, 0, 0)); min = Math.min(min, closest(sim)[0]); }
    expect(sim.player.pos.z).toBeLessThanOrEqual(-4);
    expect(t).toBeLessThan(150); // a clear run takes about 100
    expect(min).toBeGreaterThan(NEVER);
  });

  it('two friends: running into one standing still goes round or pushes past, never through', async () => {
    const L = await load('piazza');
    const sim = L.start(0, 1, [{ name: 'Friend', squad: 0 }]); warm(L, sim); yard(L, sim, 1.6);
    put(sim, 0, 0.1, 5); put(sim, 1, 0, 2);
    let min = Infinity;
    for (let t = 0; t < 240 && sim.player.pos.z > -4; t++) { sim.step(sim.commands.write(sim.tick + 1, 0, 1, 0, 0, 0, 0)); min = Math.min(min, closest(sim)[0]); }
    expect(sim.player.pos.z).toBeLessThanOrEqual(-4);
    expect(min).toBeGreaterThan(NEVER);
  });

  it('someone in a corner is not pushed into the wall', async () => {
    const L = await load('piazza');
    const sim = L.start(1, 0); warm(L, sim); yard(L, sim, 1.1);
    put(sim, 1, 3, 1.0); put(sim, 0, 3, 5);
    const bot = sim.actors[1]; bot.brain!.mode = 1 as never; bot.brain!.holdUntil = 1e9;
    for (let t = 0; t < 200; t++) {
      sim.step(sim.commands.write(sim.tick + 1, 0, 1, 0, 0, 0, 0));
      expect(sim.world.overlapsCapsule(bot.s.pos, 0.31, 1.75)).toBe(false);
      expect(closest(sim)[0]).toBeGreaterThan(NEVER);
    }
  });

  it('two people start on one spot and are apart at once, without a jolt', async () => {
    const L = await load('piazza');
    const sim = L.start(0, 1, [{ name: 'Friend', squad: 0 }]); warm(L, sim); yard(L, sim, 1.6);
    put(sim, 0, 5, 5); put(sim, 1, 5, 5);
    for (let t = 0; t < 12; t++) {
      const x = sim.player.pos.x, z = sim.player.pos.z;
      sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0, 0));
      expect(Math.hypot(sim.player.pos.x - x, sim.player.pos.z - z)).toBeLessThan(0.3);
    }
    expect(closest(sim)[0]).toBeGreaterThan(0.78);
    // and then nobody drifts
    const x = sim.player.pos.x, z = sim.player.pos.z;
    for (let t = 0; t < 60; t++) sim.step(sim.commands.write(sim.tick + 1, 0, 0, 0, 0, 0, 0));
    expect(Math.hypot(sim.player.pos.x - x, sim.player.pos.z - z)).toBeLessThan(0.01);
  });
});
