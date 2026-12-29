import { CATALOG, type GunClass } from '../arsenal/catalog';
import { shellInMs, shellsMs } from '../arsenal/shells';

const CLASS_NAMES: Record<GunClass, string> = { sidearm: 'Pistol', smg: 'SMG', shotgun: 'Shotgun', rifle: 'Rifle', sniper: 'Sniper', heavy: 'Machine gun' };

/**
 * Weapons, simulated on the fixed tick. Everything here is deterministic: the
 * same commands and the same seed give the same shots, so netcode and replays
 * can be added later. Angles are degrees.
 *
 * Accuracy model (original numbers, tuned for touch: moving costs some accuracy, as in
 * mobile shooters, but not the near-total miss a mouse game uses):
 *  - the first shot from rest goes where the crosshair is (tiny base spread),
 *  - moving faster than the "accurate below" speed adds spread up to moveSpread at run speed,
 *  - being in the air adds airSpread,
 *  - each shot adds bloom, which recovers when you stop,
 *  - recoil follows a fixed pattern per gun, so it can be learned and pulled against,
 *    and recovers back down when you stop firing.
 */

/** Slot 0 holds the primary gun (rifle, SMG, shotgun, sniper or heavy), slot 1 the sidearm. */
export const enum Slot { Rifle = 0, Pistol = 1 }

/** Gun ids for the guns code refers to by name. Every gun is an entry in CATALOG (arsenal/catalog.ts). */
export const enum Gun { Rifle = 0, Pistol = 1, Smg = 2, Shotgun = 3, Sniper = 4 }
export const GUN_KEYS: readonly string[] = CATALOG.map((g) => g.key);
/** Display names, by gun id. */
export const GUN_NAMES: readonly string[] = CATALOG.map((g) => g.name);
/** What kind of gun each is, by gun id. */
export const GUN_KINDS: readonly string[] = CATALOG.map((g) => CLASS_NAMES[g.cls]);

export interface WeaponDef {
  name: string;
  auto: boolean;
  rpm: number;
  mag: number;
  reserve: number;
  reloadMs: number;
  equipMs: number;
  damage: number;
  headMult: number;
  legMult: number;
  /** spread from rest, degrees (cone half-angle) */
  baseSpread: number;
  /** extra spread at full run speed */
  moveSpread: number;
  airSpread: number;
  bloomPerShot: number;
  bloomMax: number;
  /** bloom recovered per second */
  bloomRecovery: number;
  /** spread multiplier while aiming */
  adsSpreadMult: number;
  /** recoil multiplier while aiming */
  adsRecoilMult: number;
  /** multiplies the gun's recoil pattern */
  recoilScale: number;
  /** recoil recovery rate (1/s, exponential) */
  recoilRecovery: number;
  /** ms without firing after which the pattern starts again from the first shot */
  patternResetMs: number;
  /** damage falls off linearly from falloffStart to falloffEnd metres, down to falloffMin x */
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  /** pellets per shot (shotgun); spread is shared out across the cone */
  pellets: number;
  /** a scoped gun: aiming zooms the view this many times and shows the scope */
  zoom: number;
  /** rounds per trigger pull (burst guns), fired at rpm; the next burst waits burstGapMs */
  burst?: number;
  burstGapMs?: number;
  /** fire rate climbs from rpm to this over the first dozen shots of a string (spin-up) */
  rpmMax?: number;
  /** after this many shots in a string the recoil settles to a third and bloom stops growing */
  steady?: number;
}

/** Damage multiplier for a hit at d metres. */
export function falloff(def: WeaponDef, d: number): number {
  if (d <= def.falloffStart) return 1;
  if (d >= def.falloffEnd) return def.falloffMin;
  return 1 - (1 - def.falloffMin) * (d - def.falloffStart) / (def.falloffEnd - def.falloffStart);
}

export const RIFLE_DEFAULTS: WeaponDef = CATALOG[Gun.Rifle].stats;
export const PISTOL_DEFAULTS: WeaponDef = CATALOG[Gun.Pistol].stats;

