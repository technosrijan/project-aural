import { TICK_RATE } from './core';
import type { Actor, Sim } from './sim';
import { Gun } from './weapons';

/**
 * Match rules: a 5-round elimination match, first to 3, you attacking against a
 * squad of bots holding the map. Each round has a buy phase (you can move inside
 * spawn, nobody can shoot), a live phase (eliminate the other side; when the
 * clock runs out the defenders win) and a short end. Money, shields and guns
 * carry over the way you'd expect from a tactical shooter: survive and you keep
 * your gun, die and you're back to a pistol. All of it runs on the sim tick, so a
 * server can run it unchanged later.
 */

export const enum Phase { Buy = 0, Live = 1, End = 2, Over = 3 }

/**
 * Modes. Strike: rounds of plant-and-defuse, sides swap at half. Team deathmatch:
 * two squads, respawns, first squad to the kill target. Free-for-all: everyone
 * against everyone, respawns, first player to the kill target.
 */
export type MatchKind = 'strike' | 'retake' | 'duel' | 'tdm' | 'ffa' | 'ladder';
/** everyone against everyone (Deathmatch, Gun Ladder) */
export const isFfaKind = (k: MatchKind): boolean => k === 'ffa' || k === 'ladder';
/** played in rounds with no respawns (Strike, Retake, Duel) */
export const isRoundMode = (k: MatchKind): boolean => k === 'strike' || k === 'retake' || k === 'duel';
/** has the charge: Strike (carried and planted) and Retake (planted at the start) */
export const hasCharge = (k: MatchKind): boolean => k === 'strike' || k === 'retake';

/** why a round ended (Ev.Phase slot) */
export const enum EndReason { Elimination = 0, Time = 1, Detonated = 2, Defused = 3, Health = 4, Draw = 5 }

export const enum ChargeState { Carried = 0, Dropped = 1, Planted = 2, Defused = 3, Detonated = 4 }

/** The charge the attackers carry in Strike: carried, dropped, planted, then defused or gone off. */
export class Charge {
  state = ChargeState.Carried;
  /** actor carrying it (Carried) */
  carrier = -1;
  x = 0; y = 0; z = 0;
  /** site it was planted on: 0 A, 1 B */
  site = -1;
  /** who is planting or defusing now, and for how long (seconds) */
  plantBy = -1; plantT = 0;
  defuseBy = -1; defuseT = 0;
  /** tick it goes off once planted */
  detonateAt = 0;
  reset(): void {
    this.state = ChargeState.Carried; this.carrier = -1; this.site = -1;
    this.plantBy = -1; this.plantT = 0; this.defuseBy = -1; this.defuseT = 0; this.detonateAt = 0;
  }
}

export const enum Item { None = 0, Rifle = 1, LightShield = 2, HeavyShield = 3, Smoke = 4, Smg = 5, Shotgun = 6, Sniper = 7 }
export const ITEM_COUNT = 8;
/** OR'd onto an item in a buy command to sell it back (buy phase only, this round's buys) */
export const SELL = 0x80;
/** buy command: you're done buying, start the round in 3 seconds */
export const READY = 0x7e;
/** buy command in Retake: pick loadout card 0 or 1 (CARD_PICK | i) */
export const CARD_PICK = 0x60;

export interface ItemDef { id: Item; name: string; price: number; }
/** in shop order: guns first, then gear */
export const ITEMS: readonly ItemDef[] = [
  { id: Item.Smg, name: 'Hornet', price: 1600 },
  { id: Item.Shotgun, name: 'Bulwark', price: 1800 },
  { id: Item.Rifle, name: 'Tempest', price: 2900 },
  { id: Item.Sniper, name: 'Longshot', price: 4600 },
  { id: Item.LightShield, name: 'Light shield', price: 400 },
  { id: Item.HeavyShield, name: 'Heavy shield', price: 1000 },
  { id: Item.Smoke, name: 'Smoke', price: 200 },
];
const BY_ID: ItemDef[] = [];
for (const it of ITEMS) BY_ID[it.id] = it;
export const itemDef = (id: Item): ItemDef => BY_ID[id];

