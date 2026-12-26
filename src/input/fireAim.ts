/**
 * A fire button that aims for you (Settings, Controls, "Fire button aims"): press it and the sights come up, then the gun
 * fires; let go and they go down at once. It does what a hand on both buttons would, never better: the first shot waits
 * until the sights are nearly up, and a scope settles as it always does.
 *
 * - A tap shorter than that wait fires as you let go. Only a shot already asked for keeps the sights up after the finger:
 *   one the gun is not ready for yet, or the rest of a burst.
 * - A shotgun fires at once from the hip: up close the wait would cost more than the sights give.
 * - A sniper scopes in while you hold, and the shot goes when you let go. A tap on the aim button, a reload or a swap
 *   while you hold calls it off. Scoped in by the aim button already, the press itself fires, as ever.
 * - The aim button's own aim is never touched: whoever was aiming before the press still is after it.
 */
export type AimKind = 'aim' | 'scope' | 'hip';
export interface FirePress { /** a finger is on such a button */ down: boolean; /** one landed, the last one lifted, since the last look */ pressed: boolean; lifted: boolean }
export interface GunNow { gun: number; kind: AimKind; /** loaded and not reloading (and a sniper's bolt is home) */ able: boolean; /** nothing in the magazine, and no reload under way */ empty: boolean; /** a shot has been asked for and is not out yet */ due?: boolean }

/** ms the sights take to come all the way up, and to go down (as render/viewmodel.ts moves them) */
const UP_MS = 170, DOWN_MS = 130;
/** ms from the press to the first shot, from the hip: the sights are on the target by then. Less when they are still on their way down. */
export const RAISE_MS = 120;
/** a sniper's scope stays up for its own shot, which brings it down (see drop); this long at the most, should none come */
export const SHOT_MS = 260;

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
  /** let go, with the shot not out yet */
  private last = false;
  /** how far up the sights are, 0 to 1 */
  private up = 0;
  private then = 0; private until = 0;
  private gun = -1; private kind: AimKind = 'hip';

  /** still busy after the finger has gone (a sprint waits for it) */
  get busy(): boolean { return this.on; }

  /** One look a frame. aimOn: the aim button has the sights up. Says whether the trigger is pulled. */
  step(now: number, p: FirePress, g: GunNow, aimOn: boolean): boolean {
    let fire = false, aim = false;
    const dt = Math.min(100, now - this.then); this.then = now;
    this.up = this.on || aimOn ? Math.min(1, this.up + dt / UP_MS) : Math.max(0, this.up - dt / DOWN_MS);
    if (this.held && p.lifted) fire = this.release(now, g);
    if (p.pressed && !this.held) {
      this.held = true; this.pulled = this.spent = this.last = false;
      this.gun = g.gun; this.kind = g.kind;
      this.plain = g.kind === 'hip' || (g.kind === 'scope' && aimOn);
    }
    if ((this.held || this.last) && g.gun !== this.gun) {
      // another gun in hand: a sniper's hold must not turn into a burst from the next gun, or the other way round
      if (g.kind === 'scope' || this.kind === 'scope') this.spent = true;
      this.last = false; this.until = 0; this.up = 0; this.gun = g.gun;
    }
    this.kind = g.kind;
    if (this.held && !this.spent) {
      if (this.plain || g.kind === 'hip') fire = this.pulled = true;
      else if (g.kind === 'scope') { if (g.able) aim = true; else fire = g.empty; }
      else if (!g.able) fire = this.pulled = true;
      else { aim = true; if (aimOn || this.pulled || this.up >= RAISE_MS / UP_MS - 1e-6) fire = this.pulled = true; }
    }
    // (a tap that came and went since the last look)
    if (this.held && !p.down && this.release(now, g)) fire = true;
    // what was asked for goes off as aimed: the sights stay for it, and no longer
    if (this.last) { if (fire || (g.due && g.kind === 'aim')) aim = true; else this.last = false; }
    this.on = aim || (now < this.until && g.kind !== 'hip');
    return fire;
  }

  private release(now: number, g: GunNow): boolean {
    this.held = false;
    if (this.spent || this.plain || g.gun !== this.gun || g.kind === 'hip' || !g.able) return false;
    if (g.kind === 'scope') { this.until = now + SHOT_MS; return true; }
    // (a tap: the shot goes now)
    this.last = true;
    return !this.pulled;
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
  drop(): void { this.on = this.last = false; this.until = 0; }
  reset(): void { this.drop(); this.held = false; }
}
