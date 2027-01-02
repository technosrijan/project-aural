import { GyroResampler } from './gyroResample';
import type { Tuning } from '../config/tuning';
import { FireAim, type GunNow } from './fireAim';
import { orientationAngle, pxPerCm } from '../platform/device';
import { gameAngle, toGame, vw } from '../platform/viewport';

const GP = { x: 0, y: 0 };
import { gyroToLook } from './gyroMap';
import { gyroCurve } from './gyroCurve';

/** What a touch is doing for its whole life. Decided once, on pointerdown. */
const enum Role { None, Joystick, Look, Fire, Button, Edit }

interface Slot {
  id: number;          // pointerId, -1 = free
  role: Role;
  button: string;      // HUD id for Button / Fire roles
  lastX: number;
  lastY: number;
  lastT: number;
  /** a fire button that also aims, decided when it was pressed */
  aims: boolean;
  /** the aim button: the finger has moved far enough to be turning the view, and not only pressing */
  swiping: boolean;
}

/** cm a finger on the aim button may wander before it turns the view, so a tap or a resting finger leaves the crosshair alone */
const SWIPE_FROM = 0.12;

const MAX_SLOTS = 10;

export interface HudLike {
  editing: boolean;
  hitTest(x: number, y: number): string | null;
  editDown(pointerId: number, x: number, y: number): void;
  editMove(pointerId: number, x: number, y: number): void;
  editUp(pointerId: number): void;
  setPressed(id: string, on: boolean): void;
  setToggled(id: string, on: boolean): void;
  /** joystick home: centre and radius in CSS px */
  joystick(): { x: number; y: number; r: number };
  joystickMode(): 'floating' | 'fixed';
  joystickOpacity(): number;
  setJoystickActive(on: boolean): void;
}

/**
 * Touch, mouse, keyboard and gyro, turned into the same few numbers the game reads
 * once per frame. Every touch is tracked by pointerId in a fixed slot table and
 * keeps the role it was given on pointerdown (joystick, look, fire, a button), so
 * two thumbs never steal each other's input. Look deltas come from each pointer's
 * own previous position; nothing is smoothed.
 */
export class Controls {
  // ---- outputs (read by the game loop) ----
  moveX = 0;
  moveY = 0;
  /** degrees accumulated since the last drain; touch/mouse and gyro kept apart so aim assist only scales touch */
  lookYaw = 0;
  lookPitch = 0;
  gyroYaw = 0;
  gyroPitch = 0;
  fireHeld = false;
  jumpHeld = false;
  /** aiming down sights: by the aim button, or by a fire button that aims too */
  get ads(): boolean { return this.aimOn || this.fireAim.on; }
  set ads(on: boolean) { this.aimOn = on; if (!on) this.fireAim.drop(); }
  /** the aim button's (or key's) own aim */
  private aimOn = false;
  private readonly fireAim = new FireAim();
  private readonly aimPress = { down: false, pressed: false, lifted: false };
  /** does this fire button aim as it fires (Settings): snipers have a setting of their own */
  private aims(button: string): boolean { const f = this.tuning.fire, a = this.zoom > 2 ? f.scopes : f.aims; return a === 'both' || a === (button === 'fireLeft' ? 'left' : 'right'); }
  /** how far the gun in hand zooms when aiming (look speed scales down with it) */
  zoom = 1.25;
  walk = false;
  /** sprint lock is on: run forward at sprint speed, hands free, until cancelled */
  sprint = false;
  /** timestamp (performance.now) of the newest look event, for the input-age readout */
  lastLookEventT = 0;
  /** raw gyro rates (deg/s), for the overlay */
  gyroRawA = 0; gyroRawB = 0; gyroRawG = 0;
  gyroActive = false;
  /** gyro readings so far, and moves of a finger that turn the view (for the record of a match) */
  gyroCount = 0; lookCount = 0;
  private gyroOut = { yaw: 0, pitch: 0 };
  pointerEvents = 0;
  /** called on taps of HUD buttons that are actions, not held inputs */
  onAction: (id: string) => void = () => {};