/** guns loaded a shell at a time, by gun id */
const SHELLS = CATALOG.map((g) => g.shells);
/** how long a pump is worked after a shot (as render/viewmodel.ts draws it) */
const PUMP_S = 0.5;
/** Recoil kicks per gun id (pitch up, yaw left) applied after shot i. Past the end the last eight repeat. */
const PATTERNS = CATALOG.map((g) => new Float32Array(g.pattern));
/** recoil never climbs past this (degrees) */
const RECOIL_MAX_PITCH = 9;
/** how fast a shot's kick is delivered (1/s, exponential): ~85% within 3 ticks */
const RECOIL_DELIVERY = 40;

/** Fraction of the move-spread a speed earns (0 at or below `accurateBelow`, 1 at run speed). */
export function moveFactor(speed: number, accurateBelow: number, runSpeed: number): number {
  if (speed <= accurateBelow) return 0;
  const f = (speed - accurateBelow) / Math.max(0.1, runSpeed - accurateBelow);
  return f > 1.2 ? 1.2 : f;
}

/** Current spread (cone half-angle, degrees) for a weapon in a given state. */
export function spreadFor(def: WeaponDef, bloom: number, speed: number, grounded: boolean, ads: boolean | number,
  accurateBelow: number, runSpeed: number): number {
  const still = def.baseSpread + bloom;
  let moving = def.moveSpread * moveFactor(speed, accurateBelow, runSpeed);
  if (!grounded) moving += def.airSpread;
  // aiming tightens the cone; it forgives movement less (a scope doesn't steady a running shooter).
  // ads may be a weight (0..1) while a scope settles in: the cone narrows geometrically, so a
  // half-settled scope is already far tighter than the hip, but a snap shot isn't a laser.
  const w = typeof ads === 'number' ? (ads <= 0 ? 0 : ads >= 1 ? 1 : ads) : ads ? 1 : 0;
  if (w === 0) return still + moving;
  if (w === 1) return still * def.adsSpreadMult + moving * Math.max(def.adsSpreadMult, 0.6);
  return still * Math.pow(def.adsSpreadMult, w) + moving * Math.pow(Math.max(def.adsSpreadMult, 0.6), w);
}

/** ticks a scope (zoom over 2) takes to settle to full accuracy, about 0.18 s at 60 Hz */
export const SCOPE_SETTLE_TICKS = 11;

/** How settled an aim is (0 hip .. 1 fully aimed). Iron sights and red dots are instant; scopes settle. */
export function adsWeight(def: WeaponDef, ads: boolean, adsTicks: number): number {
  if (!ads) return 0;
  return def.zoom > 2 ? Math.min(1, adsTicks / SCOPE_SETTLE_TICKS) : 1;
}

export class WeaponState {
  slot: Slot = Slot.Rifle;
  /** slot being switched to while equipping */
  readonly mag = new Int16Array(2);
  readonly reserve = new Int16Array(2);
  /** seconds until the next shot can fire */
  cooldown = 0;
  /** seconds left on a reload (0 = not reloading) */
  reloadT = 0;
  reloadTotal = 1;
  /** a reload shell by shell: how many it puts in (0: a magazine, all at once at the end), and how many are in */
  shellsOf = 0;
  shellsIn = 0;
  /** the gun was empty when this reload began */
  reloadEmpty = false;
  /** the trigger was pulled in it: it only closes the action now, and then the gun fires */
  reloadCut = false;
  /** asked for while the pump was still working after a shot: it begins once that is home */
  reloadDue = false;
  /** seconds since rounds last went in */
  sinceLoad = 99;
  /** seconds left on an equip/swap (0 = ready) */
  equipT = 0;
  equipTotal = 1;
  /** shots in the current string, for the recoil pattern */
  shotIdx = 0;
  /** seconds since the last shot */
  sinceShot = 99;
  bloom = 0;
  /** current recoil offset added to the aim, degrees */
  recoilP = 0;
  recoilY = 0;
  /** recoil from the latest shots not yet delivered: each kick arrives over a few ticks, like a punch */
  pendP = 0;
  pendY = 0;
  /** recoil at the start of this tick, so the view can blend between ticks */
  prevRecoilP = 0;
  prevRecoilY = 0;
  triggerPrev = false;
  /** seconds you can't fire after a sprint ends */
  sprintBlock = 0;
  /** a trigger tap that came while the gun couldn't fire yet (out of a sprint, between shots): it fires as soon as it can */
  tapBuf = 0;
  /** spread the last shot used (or would use), for the HUD */
  spread = 0;
  /** rounds left in the burst being fired (burst guns) */
  burstLeft = 0;

