/**
 * The fight HUD: health, ammo, reload bar, hit marker, damage direction, kill feed
 * and the death screen. Plain DOM, written only when a value changes, moved with
 * transform and opacity so it never triggers layout in the frame loop.
 */
import { KillMark } from './killMark';
import { GUN_NAMES } from '../sim/weapons';
import { gunMark } from '../ui/gunMark';
import { faceNamed } from '../ui/faces';
import { freeSpot, taken } from '../ui/spots';

/** What the death screen says about how you went down. */
export interface DeathInfo {
  /** who did it, 'a fall' or 'the blast' */
  killer: string; agent: string; gun: number; head: boolean;
  /** the health they were left with, and the damage you did to them in that life */
  left: number; dealt: number;
}

export class CombatHud {
  private readonly root: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly hpEl: HTMLDivElement;
  private readonly ammoMag: HTMLSpanElement;
  private readonly ammoRes: HTMLSpanElement;
  private readonly gunName: HTMLElement;
  private readonly score: HTMLDivElement;
  private readonly reload: HTMLDivElement;
  private readonly reloadFill: HTMLDivElement;
  private readonly marker: HTMLDivElement;
  private readonly dmgText: HTMLDivElement;
  private readonly arrow: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private readonly feed: HTMLDivElement;
  private readonly death: HTMLDivElement;
  private readonly deathText: HTMLDivElement;
  private readonly deathCount: HTMLDivElement;
  private readonly deathNum: HTMLElement;
  private readonly deathWord: HTMLElement;
  private readonly deathRing: SVGCircleElement;
  private deathOf = 0;
  readonly spread: HTMLDivElement;
  private readonly scopeEl: HTMLDivElement;
  private readonly calloutEl: HTMLDivElement;
  private calloutUntil = 0;
  private readonly noticeEl: HTMLDivElement;
  private noticeUntil = 0;
  private readonly ammoEl: HTMLDivElement;
  private readonly deathWatch: HTMLDivElement;
  private out = false;
  private watching = '';
  private scopedOn = false;
  /** the sniper scope is showing */
  get scoped(): boolean { return this.scopedOn; }

  private hp = -1; private mag = -1; private res = -2; private slot = -1; private k = -1; private d = -1;
  private reloadShown = false;
  private markerUntil = 0;
  private dmgUntil = 0;
  private hurtAt = -1e9;
  private hurtFromX = 0; private hurtFromZ = 0;
  private deadShown = false;
  private deathLeft = -1;
  private spreadPx = -1;
  private ringR = 0;
  private ringAt = 0;
  private readonly feedRows: HTMLDivElement[] = [];
  private readonly feedText = ['', '', '', ''];
  private readonly feedMine = [false, false, false, false];
  private readonly feedAt = [0, 0, 0, 0];

  readonly mark = new KillMark();
  /** the crosshair itself, which bites on a hit and jumps on a kill */
  private readonly cross = document.getElementById('crosshair');

