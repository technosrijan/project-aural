// Writes every layout map as JSON for the top-down drawing and sightline tools
// (aural/layouts/draw2.py in the project folder). Run: npx vite-node scripts/layoutJson.ts > /tmp/layouts.json
import { MAPS } from '../src/sim/allMaps';
import { blockers } from '../src/sim/layouts';

const out = MAPS.filter((m) => m.geom).map((m) => {
  const L = m.geom!.layout;
  const node = (n: string) => { const d = m.navNodes.find((q) => q.name === n)!; return [d.x, d.z]; };
  const mid = (r: readonly number[]) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  return {
    id: L.id, name: L.name,
    open: L.open, solid: L.solid, cover: blockers(L), window: L.window,
    plat: L.plat.filter((p) => !p.deck).map((p) => [p.r, p.h]), stairs: [...L.stairs, ...(L.stairsSouth ?? [])],
    // decks (walkways you can walk under) draw hatched like a roof and don't block sight on the ground
    roof: [...L.roof, ...(L.bridges ?? []), ...L.plat.filter((p) => p.deck).map((p) => p.r)],
    siteA: L.siteA, siteB: L.siteB, atk: L.atk, dfn: L.dfn,
    landmarks: L.landmarks ?? [],
    labels: (L.callouts ?? []).filter((c) => !/[◀▶▲▼]/.test(c.text)).map((c) => [c.text, c.x, c.z]),
    probes: { atk: node('S0'), dfn: node('DS'), A: mid(L.siteA), B: mid(L.siteB), mid: node(L.pushTargets[3] ?? 'MIDST') },
    sight: [],
    buildings: m.geom!.buildings.map((b) => [b.x0, b.z0, b.x1, b.z1, b.h]),
  };
});
console.log(JSON.stringify(out));