  private readonly slots: Slot[] = [];
  private readonly keys = new Set<string>();
  /** V held: plant or defuse (keyboard) */
  get actKey(): boolean { return this.keys.has('KeyV'); }
  private joyBaseX = 0; private joyBaseY = 0;
  private joyX = 0; private joyY = 0;
  private joyActive = false;
  private readonly joyBase: HTMLDivElement;
  private readonly joyKnob: HTMLDivElement;
  private readonly sprintBadge: HTMLDivElement;
  /** thumb is past the edge in the sprint direction this instant (badge preview) */
  private sprintArmed = false;
  /** the stick is pushed past the sprint edge right now (sprint comes back on when the trigger lets go) */
  private joyOver = false;
  /** a sprint to take back up after a burst, once the shot is out */
  relockPending = false;
  /** Called by the game once the last trigger press has fired (or lapsed): sprint again if the stick is still pushed. */
  /** a peek, a crouch or aiming in holds the run off while it lasts (the stick pushed past the edge doesn't re-lock it) */
  private get holdsSprint(): boolean { return this.ads || this.crouch || this.leanL || this.leanR; }
  relockSprint(): void {
    // (a fire button that aims may still have a shot to let out: the run waits for it)
    if (!this.relockPending || this.fireAim.busy) return;
    this.relockPending = false;
    if (!this.fireHeld && this.joyActive && this.joyOver && !this.holdsSprint && !this.walk) { this.sprint = true; this.updateBadge(); this.recompute(); }
  }
  private readonly gyroRs = new GyroResampler();
  private readonly gyroTake = { yaw: 0, pitch: 0 };
  private mouseLocked = false;
  private mouseFire = false;
  /** a fire press since the game last looked: a tap that starts and ends between two frames still counts */
  private fireTapped = false;
  /** crouching and leaning, as the buttons (and their tap / hold / mixed modes) leave them */
  crouch = false;
  leanL = false;
  leanR = false;
  private readonly downAt = new Map<string, number>();
  private readonly fromOff = new Map<string, boolean>();
  /** A press of a mode button: hold turns it on, tap flips it, mixed turns it on (or off if on). */
  private pressMode(id: 'ads' | 'crouch' | 'leanL' | 'leanR', now: number): void {
    const mode = id === 'ads' ? this.tuning.input.adsMode : id === 'crouch' ? this.tuning.input.crouchMode : this.tuning.input.peekMode;
    const cur = id === 'ads' ? this.aimOn : this[id];
    // holding a sniper's shot on a fire button that aims: the aim button calls it off
    if (id === 'ads' && !cur && this.fireAim.cancel()) { this.downAt.set(id, now); this.fromOff.set(id, false); this.hud.setToggled('ads', false); return; }
    this.downAt.set(id, now);
    this.fromOff.set(id, !cur);
    this.setMode(id, mode === 'hold' ? true : !cur);
  }
  /** Its release: hold lets go; mixed lets go only if it was held a moment (a long press acts as hold). */
  private releaseMode(id: 'ads' | 'crouch' | 'leanL' | 'leanR', now: number): void {
    const mode = id === 'ads' ? this.tuning.input.adsMode : id === 'crouch' ? this.tuning.input.crouchMode : this.tuning.input.peekMode;
    const held = now - (this.downAt.get(id) ?? now);
    if (mode === 'hold' || (mode === 'mixed' && this.fromOff.get(id) && held > this.tuning.input.mixedMs)) this.setMode(id, false);
  }
  private setMode(id: 'ads' | 'crouch' | 'leanL' | 'leanR', on: boolean): void {
    if (id === 'ads') { this.aimOn = on; this.rescopePending = false; if (on) this.cancelSprint(); }
    else if (id === 'crouch') { this.crouch = on; if (on) this.cancelSprint(); }
    else {
      // one lean at a time: leaning the other way switches sides
      this[id] = on;
      if (on) { if (id === 'leanL') this.leanR = false; else this.leanL = false; this.cancelSprint(); }
      this.hud.setToggled('leanL', this.leanL); this.hud.setToggled('leanR', this.leanR);
    }
    this.hud.setToggled(id, this[id]);
    // let go of the last of them with the stick still pushed past its edge: the run picks up again
    if (!on && !this.holdsSprint && !this.fireHeld && this.joyActive && this.joyOver && !this.walk) { this.sprint = true; this.updateBadge(); this.recompute(); }
  }
  /** Lean bits for the command: buttons or the keyboard (Q and E). */
  get leanLeft(): boolean { return this.leanL || this.keys.has('KeyQ'); }
  get leanRight(): boolean { return this.leanR || this.keys.has('KeyE'); }
  get crouching(): boolean { return this.crouch || this.keys.has('ControlLeft'); }