  constructor() {
    const el = (cls: string, parent: HTMLElement, tag = 'div') => {
      const e = document.createElement(tag) as HTMLDivElement;
      e.className = cls; parent.appendChild(e); return e;
    };
    this.root = el('combat', document.body);
    this.vignette = el('c-vignette', this.root);
    const status = el('c-status', this.root);
    const hp = el('c-hp', status);
    this.hpText = el('c-hp-num', hp, 'span');
    // the shield (matchHud.ts) lies over the health in the same column
    const bar = el('c-hp-bar', el('c-hp-bars', hp));
    this.hpFill = el('c-hp-fill', bar);
    const ammo = this.ammoEl = el('c-ammo', status);
    this.ammoMag = el('c-mag', ammo, 'span');
    this.ammoRes = el('c-res', ammo, 'span');
    this.gunName = el('c-gun gm', ammo, 'i');
    this.hpEl = hp;
    this.score = el('c-score', this.root);
    this.reload = el('c-reload', this.root);
    this.reloadFill = el('c-reload-fill', el('c-reload-bar', this.reload));
    this.marker = el('c-marker', this.root);
    this.marker.innerHTML = '<i></i><i></i><i></i><i></i>';
    this.dmgText = el('c-dmg', this.root);
    this.arrow = el('c-arrow', this.root);
    this.spread = el('c-spread', this.root);
    this.feed = el('c-feed', this.root);
    for (let i = 0; i < 4; i++) this.feedRows.push(el('c-feed-row gone', this.feed));
    this.calloutEl = el('c-callout', this.root);
    this.noticeEl = el('c-notice', this.root);
    this.root.appendChild(this.mark.el);
    // scope and sight overlays sit under the HUD's buttons, so the stick and fire stay in sight
    this.scopeEl = el('c-scope', document.body);
    this.scopeEl.innerHTML = '<b class="tube"></b><b class="glass"></b>' + reticle('heavy') + reticle('light') + '<i class="dot" data-aim="mid"></i>';
    this.death = el('c-death', this.root);
    const card = el('c-death-card', this.death);
    this.deathText = el('c-death-who', card);
    this.deathCount = el('c-death-count', card);
    this.deathCount.innerHTML = '<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="v" cx="22" cy="22" r="19" pathLength="1"/></svg><b></b><small></small>';
    this.deathNum = this.deathCount.querySelector('b')!; this.deathWord = this.deathCount.querySelector('small')!; this.deathRing = this.deathCount.querySelector('.v')!;
    this.deathWatch = el('c-death-watch', this.death);
  }

  /** A short line under the crosshair for a moment: out of ammo, a gun picked up. warn: shown in red. */
  notice(now: number, text: string, warn = false): void {
    this.noticeEl.textContent = text;
    this.noticeEl.className = 'c-notice';
    void this.noticeEl.offsetWidth; // restart the pop
    this.noticeEl.className = 'c-notice on' + (warn ? ' warn' : '');
    this.noticeUntil = now + 1400;
  }

  /** A kill of yours: a confirm mark, and the streak named from the second kill on. */
  callout(now: number, streak: number, head: boolean, victim = ''): void {
    const names = ['', '', 'Double kill', 'Triple kill', 'Quad kill', 'Ace'];
    const name = streak >= 2 ? names[Math.min(5, streak)] : head ? 'Headshot' : 'Eliminated';
    this.mark.hit(now, head, streak);
    this.calloutEl.innerHTML = `<b>${name}</b><small>${clean(victim)}</small>`;
    this.calloutEl.className = 'c-callout on' + (streak >= 2 || head ? ' streak' : '');
    // the words follow the cut, not the flash
    this.calloutEl.animate?.([{ opacity: 0, transform: 'translate(-50%, -5px)' }, { opacity: 0, transform: 'translate(-50%, -5px)', offset: 0.35 }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 210, easing: 'ease-out' });
    this.calloutUntil = now + (streak >= 2 ? 1500 : 1080);
  }

  setVisible(v: boolean): void { this.root.style.display = v ? '' : 'none'; }

  /**
   * reserve -1: spare ammo never runs out (shown as ∞). out: the gun in hand and its
   * spare ammo are both empty (the ammo box turns red and says so).
   */
  status(hp: number, mag: number, reserve: number, slot: number, kills: number, deaths: number, out = false): void {
    if (hp !== this.hp) {
      this.hp = hp;
      this.hpText.textContent = String(Math.max(0, hp));
      this.hpFill.style.transform = `scaleX(${Math.max(0, hp) / 100})`;
      this.hpEl.classList.toggle('low', hp <= 30);
      this.hpEl.classList.toggle('mid', hp > 30 && hp <= 60);
    }
    if (mag !== this.mag) { this.mag = mag; this.ammoMag.textContent = String(mag); this.ammoEl.classList.toggle('low', mag <= 5); }
    if (reserve !== this.res) { this.res = reserve; this.ammoRes.textContent = reserve < 0 ? '∞' : String(reserve); }
    if (out !== this.out) { this.out = out; this.ammoEl.classList.toggle('out', out); }
    if (slot !== this.slot) { this.slot = slot; this.gunName.style.setProperty('--g', String(slot)); this.gunName.title = GUN_NAMES[slot] ?? ''; }
    if (kills !== this.k || deaths !== this.d) { this.k = kills; this.d = deaths; this.score.textContent = `${kills} ${kills === 1 ? 'kill' : 'kills'} · ${deaths} ${deaths === 1 ? 'death' : 'deaths'}`; }
  }

