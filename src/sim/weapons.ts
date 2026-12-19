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

/** Slot 0 holds the primary gun (rifle, SMG, shotgun or sniper), slot 1 the sidearm. */
export const enum Slot { Rifle = 0, Pistol = 1 }

/** Every gun in the game. A gun's id is what weapon events carry. */
export const enum Gun { Rifle = 0, Pistol = 1, Smg = 2, Shotgun = 3, Sniper = 4 }
export const GUN_COUNT = 5;
export const GUN_KEYS = ['rifle', 'pistol', 'smg', 'shotgun', 'sniper'] as const;
export type GunKey = typeof GUN_KEYS[number];
/** Display names, by gun id. */
export const GUN_NAMES = ['Tempest', 'Ember', 'Hornet', 'Bulwark', 'Longshot'];
/** What kind of gun each is, by gun id. */
export const GUN_KINDS = ['Rifle', 'Pistol', 'SMG', 'Shotgun', 'Sniper'];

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
}

/** Damage multiplier for a hit at d metres. */
export function falloff(def: WeaponDef, d: number): number {
  if (d <= def.falloffStart) return 1;
  if (d >= def.falloffEnd) return def.falloffMin;
  return 1 - (1 - def.falloffMin) * (d - def.falloffStart) / (def.falloffEnd - def.falloffStart);
}

export const RIFLE_DEFAULTS: WeaponDef = {
  name: 'Rifle', auto: true, rpm: 600, mag: 25, reserve: 75, reloadMs: 2200, equipMs: 650,
  damage: 40, headMult: 4, legMult: 0.85,
  baseSpread: 0.1, moveSpread: 1.7, airSpread: 5, bloomPerShot: 0.12, bloomMax: 1.3, bloomRecovery: 6,
  adsSpreadMult: 0.6, adsRecoilMult: 0.75, recoilScale: 0.8, recoilRecovery: 6, patternResetMs: 380,
  falloffStart: 20, falloffEnd: 45, falloffMin: 0.78, pellets: 1, zoom: 1.25,
};

export const PISTOL_DEFAULTS: WeaponDef = {
  name: 'Pistol', auto: false, rpm: 400, mag: 12, reserve: 36, reloadMs: 1500, equipMs: 450,
  damage: 26, headMult: 3, legMult: 0.85,
  baseSpread: 0.25, moveSpread: 1.2, airSpread: 3.5, bloomPerShot: 0.35, bloomMax: 2, bloomRecovery: 7,
  adsSpreadMult: 0.7, adsRecoilMult: 0.85, recoilScale: 1, recoilRecovery: 9, patternResetMs: 300,
  falloffStart: 12, falloffEnd: 32, falloffMin: 0.65, pellets: 1, zoom: 1.15,
};

/** Fast, forgiving on the move, falls off quickly. */
export const SMG_DEFAULTS: WeaponDef = {
  name: 'SMG', auto: true, rpm: 820, mag: 30, reserve: 90, reloadMs: 1900, equipMs: 500,
  damage: 26, headMult: 2.75, legMult: 0.85,
  baseSpread: 0.35, moveSpread: 0.6, airSpread: 3, bloomPerShot: 0.1, bloomMax: 1.6, bloomRecovery: 7,
  adsSpreadMult: 0.75, adsRecoilMult: 0.8, recoilScale: 0.6, recoilRecovery: 8, patternResetMs: 300,
  falloffStart: 12, falloffEnd: 30, falloffMin: 0.7, pellets: 1, zoom: 1.15,
};

/** Pump action: ten pellets, deadly up close, nothing at range. */
export const SHOTGUN_DEFAULTS: WeaponDef = {
  name: 'Shotgun', auto: false, rpm: 68, mag: 6, reserve: 24, reloadMs: 2600, equipMs: 700,
  damage: 17, headMult: 2, legMult: 0.85,
  baseSpread: 3.0, moveSpread: 0.6, airSpread: 1.5, bloomPerShot: 0.4, bloomMax: 0.8, bloomRecovery: 2,
  adsSpreadMult: 0.85, adsRecoilMult: 0.9, recoilScale: 1, recoilRecovery: 5, patternResetMs: 900,
  falloffStart: 6, falloffEnd: 16, falloffMin: 0.35, pellets: 10, zoom: 1.1,
};

/** Bolt action: one body shot through light armour, wild unless scoped and still. */
export const SNIPER_DEFAULTS: WeaponDef = {
  name: 'Sniper', auto: false, rpm: 42, mag: 5, reserve: 10, reloadMs: 3600, equipMs: 900,
  damage: 150, headMult: 1.7, legMult: 0.85,
  baseSpread: 4, moveSpread: 6, airSpread: 10, bloomPerShot: 0, bloomMax: 0, bloomRecovery: 10,
  adsSpreadMult: 0.005, adsRecoilMult: 1, recoilScale: 1, recoilRecovery: 4, patternResetMs: 1400,
  falloffStart: 200, falloffEnd: 250, falloffMin: 1, pellets: 1, zoom: 3.2,
};

/**
 * Recoil kicks (pitch up, yaw left) applied after shot i. The rifle climbs for
 * about ten shots, then drifts right, then left: a shape you can learn to pull.
 * Past the end the last eight repeat.
 */