/** the gun a primary weapon item gives, or -1 */
export const GUN_OF: readonly number[] = [-1, Gun.Rifle, -1, -1, -1, Gun.Smg, Gun.Shotgun, Gun.Sniper];
/** the shop item for a gun id */
export const ITEM_OF_GUN: readonly Item[] = [Item.Rifle, Item.None, Item.Smg, Item.Shotgun, Item.Sniper];
export const isGunItem = (id: Item): boolean => GUN_OF[id] >= 0;

export const SHIELD_OF = [0, 0, 25, 50, 0, 0, 0, 0];
/** share of each hit a shield soaks up while it lasts */
export const SHIELD_ABSORB = 0.66;
export const MAX_SMOKES = 2;
export const MAX_CREDITS = 9000;

export interface MatchRules {
  /** rounds to win the match */
  winRounds: number;
  buyS: number;
  roundS: number;
  endS: number;
  startCredits: number;
  winCredits: number;
  lossCredits: number;
  /** added per consecutive loss, up to 2 */
  lossBonus: number;
  killCredits: number;
  /** Strike: sides swap after this many rounds (0 never) */
  swapAfter: number;
  /** Strike: seconds to plant, to defuse, and from plant to detonation */
  plantS: number; defuseS: number; fuseS: number;
  /** metres from the charge that the blast kills */
  blastR: number;
  /** deathmatch modes: kills to win, time limit, respawn delay (seconds) */
  killTarget: number; timeS: number; respawnS: number;
  /** Strike: in the round that decides a level match, everyone has at least this much (0 off) */
  deciderCredits: number;
  /** sides swap every this many rounds (Retake: 1), 0 never */
  swapEvery: number;
  /** Gun Ladder: kills on each gun before you move up (the last gun takes one) */
  ladderKills: number;
}

export const RULES_DEFAULTS: MatchRules = {
  winRounds: 3, buyS: 20, roundS: 100, endS: 5, startCredits: 800, winCredits: 3000,
  lossCredits: 1900, lossBonus: 500, killCredits: 200,
  swapAfter: 0, plantS: 4, defuseS: 7, fuseS: 40, blastR: 12,
  killTarget: 40, timeS: 300, respawnS: 3, deciderCredits: 0, swapEvery: 0, ladderKills: 2,
};


export class Match {
  phase = Phase.Buy;
  round = 1;
  /** tick the current phase ends */
  phaseEnd = 0;
  /** rounds won (Strike) or kills (team deathmatch), by squad: [yours, theirs] */
  readonly score = [0, 0];
  /** squad that won the last round: 0 yours, 1 theirs, -1 none yet */
  lastWinner = -1;
  /** why: an EndReason */
  lastReason = 0;
  /** consecutive losses per squad, for the loss bonus */
  readonly lossStreak = [0, 0];
  /** winning squad (Strike, team deathmatch) or winning actor (free-for-all) */
  winner = -1;
  readonly charge = new Charge();
  /** Strike: the site the attacking bots go for this round (0 A, 1 B) */
  plan = 0;
  /** sides have swapped (Strike after half) */
  swapped = false;
  /** Retake: the two loadout cards on offer this round (indexes into LOADOUT_CARDS); Duel: the one card, twice */
  readonly cards = [0, 1];
  /** Duel: the fenced part of the map, x0, z0, x1, z1 (all zero otherwise) */
  readonly arena = [0, 0, 0, 0];
  /** Duel: the site the arena is built around (0 A, 1 B) */
  arenaSite = 0;

  constructor(public rules: MatchRules, public kind: MatchKind = 'strike') {}

}