  private sightedOn = false;
  /** Aimed in through a sight whose glass carries the reticle: the crosshair steps aside. */
  sighted(on: boolean): void {
    if (on === this.sightedOn) return;
    this.sightedOn = on;
    document.body.classList.toggle('sighted', on);
  }

  /** The sniper scope: the tube's ring around the glass, and the gun's own reticle over the zoomed view. */
  scope(on: boolean, kind: 'heavy' | 'light' = 'heavy'): void {
    if (on === this.scopedOn) return;
    this.scopedOn = on;
    this.scopeEl.dataset.kind = kind;
    this.scopeEl.classList.toggle('on', on);
    document.body.classList.toggle('scoped', on);
    // in quickly: the glass comes up from slightly large and clears in about a tenth of a second.
    // Out is instant, so coming off the scope never costs a frame of view.
    if (on && this.scopeEl.animate) {
      this.scopeEl.animate([{ opacity: 0.2, transform: 'scale(1.14)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 110, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  }

  /** A shot through the scope: the glass jumps up and back, and the reticle blooms for an instant. */
  scopeKick(): void {
    if (!this.scopedOn || !this.scopeEl.animate) return;
    this.scopeEl.animate([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(calc(-3.5 * var(--vh))) scale(1.08)', offset: 0.18 },
      { transform: 'translateY(calc(0.6 * var(--vh))) scale(1.015)', offset: 0.6 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 150, easing: 'ease-out' });
  }

  /** progress 0..1, or -1 when not reloading */
  reloading(progress: number): void {
    const on = progress >= 0;
    if (on !== this.reloadShown) { this.reloadShown = on; this.reload.classList.toggle('on', on); }
    if (on) this.reloadFill.style.transform = `scaleX(${progress})`;
  }

  /** Your shot hit something. kind: 0 body, 1 head, 2 kill */
  hitMarker(now: number, kind: number, dmg: number, showDmg: boolean, head = kind === 1): void {
    const kill = kind === 2, e = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
    this.marker.animate?.(kill ? [{ scale: '0.5' }, { scale: '1.5', offset: 0.2 }, { scale: '1' }, { scale: '1.12', opacity: 0 }] : [{ scale: kind === 1 ? '1.7' : '1.45' }, { scale: '1' }], { duration: kill ? 330 : 90, easing: e });
    // the crosshair answers too: a short bite on a hit; on a kill it opens wide and closes again, out of the mark's way
    this.cross?.animate?.(kill ? [{ scale: '1.9', opacity: 0.1 }, { scale: '1', opacity: 1 }] : [{ scale: '0.78' }, { scale: '1' }], { duration: kill ? 260 : 80, easing: e });
    this.marker.className = 'c-marker on ' + (kill ? (head ? 'kill gold' : 'kill') : kind === 1 ? 'head' : '');
    this.markerUntil = now + (kind === 2 ? 320 : 160);
    if (showDmg) {
      this.dmgText.textContent = String(dmg);
      this.dmgText.className = 'c-dmg on ' + (kind === 1 || kind === 2 ? 'head' : '');
      this.dmgUntil = now + 450;
    }
  }

  /** You were hit by someone at (x, z). */
  hurt(now: number, fromX: number, fromZ: number): void {
    this.hurtAt = now; this.hurtFromX = fromX; this.hurtFromZ = fromZ;
  }

  /** Kill feed: four reused rows, newest on top, each fading after 6 s (no elements made per kill). gun -1: a fall or the charge. */
  kill(now: number, killer: string, victim: string, head: boolean, mine: boolean, killerAlly = false, victimAlly = false, gun = -1): void {
    for (let i = this.feedRows.length - 1; i > 0; i--) {
      this.feedText[i] = this.feedText[i - 1]; this.feedMine[i] = this.feedMine[i - 1]; this.feedAt[i] = this.feedAt[i - 1];
    }
    const tag = (n: string, ally: boolean) => `<b class="${ally ? 'al' : 'en'}">${clean(n)}</b>`;
    this.feedText[0] = `${gun >= 0 || killer ? tag(killer, killerAlly) : ''}${gun >= 0 ? gunMark(gun) : '<i class="c-boom"></i>'}${head ? '<i class="c-hs"></i>' : ''}${tag(victim, victimAlly)}`;
    this.feedMine[0] = mine; this.feedAt[0] = now;
    for (let i = 0; i < this.feedRows.length; i++) {
      const r = this.feedRows[i];
      r.innerHTML = this.feedText[i];
      r.className = 'c-feed-row' + (this.feedMine[i] ? ' mine' : '') + (this.feedText[i] ? '' : ' gone') + (i ? '' : ' new');
    }
  }

  /** The feed keeps to the right, off the player's buttons wherever they are. Checked now and then, not per frame. */
  placeFeed(): void {
    // the widest and tallest that keeps clear of every button; long names are cut short to fit
    const obs = taken('.hud-btn, .m-bar, .c-status');
    let w = 0, n = 0, at = { x: 0, y: 0, room: -Infinity };
    for (const [fw, rows] of FEEDS) {
      const p = freeSpot(fw, rows * 22 - 2, 'right', 46, obs, 8);
      if (p.room > at.room) { at = p; w = fw; n = rows; }
      if (p.room >= 8) break;
    }
    const r = `${Math.round(at.x + w)}px`, t = `${Math.round(at.y)}px`, m = `${w}px`, st = this.feed.style;
    if (st.left !== r) st.left = r;
    if (st.top !== t) st.top = t;
    if (st.maxWidth !== m) st.maxWidth = m;
    if (this.feed.dataset.n !== String(n)) this.feed.dataset.n = String(n);
    this.feed.classList.toggle('narrow', w < 150);
  }

  /** How you went down, for the death screen: called with the kill itself. */
  killedBy(d: DeathInfo): void {
    const who = d.killer === 'a fall' ? 'You fell' : d.killer === 'the blast' ? 'The charge went off' : clean(d.killer);
    const pic = d.agent ? faceNamed(d.agent) : '';
    this.deathText.innerHTML = (pic ? `<i class="c-death-face" style="background-image:url(${pic})"></i>` : '') +
      `<div class="c-death-txt"><small>${d.agent ? 'Eliminated by' : 'Eliminated'}</small><b>${who}</b>` +
      (d.gun >= 0 ? `<span>${gunMark(d.gun)}${GUN_NAMES[d.gun] ?? ''}${d.head ? '<em>Headshot</em>' : ''}</span>` : '') + '</div>' +
      (d.agent ? `<div class="c-death-duel"><span><b>${d.dealt}</b>You dealt</span><span class="${d.left <= 35 ? 'close' : ''}"><b>${Math.max(0, d.left)}</b>Their health</span></div>` : '');
  }

  /** Leaving a match, whatever state it is in: the death screen, feed, marks, scope and flashes all go. */
  clear(): void {
    this.dead(false, 0); this.scope(false); this.sighted(false); this.reloading(-1);
    this.deathText.innerHTML = '';
    this.mark.stop();
    this.calloutUntil = this.noticeUntil = this.markerUntil = this.dmgUntil = 0;
    this.calloutEl.className = 'c-callout'; this.noticeEl.className = 'c-notice'; this.marker.className = 'c-marker'; this.dmgText.className = 'c-dmg';
    this.hurtAt = -1e9; this.vignette.style.opacity = this.arrow.style.opacity = '0';
    this.feedRows.forEach((r, i) => { this.feedText[i] = ''; this.feedMine[i] = false; this.feedAt[i] = 0; r.innerHTML = ''; r.className = 'c-feed-row gone'; });
  }

  private cardUp = false;
  private cardSince = 0;
  private showCard(on: boolean): void {
    this.cardUp = on;
    this.death.classList.toggle('read', !on);
    document.body.classList.toggle('dead-card', on);
  }

  /** watching: the teammate you're watching after a Strike death ('' for none): the screen clears to show their view. */
  dead(on: boolean, secondsLeft: number, watching = ''): void {
    if (on !== this.deadShown) {
      this.deadShown = on;
      this.death.classList.toggle('on', on);
      document.body.classList.toggle('dead', on);
      this.showCard(on); this.cardSince = performance.now();
      this.deathLeft = -2; this.deathOf = Math.max(1, secondsLeft);
    }
    if (!on) watching = '';
    if (watching !== this.watching) {
      this.watching = watching;
      this.death.classList.toggle('spectate', watching !== '');
      this.deathWatch.innerHTML = watching ? `Watching <b>${clean(watching)}</b><small>Tap fire for the next teammate</small>` : '';
    }
    // watching a teammate: once you've read who got you, the card makes way for the round
    if (on && watching && this.cardUp && performance.now() - this.cardSince > 3500) this.showCard(false);
    if (on) {
      const s = secondsLeft < 0 ? -1 : Math.max(0, Math.ceil(secondsLeft));
      if (s !== this.deathLeft) {
        this.deathLeft = s;
        this.deathNum.textContent = s < 0 ? '' : String(s); this.deathWord.textContent = s < 0 ? 'Out until the next round' : 'Back in';
        this.deathCount.classList.toggle('out', s < 0);
        // the ring runs down on its own between seconds
        this.deathRing.style.strokeDashoffset = String(s < 0 ? 0 : 1 - Math.max(0, s - 1) / this.deathOf);
      }
    }
  }

  /**
   * Per frame. yaw: your view yaw; px, pz: your position. spreadPx: radius of the
   * spread circle in CSS px (0 hides it, easing out).
   */
  update(now: number, yaw: number, px: number, pz: number, spreadPx: number): void {
    this.mark.update(now);
    if (this.calloutUntil && now > this.calloutUntil) { this.calloutUntil = 0; this.calloutEl.classList.remove('on'); }
    if (this.noticeUntil && now > this.noticeUntil) { this.noticeUntil = 0; this.noticeEl.classList.remove('on'); }
    for (let i = 0; i < 4; i++) {
      if (this.feedText[i] && now - this.feedAt[i] > 6000) {
        this.feedText[i] = '';
        this.feedRows[i].classList.add('old');
      }
    }
    if (this.markerUntil && now > this.markerUntil) { this.markerUntil = 0; this.marker.className = 'c-marker'; }
    if (this.dmgUntil && now > this.dmgUntil) { this.dmgUntil = 0; this.dmgText.className = 'c-dmg'; }
    const t = (now - this.hurtAt) / 1000;
    if (t < 1.2) {
      const a = 1 - t / 1.2;
      this.vignette.style.opacity = (a * a * 0.9).toFixed(2);
      // bearing of the shooter relative to where you look, clockwise from straight ahead
      const ang = Math.atan2(-(this.hurtFromX - px), -(this.hurtFromZ - pz)) - yaw;
      this.arrow.style.opacity = a.toFixed(2);
      this.arrow.style.transform = `rotate(${(-ang).toFixed(3)}rad)`;
    } else if (this.hurtAt > 0) {
      this.hurtAt = -1e9;
      this.vignette.style.opacity = '0';
      this.arrow.style.opacity = '0';
    }
    // the ring eases toward where shots can land (a jump, a sprint, landing) instead of jumping
    // there in one frame: it opens quickly, closes a little slower, and fades out as it gets small
    const dt = this.ringAt ? Math.min(0.1, Math.max(0, (now - this.ringAt) / 1000)) : 0;
    this.ringAt = now;
    const target = Math.max(0, spreadPx);
    const rate = target > this.ringR ? 16 : 9;
    this.ringR += (target - this.ringR) * (1 - Math.exp(-rate * dt));
    if (Math.abs(target - this.ringR) < 0.05) this.ringR = target;
    const r = Math.round(this.ringR * 4) / 4;
    if (r !== this.spreadPx) {
      this.spreadPx = r;
      const op = Math.min(1, Math.max(0, (r - 4) / 6));
      this.spread.style.opacity = op > 0 ? op.toFixed(2) : '0';
      if (op > 0) this.spread.style.width = this.spread.style.height = `${(r * 2).toFixed(1)}px`;
    }
  }
}

const clean = (n: string): string => n.replace(/[<>&]/g, '');
/** the room the feed takes with all four rows showing (px) */
/** the kill feed's sizes (px wide, rows), best first */
const FEEDS: readonly (readonly [number, number])[] = [[156, 4], [156, 3], [135, 4], [135, 3], [156, 2], [135, 2], [112, 3], [112, 2]];

/**
 * A scope's reticle as line art, 100 units to the glass's radius. Every line is drawn twice:
 * a thin pale edge under a dark core, so it reads on a white wall and in a dark doorway.
 * heavy (Longshot): four posts tapering into a fine cross, a mark every tenth.
 * light (Kestrel): an open middle, three thin posts, and a broken ring to frame a head.
 */
function reticle(kind: 'heavy' | 'light'): string {
  const fine: string[] = [], post: string[] = [];
  if (kind === 'heavy') {
    fine.push('M-46 0H-3.2M3.2 0H46M0 -46V-3.2M0 3.2V46');
    for (let i = 1; i <= 4; i++) {
      const a = i * 10, l = i % 2 ? 1.6 : 2.6;
      fine.push(`M${a} ${-l}V${l}M${-a} ${-l}V${l}M${-l} ${a}H${l}`);
    }
    // each post: a point at 46, full width from 56 out to the glass's edge
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = (r: number, w: number) => `${x * r - y * w} ${y * r + x * w}`;
      const w = y === -1 ? 0.7 : 1.5;
      post.push(`M${p(46, 0.25)}L${p(56, w)}L${p(99, w)}L${p(99, -w)}L${p(56, -w)}L${p(46, -0.25)}Z`);
    }
  } else {
    fine.push('M-60 0H-9M9 0H60M0 9V60');
    for (let i = 2; i <= 5; i++) fine.push(`M${-(4.4 - i * 0.6)} ${i * 10}H${4.4 - i * 0.6}`);
    const arc = (a: number, b: number) => { const q = (t: number) => `${(9 * Math.cos(t)).toFixed(2)} ${(9 * Math.sin(t)).toFixed(2)}`; return `M${q(a)}A9 9 0 0 1 ${q(b)}`; };
    for (let k = 0; k < 4; k++) fine.push(arc(k * Math.PI / 2 + 0.42, (k + 1) * Math.PI / 2 - 0.42));
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1]]) {
      const p = (r: number, w: number) => `${x * r - y * w} ${y * r + x * w}`;
      post.push(`M${p(60, 0.9)}L${p(99, 0.9)}L${p(99, -0.9)}L${p(60, -0.9)}Z`);
    }
  }
  const f = fine.join(''), p = post.join('');
  return `<svg class="ret ${kind}" viewBox="-100 -100 200 200"><path class="e" d="${f}"/><path class="e" d="${p}"/><path class="l" d="${f}"/><path class="p" d="${p}"/></svg>`;
}