const RIFLE_PATTERN = new Float32Array([
  0.32, 0.00,  0.42, 0.03,  0.52, -0.02,  0.60, 0.04,  0.66, -0.06,  0.66, 0.08,  0.58, 0.10,  0.46, 0.06,
  0.34, -0.18,  0.24, -0.28,  0.16, -0.32,  0.12, -0.30,  0.10, -0.22,  0.10, 0.20,  0.10, 0.32,  0.10, 0.36,
  0.10, 0.30,  0.10, 0.18,  0.10, -0.24,  0.10, -0.34,  0.10, -0.34,  0.10, -0.20,  0.10, 0.24,  0.10, 0.34,
]);
const PISTOL_PATTERN = new Float32Array([0.9, 0.0, 1.0, 0.12, 1.0, -0.14, 1.1, 0.1]);
const SMG_PATTERN = new Float32Array([
  0.22, 0.00,  0.28, 0.04,  0.32, -0.04,  0.34, 0.08,  0.30, -0.10,  0.24, 0.16,  0.18, 0.20,  0.12, -0.16,
  0.10, -0.24,  0.08, 0.22,  0.08, 0.26,  0.08, -0.20,  0.08, -0.26,  0.08, 0.20,  0.08, 0.24,  0.08, -0.22,
]);
const SHOTGUN_PATTERN = new Float32Array([3.2, 0.2, 3.2, -0.3, 3.2, 0.3, 3.2, -0.2, 3.2, 0.25, 3.2, -0.25, 3.2, 0.2, 3.2, -0.2]);
const SNIPER_PATTERN = new Float32Array([4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2, 4.5, 0.3, 4.5, -0.3, 4.5, 0.2, 4.5, -0.2]);
const PATTERNS = [RIFLE_PATTERN, PISTOL_PATTERN, SMG_PATTERN, SHOTGUN_PATTERN, SNIPER_PATTERN];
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
export function spreadFor(def: WeaponDef, bloom: number, speed: number, grounded: boolean, ads: boolean,
  accurateBelow: number, runSpeed: number): number {
  const still = def.baseSpread + bloom;
  let moving = def.moveSpread * moveFactor(speed, accurateBelow, runSpeed);
  if (!grounded) moving += def.airSpread;
  // aiming tightens the cone; it forgives movement less (a scope doesn't steady a running shooter)
  return ads ? still * def.adsSpreadMult + moving * Math.max(def.adsSpreadMult, 0.6) : still + moving;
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
  /** spread the last shot used (or would use), for the HUD */
  spread = 0;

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
    this.cooldown = 0; this.reloadT = 0; this.equipT = 0; this.shotIdx = 0; this.sinceShot = 99;
    this.bloom = 0; this.recoilP = 0; this.recoilY = 0; this.triggerPrev = false; this.sprintBlock = 0;
    this.pendP = 0; this.pendY = 0; this.prevRecoilP = 0; this.prevRecoilY = 0;
  }

  get reloading(): boolean { return this.reloadT > 0; }
  get equipping(): boolean { return this.equipT > 0; }

  startReload(def: WeaponDef): boolean {
    const s = this.slot;
    if (this.reloadT > 0 || this.equipT > 0 || this.mag[s] >= def.mag || this.reserve[s] <= 0) return false;
    this.reloadTotal = this.reloadT = def.reloadMs / 1000;
    return true;
  }

  has(slot: Slot): boolean { return (this.owned & (1 << slot)) !== 0; }

  startSwap(to: Slot, def: WeaponDef): boolean {
    if (!this.has(to)) return false;
    if (to === this.slot && this.equipT <= 0) return false;
    this.slot = to;
    this.reloadT = 0; // switching cancels a reload
    this.equipTotal = this.equipT = def.equipMs / 1000;
    this.shotIdx = 0; this.bloom = 0; this.pendP = 0; this.pendY = 0;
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
    this.sinceShot += dt;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.sprintBlock > 0) this.sprintBlock -= dt;
    if (this.equipT > 0) { this.equipT -= dt; if (this.equipT < 0) this.equipT = 0; }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloadT = 0;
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

    const wants = def.auto ? trigger : pressed;
    if (!wants || this.cooldown > 0 || this.equipT > 0 || this.reloadT > 0 || this.sprintBlock > 0) return 0;
    if (this.mag[s] <= 0) return pressed ? 2 : 0;
    this.mag[s]--;
    this.cooldown += 60 / def.rpm;
    if (this.cooldown < 0) this.cooldown = 0;
    this.sinceShot = 0;
    return 1;
  }

  /** Applies this shot's recoil and bloom. Call after the shot's direction was taken. */
  kick(def: WeaponDef, ads: boolean): void {
    const pat = PATTERNS[this.gun[this.slot]];
    const n = pat.length / 2;
    let i = this.shotIdx;
    if (i >= n) i = n - 8 + ((i - n) % 8);
    if (i < 0) i = 0;
    const m = def.recoilScale * (ads ? def.adsRecoilMult : 1);
    this.pendP += pat[i * 2] * m;
    this.pendY += pat[i * 2 + 1] * m;
    if (this.recoilP + this.pendP > RECOIL_MAX_PITCH) this.pendP = Math.max(0, RECOIL_MAX_PITCH - this.recoilP);
    this.shotIdx++;
    this.bloom = Math.min(def.bloomMax, this.bloom + def.bloomPerShot);
  }

}