  /**
   * Is the trigger pulled this frame: held, or tapped since the last look (even if the finger has already lifted).
   * A fire button that aims goes by the gun in hand (fireAim.ts).
   */
  trigger(now: number, gun: GunNow): boolean {
    let byAim = false, other = this.mouseFire;
    for (const s of this.slots) if (s.id !== -1 && s.role === Role.Fire) { if (s.aims) byAim = true; else other = true; }
    // (fireHeld with no finger down: a test holds the trigger)
    const plain = other || (this.fireHeld && !byAim) || this.fireTapped, was = this.ads;
    this.fireTapped = false;
    this.aimPress.down = byAim;
    const fire = this.fireAim.step(now, this.aimPress, gun, this.aimOn);
    this.aimPress.pressed = this.aimPress.lifted = false;
    if (this.ads !== was) this.hud.setToggled('ads', this.ads);
    return plain || fire;
  }

  constructor(private readonly layer: HTMLElement, private readonly tuning: Tuning, private readonly hud: HudLike) {
    for (let i = 0; i < MAX_SLOTS; i++) this.slots.push({ id: -1, role: Role.None, button: '', lastX: 0, lastY: 0, lastT: 0, aims: false, swiping: false });

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'joy-base';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'joy-knob';
    this.joyBase.appendChild(this.joyKnob);
    document.body.appendChild(this.joyBase);
    this.sprintBadge = document.createElement('div');
    this.sprintBadge.className = 'sprint-badge';
    this.sprintBadge.textContent = 'SPRINT';
    document.body.appendChild(this.sprintBadge);

    const opts = { passive: false } as const;
    layer.addEventListener('pointerdown', this.onDown, opts);
    window.addEventListener('pointermove', this.onMove, opts);
    window.addEventListener('pointerup', this.onUp, opts);
    window.addEventListener('pointercancel', this.onUp, opts);
    // iOS can drop pointercancel when a system edge swipe takes a touch (WebKit 239014).
    // When the last finger lifts, nothing can still be held.
    window.addEventListener('touchend', this.onTouchEnd, opts);
    window.addEventListener('touchcancel', this.onTouchEnd, opts);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    document.addEventListener('pointerlockchange', () => {
      this.mouseLocked = document.pointerLockElement === layer;
      if (!this.mouseLocked) this.mouseFire = false;
    });
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseButton);
    window.addEventListener('mouseup', this.onMouseButton);
    // release everything whenever the app loses focus
    const release = () => this.releaseAll();
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
    window.addEventListener('pagehide', release);
    window.addEventListener('blur', release);
  }

  get activePointers(): number {
    let n = 0;
    for (const s of this.slots) if (s.id !== -1) n++;
    return n;
  }

  /** Clears every held input. Safe to call any time. */
  releaseAll(): void {
    for (const s of this.slots) {
      if (s.id !== -1 && (s.role === Role.Button || s.role === Role.Fire)) this.hud.setPressed(s.button, false);
      s.id = -1; s.role = Role.None;
    }
    this.joyActive = false; this.joyX = this.joyY = 0;
    this.joyBase.style.display = 'none';
    this.hud.setJoystickActive(false);
    this.fireHeld = false; this.jumpHeld = false; this.mouseFire = false; this.fireTapped = false;
    this.fireAim.reset(); this.aimPress.pressed = this.aimPress.lifted = false; this.hud.setToggled('ads', this.ads);
    this.sprint = false; this.sprintArmed = false;
    this.crouch = this.leanL = this.leanR = false;
    for (const id of ['crouch', 'leanL', 'leanR']) this.hud.setToggled(id, false);
    this.keys.clear();
    this.recompute();
  }

  // ---------------------------------------------------------------- touch
  private slotFor(id: number): Slot | null {
    for (const s of this.slots) if (s.id === id) return s;
    return null;
  }
  private freeSlot(): Slot | null {
    for (const s of this.slots) if (s.id === -1) return s;
    return null;
  }

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    this.pointerEvents++;
    // the touch in game coordinates (the page may be turned, see viewport.ts)
    const gp = toGame(e.clientX, e.clientY, GP), gx = gp.x, gy = gp.y;
    if (e.pointerType === 'mouse') {
      // desktop: click to lock the pointer, then mouse look like a PC game
      if (this.hud.hitTest(gx, gy) === null && !this.hud.editing && !this.mouseLocked) {
        this.layer.requestPointerLock?.();
        return;
      }
    }
    const s = this.freeSlot();
    if (!s) return;
    s.id = e.pointerId;
    s.lastX = gx; s.lastY = gy; s.lastT = e.timeStamp;
    if (this.hud.editing) { s.role = Role.Edit; this.hud.editDown(e.pointerId, gx, gy); return; }

    const hit = this.hud.hitTest(gx, gy);
    if (hit === 'fire' || hit === 'fireLeft') {
      s.role = Role.Fire; s.button = hit;
      this.hud.setPressed(hit, true);
      s.aims = this.aims(hit);
      if (s.aims) this.aimPress.pressed = true; else this.fireTapped = true;
      this.cancelSprint();
    } else if (hit) {
      s.role = Role.Button; s.button = hit; s.swiping = false;
      this.hud.setPressed(hit, true);
      if (hit === 'ads' || hit === 'crouch' || hit === 'leanL' || hit === 'leanR') this.pressMode(hit, e.timeStamp);
      else if (hit === 'walk') { this.walk = !this.walk; this.hud.setToggled('walk', this.walk); if (this.walk) this.cancelSprint(); }
      else if (hit === 'jump') { if (this.crouch) this.setMode('crouch', false); } // jump stands you up
      else this.onAction(hit);
    } else if (!this.joyActive && this.joystickStarts(gx, gy)) {
      s.role = Role.Joystick;
      this.joyActive = true;
      // touching the stick again takes over from a hands-free sprint; pushing
      // forward past the edge again re-locks it
      this.cancelSprint();
      const home = this.hud.joystick();
      if (this.hud.joystickMode() === 'fixed') { this.joyBaseX = home.x; this.joyBaseY = home.y; }
      else { this.joyBaseX = gx; this.joyBaseY = gy; }
      this.joyX = this.joyY = 0;
      this.joyBase.style.display = 'block';
      this.joyBase.style.opacity = String(Math.max(0.35, this.hud.joystickOpacity()));
      this.hud.setJoystickActive(true);
      this.placeJoystick();
      // a fixed stick reads the thumb's offset from the home centre straight away
      if (this.hud.joystickMode() === 'fixed') this.moveJoystick(gx, gy);
    } else {
      s.role = Role.Look;
    }
    this.recompute();
  };

  private onMove = (e: PointerEvent): void => {
    const s = this.slotFor(e.pointerId);
    if (!s) return;
    e.preventDefault();
    this.pointerEvents++;
    const gp = toGame(e.clientX, e.clientY, GP), x = gp.x, y = gp.y;
    const dx = x - s.lastX, dy = y - s.lastY, dt = e.timeStamp - s.lastT;
    if (s.role === Role.Button) {
      if (s.button !== 'ads' || !this.tuning.input.adsDrag) return;
      if (!s.swiping) {
        // (measured from where it landed; the view starts from here, so nothing jumps)
        if (Math.hypot(dx, dy) < SWIPE_FROM * pxPerCm(this.tuning)) return;
        s.swiping = true; s.lastX = x; s.lastY = y; s.lastT = e.timeStamp;
        return;
      }
    }
    s.lastX = x; s.lastY = y; s.lastT = e.timeStamp;
    switch (s.role) {
      case Role.Look: this.addLook(dx, dy, dt, 1); break;
      // the right fire button aims as you drag it; the left one only fires unless the player asks
      case Role.Fire: if (s.button !== 'fireLeft' || this.tuning.fire.leftDrag) this.addLook(dx, dy, dt, this.tuning.fire.dragMult); break;
      // swiping on the aim button turns the view too, if the player has that on
      case Role.Button: this.addLook(dx, dy, dt, 1); break;
      case Role.Joystick: this.moveJoystick(x, y); break;
      case Role.Edit: this.hud.editMove(e.pointerId, x, y); break;
      default: break;
    }
  };

  private onUp = (e: PointerEvent): void => {
    const s = this.slotFor(e.pointerId);
    if (!s) return;
    e.preventDefault();
    this.pointerEvents++;
    if (s.role === Role.Joystick) {
      this.joyActive = false; this.joyX = this.joyY = 0;
      this.joyBase.style.display = 'none';
      this.hud.setJoystickActive(false);
      this.sprintArmed = false; this.joyOver = false;
      this.updateBadge();
    } else if (s.role === Role.Button || s.role === Role.Fire) {
      this.hud.setPressed(s.button, false);
      const b = s.button;
      if (b === 'ads' || b === 'crouch' || b === 'leanL' || b === 'leanR') this.releaseMode(b, e.timeStamp);
      if (s.role === Role.Fire) {
        s.id = -1; s.role = Role.None;
        if (s.aims && !this.slots.some((o) => o.id !== -1 && o.role === Role.Fire && o.aims)) {
          this.aimPress.lifted = true;
          if (e.type === 'pointercancel') this.fireAim.lost();
        }
        this.recompute();
        // the thumb kept the stick past the edge through the burst: back to sprinting, once the
        // game has let the shot out (see relockSprint), or a quick tap would be swallowed by the sprint
        if (!this.fireHeld && this.joyActive && this.joyOver) this.relockPending = true;
      }
    } else if (s.role === Role.Edit) {
      this.hud.editUp(e.pointerId);
    }
    s.id = -1; s.role = Role.None;
    this.recompute();
  };

  private onTouchEnd = (e: TouchEvent): void => {
    if ((e.touches ? e.touches.length : 0) === 0 && this.activePointers > 0) {
      // pointerup/cancel for every touch should already have arrived; if one was lost, drop it now
      for (const s of this.slots) if (s.id !== -1 && s.role !== Role.None) {
        if (s.role === Role.Edit) this.hud.editUp(s.id);
      }
      const hadMouse = this.mouseLocked;
      this.releaseAll();
      this.mouseLocked = hadMouse;
    }
  };

  private addLook(dxPx: number, dyPx: number, dtMs: number, mult: number): void {
    const t = this.tuning.look;
    const ppc = pxPerCm(this.tuning);
    const dxCm = dxPx / ppc, dyCm = dyPx / ppc;
    let gain = 1;
    if (t.curveExponent !== 1 && dtMs > 0) {
      const speed = Math.hypot(dxCm, dyCm) / (dtMs / 1000); // cm/s
      gain = Math.pow(speed / t.curveRefSpeed, t.curveExponent - 1);
      gain = Math.min(t.curveMaxGain, Math.max(t.curveMinGain, gain));
    }
    const k = t.sensitivity * gain * mult * this.scopeK(t.adsMult, t.scopeMult);
    this.lookYaw -= dxCm * k;
    this.lookPitch -= dyCm * k * t.verticalMult * (t.invertY ? -1 : 1);
    this.lastLookEventT = performance.now();
    this.lookCount++;
  }

  /** Where a new left-side touch becomes the movement stick. */
  private joystickStarts(x: number, y: number): boolean {
    const home = this.hud.joystick();
    if (this.hud.joystickMode() === 'fixed') return Math.hypot(x - home.x, y - home.y) <= home.r * 1.5;
    // floating: anywhere in the left zone, which always reaches past the stick's home
    return x < Math.max(vw() * this.tuning.joystick.zoneWidth, home.x + home.r * 1.5);
  }

  private joyRadius(): number { return this.hud.joystick().r; }

  private moveJoystick(x: number, y: number): void {
    const j = this.tuning.joystick;
    const R = this.joyRadius();
    let dx = x - this.joyBaseX, dy = y - this.joyBaseY;
    const d = Math.hypot(dx, dy);
    // forward = up the screen, within about 35 degrees of straight up
    const forward = dy < 0 && Math.abs(dx) < -dy * 0.7;
    if (d > R) {
      if (j.sprintPull > 0 && forward) {
        // past the edge going forward: the base stays put so the overshoot can be measured
        // while the trigger is held the stick runs but never re-locks a sprint, or the shot would be swallowed
        this.joyOver = d > R * (1 + j.sprintPull);
        if (this.joyOver && !this.fireHeld && !this.holdsSprint) this.sprint = true;
        this.sprintArmed = true;
      } else if (j.follow && this.hud.joystickMode() === 'floating') {
        // drag the base along so reversing direction responds immediately
        this.joyBaseX = x - (dx / d) * R; this.joyBaseY = y - (dy / d) * R;
      }
      dx = (dx / d) * R; dy = (dy / d) * R;
    } else {
      this.sprintArmed = false;
      this.joyOver = false;
    }
    if (!(d > R && j.sprintPull > 0 && forward)) this.joyOver = false;
    let mx = dx / R, my = -dy / R;
    const m = Math.hypot(mx, my), dz = j.deadzone;
    if (m < dz) { mx = 0; my = 0; } else { const k = (m - dz) / (1 - dz) / m; mx *= k; my *= k; }
    // pulling back or well off to the side ends a locked sprint
    if (this.sprint && !(my > 0.5 && my > Math.abs(mx))) this.sprint = false;
    this.joyX = mx; this.joyY = my;
    this.placeJoystick(dx, dy);
    this.updateBadge();
    this.recompute();
  }

  /** Ends a locked sprint (fire, aim, walk, or touching the stick do this). */
  cancelSprint(): void {
    if (!this.sprint) return;
    this.sprint = false;
    this.updateBadge();
    this.recompute();
  }

  private updateBadge(): void {
    const b = this.sprintBadge;
    const show = this.sprint || this.sprintArmed;
    b.classList.toggle('on', show);
    b.classList.toggle('locked', this.sprint);
    if (!show) return;
    const R = this.joyRadius();
    // sits just above where the thumb has to reach
    b.style.transform = `translate(${this.joyBaseX}px, ${this.joyBaseY - R * (1 + this.tuning.joystick.sprintPull) - 18}px) translate(-50%, -50%)`;
  }

  private placeJoystick(kx = 0, ky = 0): void {
    const R = this.joyRadius();
    const b = this.joyBase.style;
    b.width = b.height = 2 * R + 'px';
    b.transform = `translate(${this.joyBaseX - R}px, ${this.joyBaseY - R}px)`;
    this.joyKnob.style.transform = `translate(${R + kx}px, ${R + ky}px) translate(-50%, -50%)`;
  }

  // ---------------------------------------------------------------- keyboard + mouse
  private onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement)?.closest?.('textarea, input')) return;
    const down = e.type === 'keydown';
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
    if (down && !e.repeat) {
      if (e.code === 'KeyZ') { this.aimOn = !this.aimOn; this.rescopePending = false; this.hud.setToggled('ads', this.ads); if (this.ads) this.cancelSprint(); }
      if (e.code === 'KeyC') { this.walk = !this.walk; this.hud.setToggled('walk', this.walk); if (this.walk) this.cancelSprint(); }
      if (e.code === 'KeyF') { this.sprint = !this.sprint; this.updateBadge(); }
      if (e.code === 'Backquote') this.onAction('debug');
      if (e.code === 'KeyP') this.onAction('settings');
      if (e.code === 'KeyR') this.onAction('reload');
      if (e.code === 'KeyX') this.onAction('swap');
      if (e.code === 'KeyG') this.onAction('ability');
      if (e.code === 'KeyB') this.onAction('shop');
      if (e.code === 'Digit1') this.onAction('slot0');
      if (e.code === 'Digit2') this.onAction('slot1');
    }
    this.recompute();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.mouseLocked) return;
    const k = this.tuning.look.mouseSens * this.scopeK(this.tuning.look.adsMult, this.tuning.look.scopeMult);
    this.lookYaw -= e.movementX * k;
    this.lookPitch -= e.movementY * k * (this.tuning.look.invertY ? -1 : 1);
    this.lastLookEventT = performance.now();
  };

  private onMouseButton = (e: MouseEvent): void => {
    if (!this.mouseLocked) return;
    if (e.button === 0) { this.mouseFire = e.type === 'mousedown'; if (this.mouseFire) { this.fireTapped = true; this.cancelSprint(); } }
    if (e.button === 2 && e.type === 'mousedown') { this.aimOn = !this.aimOn; this.rescopePending = false; this.hud.setToggled('ads', this.ads); if (this.ads) this.cancelSprint(); }
    this.recompute();
  };

  private recompute(): void {
    let fire = this.mouseFire, jump = this.keys.has('Space');
    for (const s of this.slots) {
      if (s.id === -1) continue;
      if (s.role === Role.Fire) fire = true;
      if (s.role === Role.Button && s.button === 'jump') jump = true;
    }
    this.fireHeld = fire;
    this.jumpHeld = jump;
    if (this.joyActive) { this.moveX = this.joyX; this.moveY = this.joyY; }
    else if (this.sprint) { this.moveX = 0; this.moveY = 1; } // hands-free sprint
    else {
      const k = this.keys;
      this.moveX = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      this.moveY = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
      if (this.moveX && this.moveY) { this.moveX *= Math.SQRT1_2; this.moveY *= Math.SQRT1_2; }
    }
    this.walkKey = this.keys.has('ShiftLeft');
  }
  /** shift held on a keyboard */
  walkKey = false;

  // ---------------------------------------------------------------- gyro
  /** Must be called from inside a tap handler: iOS only grants motion access during a user gesture. */
  async requestGyro(): Promise<string> {
    const DME = (window as any).DeviceMotionEvent;
    if (!DME) return 'This browser has no motion sensors.';
    try {
      if (typeof DME.requestPermission === 'function') {
        const r = await DME.requestPermission();
        if (r !== 'granted') return 'Motion access was not allowed. iOS remembers this until the app is reinstalled or Safari website data is cleared.';
      }
    } catch (err) {
      return 'Motion permission failed: ' + String((err as Error)?.message ?? err);
    }
    if (!this.gyroActive) {
      window.addEventListener('devicemotion', this.onMotion);
      this.gyroActive = true;
    }
    return 'ok';
  }

  private onMotion = (e: DeviceMotionEvent): void => {
    const r = e.rotationRate;
    if (!r) return;
    const a = r.alpha ?? 0, b = r.beta ?? 0, g = r.gamma ?? 0;
    this.gyroRawA = a; this.gyroRawB = b; this.gyroRawG = g;
    const g0 = this.tuning.gyro;
    let yawRate = 0, pitchRate = 0;
    if (!(g0.mode === 'off' || (g0.mode === 'ads' && !this.ads))) {
      gyroToLook(gameAngle(orientationAngle()), a, b, this.gyroOut);
      yawRate = this.gyroOut.yaw; pitchRate = this.gyroOut.pitch;
      yawRate = gyroCurve(yawRate, g0.deadzone);
      pitchRate = gyroCurve(pitchRate, g0.deadzone);
      const zs = this.scopeK(g0.adsMult, g0.scopeMult);
      yawRate *= g0.sensitivity * zs * (g0.invertX ? -1 : 1);
      pitchRate *= g0.sensitivity * zs * g0.verticalMult * (g0.invertY ? -1 : 1);
    }
    // samples are spread evenly over frames in sampleGyro(), not added as they arrive
    // event time when it is on the page clock (it should be); otherwise the time it reached us
    const nowT = performance.now();
    const t = Math.abs(e.timeStamp - nowT) < 1000 ? e.timeStamp : nowT;
    this.gyroRs.push(t, yawRate, pitchRate);
    this.gyroCount++;
  };

  /**
   * Moves the gyro rotation up to the time `t` a frame stands for (ms, same clock as event timestamps)
   * into gyroYaw/gyroPitch. Call once at the start of each frame, before reading them.
   */
  sampleGyro(t: number): void {
    if (!this.gyroActive) return;
    this.gyroRs.take(t, this.gyroTake);
    this.gyroYaw += this.gyroTake.yaw;
    this.gyroPitch += this.gyroTake.pitch;
  }

  /** the newest gyro reading: when it was taken (ms, -1: none yet) and how fast it turns the view (deg/s) */
  get gyroAt(): number { return this.gyroActive ? this.gyroRs.newest : -1; }
  get gyroRate(): number { return this.gyroRs.yawRate; }

  /** Sensitivity factor for the sight in use: 1 at the hip, the aimed-in or the scope setting when aimed (sniper zooms over 2x). */
  private scopeK(ads: number, scope: number): number {
    return this.ads ? (this.zoom > 2 ? scope : ads) : 1;
  }

  /** Leaves aim (a sniper unscopes after each shot). */
  dropAds(rescope = false): void {
    if (!this.ads) return;
    // (only the aim button's own aim comes back by itself)
    this.rescopePending = rescope && this.aimOn;
    this.ads = false;
    this.hud.setToggled('ads', false);
  }
  /** set when a sniper shot dropped the scope and it should come back once the gun is ready */
  rescopePending = false;
  /** Scopes back in after a sniper shot, unless the player did something else meanwhile. */
  rescope(): void {
    if (!this.rescopePending) return;
    this.rescopePending = false;
    if (this.aimOn || this.sprint) return;
    this.aimOn = true;
    this.hud.setToggled('ads', true);
  }
}
