import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/arsenal/catalog';
import { CREDIT_CAP, HEAVY, Item, LIGHT, RULES_DEFAULTS, SHIELD_ABSORB, itemDef } from '../../src/sim/match';
import { STRIKE } from '../../src/sim/modes';

const price = (key: string) => CATALOG.find((g) => g.key === key)!.price;
const light = itemDef(Item.LightShield).price, heavy = itemDef(Item.HeavyShield).price;
const quick = { ...RULES_DEFAULTS, ...STRIKE.quick }, full = { ...RULES_DEFAULTS, ...STRIKE.full };

/* Round money and shields are Aural's own (29 Dec); what they buy is what players know. */
describe('round money and shields', () => {
  it('buys what a round is known to buy', () => {
    const start = RULES_DEFAULTS.startCredits, win = RULES_DEFAULTS.winCredits, kill = RULES_DEFAULTS.killCredits;
    // first round: a light shield with the Needle, or the revolver alone, never both
    expect(light + price('needle')).toBeLessThanOrEqual(start);
    expect(light + price('flicker')).toBeGreaterThan(start);
    expect(price('warden')).toBeLessThanOrEqual(start);
    expect(heavy).toBeGreaterThan(start);
    // a lost round: an SMG and a light shield in Full, the cheap rifle and a light shield in Quick
    expect(price('smg') + light).toBeLessThanOrEqual(full.lossCredits);
    expect(price('quill') + light).toBeGreaterThan(full.lossCredits);
    expect(price('quill') + light).toBeLessThanOrEqual(quick.lossCredits);
    // a won round: either main rifle, and one kill puts a light shield on top of the Tempest
    expect(price('saber')).toBeLessThanOrEqual(win);
    expect(price('rifle') + light).toBeGreaterThan(win);
    expect(price('rifle') + light).toBeLessThanOrEqual(win + kill);
    expect(CREDIT_CAP).toBeGreaterThan(price('sniper') + heavy);
  });

  it('every gun needs as many hits through a shield as it did against 25 and 50 points', () => {
    const hits = (dmg: number, pellets: number, shield: number, absorb: number) => {
      let hp = 100, n = 0;
      while (hp > 0) { n++; for (let p = 0; p < pellets && hp > 0; p++) { const s = Math.min(shield, Math.round(dmg * absorb)); shield -= s; hp -= dmg - s; } }
      return n;
    };
    const off: string[] = [];
    for (const g of CATALOG) for (const [zone, mult] of [['body', 1], ['head', g.stats.headMult], ['legs', g.stats.legMult]] as [string, number][]) for (const far of [1, (1 + g.stats.falloffMin) / 2, g.stats.falloffMin]) {
      const dmg = Math.round(g.stats.damage * mult * far), pellets = g.stats.pellets > 1 ? Math.round(g.stats.pellets * 0.7) : 1;
      for (const [now, was] of [[LIGHT, 25], [HEAVY, 50]]) if (hits(dmg, pellets, now, SHIELD_ABSORB) !== hits(dmg, pellets, was, 0.66)) off.push(`${g.name} ${zone} ${far} ${was}`);
    }
    // one exception: a Tempest past 45 m takes 4 body hits on a light shield, not 5
    expect(off).toEqual(['Tempest body 0.78 25']);
  });
});