/** Money for each player (per actor), what they bought this round (for sell-back). */
export class Loadout {
  credits = 0;
  shield = 0;
  smokes = 0;
  /** items bought this buy phase, so they can be sold back: counts by Item */
  readonly bought = new Uint8Array(ITEM_COUNT);
  /** shield value before this round's purchase, restored on sell */
  shieldBefore = 0;
  /** guns carried before this round's primary purchase, restored on sell */
  ownedBefore = 2;
  gunBefore: number = Gun.Rifle;
}

/** Applies one buy or sell for an actor. Returns true if anything changed. */
export function applyBuy(sim: Sim, a: Actor, code: number): boolean {
  const sell = (code & SELL) !== 0;
  const id = (code & 0x7f) as Item;
  if (id < Item.Rifle || id >= ITEM_COUNT) return false;
  const L = a.load, def = itemDef(id);
  if (sell) {
    if (L.bought[id] === 0) return false;
    L.bought[id]--;
    L.credits += def.price;
    if (isGunItem(id)) { a.w.owned = L.ownedBefore; a.w.gun[0] = L.gunBefore; sim.refillGuns(a); }
    else if (id === Item.LightShield || id === Item.HeavyShield) a.load.shield = L.shieldBefore;
    else if (id === Item.Smoke) L.smokes--;
    return true;
  }
  if (L.credits < def.price) return false;
  if (isGunItem(id)) {
    const gun = GUN_OF[id];
    if (a.w.has(0) && a.w.gun[0] === gun) return false;
    // swapping one primary bought this round for another refunds the first
    let other = Item.None;
    for (let i = 1; i < ITEM_COUNT; i++) if (isGunItem(i as Item) && L.bought[i]) other = i as Item;
    if (other !== Item.None) {
      if (L.credits + itemDef(other).price < def.price) return false;
      L.bought[other]--; L.credits += itemDef(other).price;
    } else {
      L.ownedBefore = a.w.owned; L.gunBefore = a.w.gun[0];
    }
    a.w.owned |= 1;
    a.w.gun[0] = gun;
    sim.refillGuns(a);
  } else if (id === Item.LightShield || id === Item.HeavyShield) {
    const val = SHIELD_OF[id];
    if (L.shield >= val) return false;
    // swapping one shield for the other refunds the first
    const other = id === Item.LightShield ? Item.HeavyShield : Item.LightShield;
    if (L.bought[other]) { L.bought[other]--; L.credits += itemDef(other).price; L.shield = L.shieldBefore; }
    else L.shieldBefore = L.shield;
    if (L.credits < def.price) return true;
    L.shield = val;
  } else if (id === Item.Smoke) {
    if (L.smokes >= MAX_SMOKES) return false;
    L.smokes++;
  }
  L.credits -= def.price;
  L.bought[id]++;
  return true;
}

/** How a bot spends at the start of a buy phase. */
export function botBuy(sim: Sim, a: Actor): void {
  const c = a.load.credits;
  if (!a.w.has(0) && c >= 2900 + 400 && sim.match!.round > 1) {
    applyBuy(sim, a, Item.Rifle);
    if (a.load.credits >= 1000) applyBuy(sim, a, Item.HeavyShield);
    else applyBuy(sim, a, Item.LightShield);
  } else if (!a.w.has(0) && c >= 1600 + 400 && sim.match!.round > 1) {
    // can't afford a rifle: an SMG or a shotgun, picked by who the bot is
    applyBuy(sim, a, a.index % 2 ? Item.Smg : Item.Shotgun);
    applyBuy(sim, a, Item.LightShield);
  } else if (a.w.has(0)) {
    if (a.load.credits >= 1000) applyBuy(sim, a, Item.HeavyShield);
    else if (a.load.credits >= 400) applyBuy(sim, a, Item.LightShield);
  } else if (c >= 400) {
    // pistol round or saving: just a light shield
    applyBuy(sim, a, Item.LightShield);
  }
}

export const secs = (ticks: number): number => ticks / TICK_RATE;