  /** which slots hold a gun: bit 0 primary, bit 1 sidearm */
  owned = 3;
  /** which gun is in each slot */
  readonly gun = new Uint8Array([Gun.Rifle, Gun.Pistol]);

  /** The gun in hand. */
  get current(): number { return this.gun[this.slot]; }

  /** Full ammo for every gun you carry; holds the best one. defs is indexed by gun id. */
  refill(defs: readonly WeaponDef[], owned = this.owned): void {
    this.owned = owned;
    for (let i = 0; i < 2; i++) { const d = defs[this.gun[i]]; this.mag[i] = d.mag; this.reserve[i] = d.reserve; }
    this.slot = (owned & 1) ? Slot.Rifle : Slot.Pistol;
    this.cooldown = 0; this.reloadT = 0; this.reloadDue = false; this.equipT = 0; this.shotIdx = 0; this.sinceShot = 99;
    this.bloom = 0; this.recoilP = 0; this.recoilY = 0; this.triggerPrev = false; this.sprintBlock = 0; this.tapBuf = 0;
    this.pendP = 0; this.pendY = 0; this.prevRecoilP = 0; this.prevRecoilY = 0; this.burstLeft = 0;
  }

  get reloading(): boolean { return this.reloadT > 0; }
  get equipping(): boolean { return this.equipT > 0; }

  startReload(def: WeaponDef): boolean {
    const s = this.slot;
    if (this.reloadT > 0 || this.equipT > 0 || this.mag[s] >= def.mag || this.reserve[s] <= 0) return false;
    const sh = SHELLS[this.current];
    if (sh && this.mag[s] > 0 && this.sinceShot < PUMP_S) { this.reloadDue = true; return false; }
    this.reloadDue = false;
    this.reloadEmpty = this.mag[s] <= 0; this.reloadCut = false; this.shellsIn = 0;
    this.shellsOf = sh ? Math.min(def.mag - this.mag[s], this.reserve[s]) : 0;
    this.reloadTotal = this.reloadT = (sh ? shellsMs(sh, this.shellsOf, this.reloadEmpty) : def.reloadMs) / 1000;
    this.burstLeft = 0;
    return true;
  }

  has(slot: Slot): boolean { return (this.owned & (1 << slot)) !== 0; }

  startSwap(to: Slot, def: WeaponDef): boolean {
    if (!this.has(to)) return false;
    if (to === this.slot && this.equipT <= 0) return false;
    this.slot = to;
    this.reloadT = 0; this.reloadDue = false; // switching cancels a reload
    this.equipTotal = this.equipT = def.equipMs / 1000;
    this.shotIdx = 0; this.bloom = 0; this.pendP = 0; this.pendY = 0; this.burstLeft = 0;
    return true;
  }

