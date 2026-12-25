/**
 * A fire button that aims for you (Settings, Controls, "Fire button aims"): press it and the sights come up, then the gun
 * fires; let go and they go down again. It does what a hand on both buttons would, never better: the first shot waits
 * until the sights are nearly up, and a scope settles as it always does.
 *
 * - A shotgun fires at once from the hip: up close the wait would cost more than the sights give.
 * - A sniper scopes in while you hold, and the shot goes when you let go. A tap on the aim button, a reload or a swap
 *   while you hold calls it off. Scoped in by the aim button already, the press itself fires, as ever.
 * - The aim button's own aim is never touched: whoever was aiming before the press still is after it.
 */
export type AimKind = 'aim' | 'scope' | 'hip';
export interface FirePress { /** a finger is on such a button */ down: boolean; /** one landed, the last one lifted, since the last look */ pressed: boolean; lifted: boolean }
export interface GunNow { gun: number; kind: AimKind; /** loaded and not reloading (and a sniper's bolt is home) */ able: boolean; /** nothing in the magazine, and no reload under way */ empty: boolean }

/** ms from the press to the first shot: the sights take 170 to come all the way up, and are on the target by now */
export const RAISE_MS = 120;
/** ms the sights stay up after you let go, so tapping shot after shot doesn't bounce them */
export const LINGER_MS = 260;

export class FireAim {
  /** the button is holding the sights up now */
  on = false;
  private held = false;
  /** this press is an ordinary one: no aim, no wait */
  private plain = false;
  /** the trigger has been pulled in this press */
  private pulled = false;
  /** called off: nothing more comes of this press */
  private spent = false;
  /** let go before the sights were up: one shot still to come */
  private owed = false;
  private since = 0; private until = 0;
  private gun = -1; private kind: AimKind = 'hip';

  /** still busy after the finger has gone (a sprint waits for it) */
  get busy(): boolean { return this.on || this.owed; }

  /** One look a frame. aimOn: the aim button has the sights up. Says whether the trigger is pulled. */
  step(now: number, p: FirePress, g: GunNow, aimOn: boolean): boolean {
    let fire = false, aim = false;
    if (this.held && p.lifted) fire = this.release(now, g);
    if (p.pressed && !this.held) {
      this.held = true; this.pulled = this.spent = this.owed = false;
      this.gun = g.gun; this.kind = g.kind;
      this.plain = g.kind === 'hip' || (g.kind === 'scope' && aimOn);
    }
    if ((this.held || this.owed) && g.gun !== this.gun) {
      // another gun in hand: a sniper's hold must not turn into a burst from the next gun, or the other way round
      if (g.kind === 'scope' || this.kind === 'scope') this.spent = true;
      this.owed = false; this.until = 0; this.gun = g.gun;
    }
    this.kind = g.kind;
    if (this.held && !this.spent) {
      if (this.plain || g.kind === 'hip') fire = this.pulled = true;
      else if (g.kind === 'scope') { if (g.able) aim = true; else fire = g.empty; }
      else if (!g.able) fire = this.pulled = true;
      else { aim = true; if (this.ready(now, aimOn)) fire = this.pulled = true; }
    }
    // (a tap that came and went since the last look)
    if (this.held && !p.down && this.release(now, g)) fire = true;
    if (this.owed) {
      if (!g.able || g.kind !== 'aim') this.owed = false;
      else { aim = true; if (this.ready(now, aimOn)) { fire = true; this.owed = false; this.until = now + LINGER_MS; } }
    }
    this.on = aim || (now < this.until && g.kind !== 'hip');
    return fire;
  }

  private ready(now: number, aimOn: boolean): boolean {
    if (!this.on) this.since = now;
    return aimOn || this.pulled || now - this.since >= RAISE_MS;
  }

  private release(now: number, g: GunNow): boolean {
    this.held = false;
    if (this.spent || this.plain || g.gun !== this.gun || g.kind === 'hip' || !g.able) return false;
    if (g.kind === 'aim' && !this.pulled) { this.owed = true; return false; }
    this.until = now + LINGER_MS;
    return g.kind === 'scope';
  }

  /** Calls off a sniper's shot while the button is held. False if there was none to call off. */
  cancel(): boolean {
    if (!this.held || this.plain || this.spent || !this.on || this.kind !== 'scope') return false;
    this.spent = true; this.on = false; this.until = 0;
    return true;
  }
  /** the system took the finger away: that is not letting go */
  lost(): void { this.spent = true; }
  /** the sights come down now (a sniper's shot does that) */
  drop(): void { this.on = this.owed = false; this.until = 0; }
  reset(): void { this.drop(); this.held = false; }
}