  /**
   * Advances timers by dt and decides whether a shot fires this tick.
   * Returns 1 if a shot fired (ammo spent; the caller applies recoil with kick()),
   * 2 for a trigger pull on an empty magazine, 0 otherwise.
   */
  tick(def: WeaponDef, dt: number, trigger: boolean): number {
    const s = this.slot;
    this.prevRecoilP = this.recoilP; this.prevRecoilY = this.recoilY;
    // deliver pending kick: about half per tick, so a shot's climb lands over ~50 ms
    if (this.pendP !== 0 || this.pendY !== 0) {
      const k = 1 - Math.exp(-RECOIL_DELIVERY * dt);
      const dp = this.pendP * k, dy = this.pendY * k;
      this.recoilP += dp; this.recoilY += dy;
      this.pendP -= dp; this.pendY -= dy;
      if (Math.abs(this.pendP) < 1e-4 && Math.abs(this.pendY) < 1e-4) {
        this.recoilP += this.pendP; this.recoilY += this.pendY; this.pendP = 0; this.pendY = 0;
      }
    }
    const pressed = trigger && !this.triggerPrev;
    this.triggerPrev = trigger;
    this.sinceShot += dt; this.sinceLoad += dt;
    let closed = false;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.sprintBlock > 0) this.sprintBlock -= dt;
    if (this.equipT > 0) { this.equipT -= dt; if (this.equipT < 0) this.equipT = 0; }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      const sh = this.shellsOf > 0 ? SHELLS[this.current] : undefined;
      if (sh) {
        // each shell counts as it goes in
        while (!this.reloadCut && this.shellsIn < this.shellsOf && (this.reloadTotal - this.reloadT) * 1000 >= shellInMs(sh, this.shellsIn, this.reloadEmpty)) {
          this.shellsIn++;
          if (this.mag[s] < def.mag && this.reserve[s] > 0) { this.mag[s]++; this.reserve[s]--; this.sinceLoad = 0; }
        }
        // the trigger ends it with what is in; a gun that was empty is closed first
        if (pressed && this.mag[s] > 0) {
          if (this.reloadEmpty) { this.reloadCut = true; this.reloadT = Math.min(this.reloadT, (sh.close + sh.end) / 1000); }
          else { this.reloadT = 0; this.cooldown = Math.max(this.cooldown, sh.stop / 1000); }
        }
        if (this.reloadCut && this.reloadT <= sh.end / 1000) { this.reloadT = 0; closed = true; }
        if (this.reloadT <= 0) this.reloadT = 0;
      } else if (this.reloadT <= 0) {
        this.reloadT = 0; this.sinceLoad = 0;
        const need = def.mag - this.mag[s];
        const take = Math.min(need, this.reserve[s]);
        this.mag[s] += take; this.reserve[s] -= take;
      }
    }
    // recovery when not firing
    if (this.sinceShot > 60 / def.rpm * 1.2) {
      const k = 1 - Math.exp(-def.recoilRecovery * dt);
      this.recoilP -= this.recoilP * k;
      this.recoilY -= this.recoilY * k;
      this.bloom = Math.max(0, this.bloom - def.bloomRecovery * dt);
    }
    if (this.sinceShot * 1000 > def.patternResetMs) this.shotIdx = 0;

    if (pressed || closed) this.tapBuf = 0.25; else if (this.tapBuf > 0) this.tapBuf -= dt;
    if (this.reloadT > 0) this.tapBuf = 0;
    let wants = (def.auto ? trigger : pressed) || this.tapBuf > 0;
    const burst = def.burst ?? 1;
    if (burst > 1) {
      // a pull fires the whole burst, held or not; the next pull waits for the gap
      if (wants && this.burstLeft === 0 && this.cooldown <= 0 && this.equipT <= 0 && this.reloadT <= 0 && this.sprintBlock <= 0) this.burstLeft = burst;
      wants = this.burstLeft > 0;
    }
    if (!wants || this.cooldown > 0 || this.equipT > 0 || this.reloadT > 0 || this.sprintBlock > 0) return 0;
    if (this.mag[s] <= 0) { this.tapBuf = 0; this.burstLeft = 0; return pressed ? 2 : 0; }
    this.tapBuf = 0; this.reloadDue = false;
    this.mag[s]--;
    // spin-up guns fire faster through the first dozen rounds of a string
    const rpm = def.rpmMax ? def.rpm + (def.rpmMax - def.rpm) * Math.min(1, this.shotIdx / 12) : def.rpm;
    this.cooldown += 60 / rpm;
    if (burst > 1) {
      this.burstLeft--;
      if (this.burstLeft === 0) this.cooldown += (def.burstGapMs ?? 250) / 1000;
    }
    if (this.cooldown < 0) this.cooldown = 0;
    this.sinceShot = 0;
    return 1;
  }

  /** Applies this shot's recoil and bloom. Call after the shot's direction was taken. */
  kick(def: WeaponDef, ads: boolean): void {
    const pat = PATTERNS[this.gun[this.slot]];
    const n = pat.length / 2;
    let i = this.shotIdx;
    if (i >= n) { const loop = Math.min(8, n); i = n - loop + ((i - n) % loop); }
    if (i < 0) i = 0;
    // a machine gun settles once it's been firing a while
    const settled = def.steady !== undefined && this.shotIdx >= def.steady;
    const m = def.recoilScale * (ads ? def.adsRecoilMult : 1) * (settled ? 0.35 : 1);
    this.pendP += pat[i * 2] * m;
    this.pendY += pat[i * 2 + 1] * m;
    if (this.recoilP + this.pendP > RECOIL_MAX_PITCH) this.pendP = Math.max(0, RECOIL_MAX_PITCH - this.recoilP);
    this.shotIdx++;
    if (!settled) this.bloom = Math.min(def.bloomMax, this.bloom + def.bloomPerShot);
    else this.bloom = Math.max(0, this.bloom - def.bloomPerShot * 0.5);
  }

}
