import { CATALOG } from '../arsenal/catalog';
import { backUp, hereCard, lastBackup, openRestore } from './saveUi';
import { QUALITY, type QualityName, qualityOf } from '../game/graphics';
import { carryAmmo, carryFire, carryRender, defaultTuning, mergeKnown, saveTuningSoon, type Tuning } from '../config/tuning';

/**
 * The settings screen. One source of truth: every control reads and writes the shared
 * tuning object (config/tuning.ts), which the game reads every frame and which is saved
 * to this phone. What it adds is the player-facing layer on top:
 *
 *  - Standard view: plain words, presets and a handful of controls per category.
 *  - Advanced view: the same categories plus the granular numbers under them, and a
 *    Developer page (gun and movement tuning, data export) that players never need.
 *  - Everything applies at once, graphics too. Graphics that take the page down within
 *    seconds are not tried again at the next start (main.ts).
 *  - A mark on every changed setting and a count per category, a reset per category and
 *    one for everything, behind a confirmation.
 */

export interface SettingsHooks {
  layoutChanged(): void;
  renderChanged(): void;
  /** the graphics and frame rate the game picked for this phone at first: what a reset goes back to */
  phonePick(): object;
  /** the even frame rates this screen can show, fastest first, and how fast it goes */
  frameRates(): number[];
  topRate(): number;
  /** why Ultra is not for this phone, or nothing */
  ultra(): string;
  /** what is drawn right now, and why if that isn't what was picked */
  graphicsNow(): { is: string[]; why: string };
  /** WebGPU: why this phone can't have it, or nothing, and how it is doing */
  webgpu(): { off: string; say: string };
  /** whether the game can start with no internet */
  offline(): { ready: boolean; say: string };
  audioChanged(): void;
  requestGyro(): Promise<string>;
  editHud(): void;
  runBenchmark(): void;
  runCheck(): void;
  lastMinute(): void;
  /** how the link ran in the last match with friends */
  connection(): void;
  glitchReport(): void;
  /** who else's work is in the game, and on what terms */
  credits(): void;
  setOverlay(v: boolean): void;
  pxPerCmInfo(): string;
  /** a match or practice is running behind the screen (offers back to spawn / leave) */
  inPractice(): boolean;
  playing(): boolean;
  respawn(): void;
  toMenu(): void;
  sound(kind: 'tap' | 'select' | 'confirm'): void;
}

type Val = number | boolean | string;
interface Base {
  id: string;
  label: string;
  desc?: string;
  /** shown only in the Advanced view */
  adv?: boolean;
  /** tuning paths this row changes (for the changed mark and resets) */
  paths: string[];
  /** hidden unless this holds */
  when?: () => boolean;
  after?: () => void;
}
/** late: takes effect when the finger lets go, not on the way */
interface Slider extends Base { kind: 'slider'; min: number; max: number; step: number; fmt?: (v: number) => string; late?: boolean }
interface Toggle extends Base { kind: 'toggle'; get?: () => boolean; set?: (v: boolean) => void }
interface Seg extends Base { kind: 'seg'; options: { v: Val; label: string; off?: string }[]; get?: () => Val; set?: (v: Val) => void;
  /** the main choices: as wide as each other, in four columns */
  four?: boolean }
interface Action extends Base { kind: 'action'; button: string; run: () => void | Promise<void>; status?: () => string }
interface Head { kind: 'head'; id: string; label: string; adv?: boolean; when?: () => boolean; paths: string[] }
interface Custom extends Base { kind: 'custom'; build: () => HTMLElement }
type Row = Slider | Toggle | Seg | Action | Head | Custom;
interface Category { id: string; name: string; blurb: string; icon: string; rows: Row[]; adv?: boolean }

const pct = (v: number) => `${Math.round(v * 100)}%`;
const PRESS_OPTS = [{ v: 'tap', label: 'Tap' }, { v: 'hold', label: 'Hold' }, { v: 'mixed', label: 'Mixed' }];
const FIRE_OPTS = [{ v: 'off', label: 'Off' }, { v: 'right', label: 'Right' }, { v: 'left', label: 'Left' }, { v: 'both', label: 'Both' }];
const PRESS_DESC = 'Tap turns it on and off. Hold keeps it on while your finger is down. Mixed does both: a quick tap toggles, a longer press works while held.';
const getP = (o: any, p: string): any => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o: any, p: string, v: any): void => { const ks = p.split('.'); const last = ks.pop()!; const t = ks.reduce((a, k) => a[k], o); t[last] = v; };
const same = (a: any, b: any) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b);

const COMFORT = { 'feel.shake': 0, 'feel.landingDip': 0, 'feel.headBob': 0, 'feel.viewmodelSway': 0.3, 'feel.sprintFov': 0 };

const ICON: Record<string, string> = {
  gameplay: '<path d="M4 12h4l2-5 4 10 2-5h4"/>',
  controls: '<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 10v4M6 12h4"/><circle cx="16" cy="11" r="1"/><circle cx="18" cy="13" r="1"/>',
  graphics: '<rect x="3" y="5" width="18" height="12" rx="1"/><path d="M8 20h8M7 13l3-3 3 3 2-2 2 2"/>',
  audio: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  interface: '<circle cx="12" cy="12" r="8"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/>',
  performance: '<path d="M4 18a8 8 0 1116 0"/><path d="M12 18l4-6"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  developer: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
};

export class SettingsScreen {
  readonly el: HTMLDivElement;
  private readonly def: Tuning = defaultTuning();
  private readonly cats: Category[];
  private cat = 'gameplay';
  private gyroStatus = '';
  private backedUp = '';
  /** what a setting was before its Reset was pressed, until Settings is closed */
  private readonly undo = new Map<string, any[]>();
  private readonly body: HTMLDivElement;
  private readonly rail: HTMLDivElement;

  constructor(private readonly t: Tuning, private readonly hooks: SettingsHooks) {
    this.cats = this.spec();
    this.sanitize();
    const el = this.el = document.createElement('div');
    el.className = 'settings';
    el.style.display = 'none';
    el.innerHTML =
      '<div class="st-top"><div class="st-title"><b>Settings</b></div>' +
      '<div class="st-mode" role="tablist"><button data-m="std">Standard</button><button data-m="adv">Advanced</button></div>' +
      '<div class="st-top-r"><button class="st-leave">Leave match</button><button class="st-close" aria-label="Close">' +
      '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>' +
      '<nav class="st-rail"></nav><div class="st-body"></div><div class="st-modal"></div>';
    this.rail = el.querySelector('.st-rail')!;
    this.body = el.querySelector('.st-body')!;
    el.querySelector('.st-close')!.addEventListener('click', () => this.requestClose());
    el.querySelector('.st-leave')!.addEventListener('click', () => this.confirm('Leave this match?', 'The match ends for you.', 'Leave', () => { this.hide(); this.hooks.toMenu(); }));
    el.querySelectorAll<HTMLButtonElement>('.st-mode button').forEach((b) => b.addEventListener('click', () => {
      this.t.prefs.advanced = b.dataset.m === 'adv';
      saveTuningSoon(this.t);
      if (!this.t.prefs.advanced && this.catDef().adv) this.cat = 'gameplay';
      this.hooks.sound('select');
      this.render();
    }));
    // keep touches here from reaching the game behind
    for (const ev of ['pointerdown', 'touchstart', 'touchmove']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    document.body.appendChild(el);
  }

  get open(): boolean { return this.el.style.display !== 'none'; }
  /** it hides all that lies under it, now that it has come in: the game needn't be drawn */
  get covers(): boolean { return this.open && performance.now() - this.since > 400; }
  private since = 0;
  /** something shown here has changed by itself */
  refresh(): void { if (this.open) this.render(); }

  show(): void {
    this.backedUp = '';
    this.undo.clear();
    Object.assign(this.def.render, this.hooks.phonePick());
    this.el.style.display = ''; this.since = performance.now();
    this.el.classList.remove('in'); void this.el.offsetWidth; this.el.classList.add('in');
    this.render();
  }
  hide(): void { this.el.style.display = 'none'; this.closeModal(); }
  toggle(): void { if (this.open) this.requestClose(); else this.show(); }

  private requestClose(): void {
    this.hooks.sound('tap');
    this.hide();
  }

  // ------------------------------------------------------------------ values
  private val(p: string): any { return getP(this.t, p); }
  private put(p: string, v: any): void {
    setP(this.t, p, v);
    saveTuningSoon(this.t);
  }
  private changed(row: Row): boolean { return row.paths.some((p) => !same(this.val(p), getP(this.def, p))); }
  private visible(row: Row): boolean { return (!row.adv || this.t.prefs.advanced) && (!row.when || row.when()); }
  private catDef(): Category { return this.cats.find((c) => c.id === this.cat) ?? this.cats[0]; }

  /** Anything out of range or of the wrong kind (old saves, a bad import) goes back to its default. */
  private sanitize(): void {
    for (const c of this.cats) for (const r of c.rows) {
      if (r.kind === 'slider') {
        const p = r.paths[0], v = getP(this.t, p);
        if (typeof v !== 'number' || !Number.isFinite(v)) setP(this.t, p, getP(this.def, p));
        // gun and movement numbers can lawfully sit outside the sliders' ranges: never clamp those
        else if (!c.adv) setP(this.t, p, Math.min(r.max, Math.max(r.min, v)));
      } else if (r.kind === 'seg' && !r.get && r.paths.length === 1) {
        const p = r.paths[0];
        if (!r.options.some((o) => o.v === getP(this.t, p))) setP(this.t, p, getP(this.def, p));
      }
    }
  }

  private resetRows(rows: Row[]): void {
    for (const r of rows) for (const p of r.paths) setP(this.t, p, structuredClone(getP(this.def, p)));
    this.undo.clear();
    saveTuningSoon(this.t);
    this.hooks.layoutChanged(); this.hooks.renderChanged(); this.hooks.audioChanged();
    this.hooks.setOverlay(this.t.debug.overlay);
  }

  /** One setting back to how the game came, or, right after that, back to what it was. */
  private resetRow(r: Row & Base): void {
    const was = this.changed(r) ? undefined : this.undo.get(r.id);
    if (was) this.undo.delete(r.id); else this.undo.set(r.id, r.paths.map((p) => structuredClone(this.val(p))));
    r.paths.forEach((p, i) => this.put(p, was ? was[i] : structuredClone(getP(this.def, p))));
    this.hooks.layoutChanged(); this.hooks.renderChanged(); this.hooks.audioChanged(); this.hooks.setOverlay(this.t.debug.overlay);
    this.render();
  }

  // ------------------------------------------------------------------ modals
  private modal(html: string): HTMLElement {
    const m = this.el.querySelector<HTMLElement>('.st-modal')!;
    m.innerHTML = `<div class="st-mcard">${html}</div>`;
    m.classList.add('on');
    return m;
  }
  private closeModal(): void { const m = this.el.querySelector<HTMLElement>('.st-modal'); if (m) { m.classList.remove('on'); m.innerHTML = ''; } }
  private confirm(title: string, text: string, yes: string, onYes: () => void): void {
    const m = this.modal(`<h3>${title}</h3><p>${text}</p><div class="st-mbtns"><button class="st-btn" data-a="no">Cancel</button><button class="st-btn primary" data-a="yes">${yes}</button></div>`);
    m.querySelector('[data-a=no]')!.addEventListener('click', () => this.closeModal());
    m.querySelector('[data-a=yes]')!.addEventListener('click', () => { this.closeModal(); onYes(); });
  }

  // ------------------------------------------------------------------ render
  private render(): void {
    const adv = this.t.prefs.advanced;
    this.el.classList.toggle('adv', adv);
    this.el.querySelectorAll<HTMLElement>('.st-mode button').forEach((b) => b.classList.toggle('on', (b.dataset.m === 'adv') === adv));
    (this.el.querySelector('.st-leave') as HTMLElement).style.display = this.hooks.playing() ? '' : 'none';
    this.rail.innerHTML = '';
    for (const c of this.cats) {
      if (c.adv && !adv) continue;
      const b = document.createElement('button');
      b.className = 'st-cat' + (c.id === this.cat ? ' on' : '');
      b.dataset.cat = c.id;
      b.innerHTML = `<svg viewBox="0 0 24 24">${ICON[c.id] ?? ''}</svg><span>${c.name}</span>`;
      b.addEventListener('click', () => {
        this.cat = c.id; this.hooks.sound('tap'); this.render(); this.body.scrollTop = 0;
      });
      this.rail.appendChild(b);
    }
    const resetAll = document.createElement('button');
    resetAll.className = 'st-resetall';
    resetAll.textContent = 'Restore all defaults';
    resetAll.addEventListener('click', () => this.confirm('Restore all defaults?', 'Every setting goes back to how the game came. Your saved button layouts are kept.', 'Restore', () => {
      this.resetRows(this.cats.flatMap((c) => c.rows));
      this.render();
    }));
    this.rail.appendChild(resetAll);

    // body
    const c = this.catDef();
    const scroll = this.body.scrollTop;
    this.body.innerHTML = `<header class="st-head"><h2>${c.name}</h2>${c.blurb ? `<p>${c.blurb}</p>` : ''}</header>`;
    let group: HTMLElement | null = null;
    const newGroup = (label?: string, isAdv = false) => {
      group = document.createElement('section');
      group.className = 'st-group' + (isAdv ? ' st-advgroup' : '');
      if (label) group.innerHTML = `<h4>${label}${isAdv ? '<em>Advanced</em>' : ''}</h4>`;
      this.body.appendChild(group);
    };
    for (const r of c.rows) {
      if (!this.visible(r)) continue;
      if (r.kind === 'head') { newGroup(r.label, !!r.adv); continue; }
      if (!group) newGroup();
      group!.appendChild(this.rowEl(r));
    }
    const rc = document.createElement('button');
    rc.hidden = !c.rows.some((r) => r.paths.length);
    rc.className = 'st-resetcat';
    rc.textContent = `Reset ${c.name} to defaults`;
    rc.addEventListener('click', () => { this.resetRows(c.rows); this.hooks.sound('confirm'); this.render(); });
    this.body.appendChild(rc);
    this.body.scrollTop = scroll;
  }

  private rowEl(r: Exclude<Row, Head>): HTMLElement {
    const row = document.createElement('div');
    row.className = `st-row st-${r.kind}` + (this.changed(r) ? ' mod' : '');
    row.dataset.id = r.id;
    // a setting that isn't as the game came says so with a way back, and once pressed, with a way to take that back
    const undo = !this.changed(r) && this.undo.has(r.id);
    const reset = r.paths.length ? `<button class="st-reset${undo ? ' undo' : ''}" aria-label="${undo ? 'Undo' : 'Reset'} ${r.label}"><svg viewBox="0 0 24 24"><path d="M5 5v5h5"/><path d="M5.5 10a7.5 7.5 0 111 6.5"/></svg>${undo ? 'Undo' : 'Reset'}</button>` : '';
    const label = `<div class="st-l"><b>${r.label}${reset}</b>${r.desc ? `<small>${r.desc}</small>` : ''}</div>`;
    const done = () => { r.after?.(); this.render(); };
    switch (r.kind) {
      case 'slider': {
        const p = r.paths[0], v = this.val(p) as number, fmt = r.fmt ?? ((x: number) => String(+x.toFixed(2)));
        row.innerHTML = label + `<div class="st-c"><input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}"><output>${fmt(v)}</output></div>`;
        const inp = row.querySelector('input')!, out = row.querySelector('output')!;
        const fill = () => inp.style.setProperty('--f', `${((+inp.value - r.min) / (r.max - r.min)) * 100}%`);
        fill();
        inp.addEventListener('input', () => {
          const x = +inp.value; out.textContent = fmt(x); fill(); this.put(p, x);
          row.classList.toggle('mod', !same(x, getP(this.def, p)));
          if (!r.late) r.after?.();
        });
        inp.addEventListener('change', done);
        break;
      }
      case 'toggle': {
        const on = r.get ? r.get() : !!this.val(r.paths[0]);
        row.innerHTML = label + `<div class="st-c"><button class="st-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}"><i></i></button></div>`;
        row.querySelector('.st-c button')!.addEventListener('click', () => {
          if (r.set) r.set(!on); else this.put(r.paths[0], !on);
          saveTuningSoon(this.t);
          this.hooks.sound('select'); done();
        });
        break;
      }
      case 'seg': {
        const cur = r.get ? r.get() : this.val(r.paths[0]);
        row.innerHTML = label + `<div class="st-c"><div class="st-seg${r.four ? ' st-four' : ''}">` + r.options.map((o) =>
          `<button data-v="${String(o.v)}" class="${same(o.v, cur) ? 'on' : ''}"${o.off ? ` disabled aria-label="${o.label}, ${o.off}"` : ''}><b>${o.label}</b></button>`).join('') +
          (r.options.some((o) => same(o.v, cur)) ? '' : '<span class="st-custom">Custom</span>') + '</div></div>';
        row.querySelectorAll<HTMLButtonElement>('.st-c .st-seg button').forEach((b, i) => b.addEventListener('click', () => {
          const v = r.options[i].v;
          if (r.set) r.set(v); else this.put(r.paths[0], v);
          saveTuningSoon(this.t);
          this.hooks.sound('select'); done();
        }));
        break;
      }
      case 'action': {
        row.innerHTML = label + `<div class="st-c"><button class="st-btn">${r.button}</button>${r.status ? `<span class="st-status">${r.status()}</span>` : ''}</div>`;
        row.querySelector('.st-c button')!.addEventListener('click', async () => { this.hooks.sound('tap'); await r.run(); if (this.open) this.render(); });
        break;
      }
      case 'custom': {
        row.innerHTML = label;
        row.appendChild(r.build());
        break;
      }
    }
    row.querySelector('.st-reset')?.addEventListener('click', () => { this.hooks.sound('select'); this.resetRow(r); });
    return row;
  }

  // ------------------------------------------------------------------ what's in each category
  private spec(): Category[] {
    const t = this.t, h = this.hooks;
    // composite controls: one player-facing choice standing for several numbers
    const rowSet = (values: Record<string, any>) => { for (const [p, v] of Object.entries(values)) this.put(p, v); };
    const drawn = () => h.renderChanged(), adjusting = () => t.render.adjust;
    const nowRow: Custom = {
      kind: 'custom', id: 'now', label: '', paths: [], build: () => {
        const { is, why } = h.graphicsNow(), d = document.createElement('div');
        d.className = 'st-now';
        d.innerHTML = `<small>In use now</small><p>${is.map((x) => `<b>${x}</b>`).join('')}</p>${why ? `<em>${why}</em>` : ''}`;
        return d;
      },
    };
    const qualityRow: Seg = {
      kind: 'seg', id: 'quality', label: 'Graphics quality', paths: ['render.maxDpr', 'render.sharpen', 'render.renderScale'], after: drawn,
      get desc() { const q = qualityOf(t.render), off = q === 'ultra' ? '' : h.ultra(); return ({ low: 'Lightest on the phone.', medium: 'Balanced.', high: 'Crisp.', ultra: 'Sharpest, and the heaviest.' }[q as string] ?? 'Your own numbers, from Advanced.') + (off && ` ${off}`); },
      get options() { const off = h.ultra(); return [{ v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }, { v: 'ultra', label: 'Ultra', off: qualityOf(t.render) === 'ultra' ? '' : off }]; },
      four: true,
      get: () => qualityOf(t.render) ?? 'custom',
      set: (v) => rowSet({ ...Object.fromEntries(Object.entries(QUALITY[v as QualityName]).map(([f, x]) => ['render.' + f, x])), 'render.renderScale': 1 }),
    };
    const fpsRow: Seg = {
      kind: 'seg', id: 'fps', label: 'Frame rate', paths: ['render.fps'], after: drawn, four: true,
      // the rates this screen can't reach are there too, and say so
      get desc() { const top = h.topRate(); return top < 119 ? `Your screen goes up to ${top}.` : ''; },
      get options() { const top = h.topRate(); return [...h.frameRates().map((x) => ({ v: x, label: String(x) })).reverse(), ...[90, 120].filter((x) => x > top + 1).map((x) => ({ v: x, label: String(x), off: 'faster than this screen' }))]; },
      // a pick this screen can't show (it was made on another one) reads as the one in use
      get: () => { const f = t.render.fps, r = h.frameRates(); return r.find((x) => x <= f + 1) ?? r[r.length - 1]; },
    };
    const systemRow: Seg = {
      kind: 'seg', id: 'system', label: 'Drawn with', paths: ['render.webgpu'], after: drawn,
      get desc() { const { off, say } = h.webgpu(); return off || say || 'WebGPU is newer and draws the same picture. If it ever stops, the game goes back to WebGL by itself.'; },
      get options() { const { off } = h.webgpu(); return [{ v: 0, label: 'WebGL' }, { v: 1, label: 'WebGPU', off }]; },
      get: () => (t.render.webgpu && !h.webgpu().off ? 1 : 0), set: (v) => rowSet({ 'render.webgpu': v === 1 }),
    };
    const shakeRow: Seg = {
      kind: 'seg', id: 'shake', label: 'Screen shake', desc: 'How much shots, hits and landings shake the view.', paths: ['feel.shake', 'feel.landingDip'],
      options: [{ v: 0, label: 'Off' }, { v: 0.5, label: 'Reduced' }, { v: 1, label: 'Full' }],
      get: () => (same(t.feel.shake, t.feel.landingDip) ? t.feel.shake : -1),
      set: (v) => rowSet({ 'feel.shake': v, 'feel.landingDip': v }),
    };
    const assistRow: Seg = {
      kind: 'seg', id: 'assist', label: 'Aim assist', desc: 'Slows your aim a little as it crosses an enemy. It never moves your aim for you.', paths: ['aimAssist.enabled', 'aimAssist.strength'],
      options: [{ v: 0, label: 'Off' }, { v: 0.25, label: 'Light' }, { v: 0.45, label: 'Standard' }, { v: 0.65, label: 'Strong' }],
      get: () => (t.aimAssist.enabled ? t.aimAssist.strength : 0),
      set: (v) => rowSet(v === 0 ? { 'aimAssist.enabled': false } : { 'aimAssist.enabled': true, 'aimAssist.strength': v }),
    };
    const diffRow: Seg = {
      kind: 'seg', id: 'difficulty', label: 'Bot difficulty', desc: 'How quickly bots react, how well they aim and how smart they play, in matches and practice.', paths: ['match.difficulty', 'bots.difficulty'],
      options: [{ v: 'easy', label: 'Easy' }, { v: 'normal', label: 'Normal' }, { v: 'hard', label: 'Hard' }],
      get: () => t.match.difficulty, set: (v) => rowSet({ 'match.difficulty': v, 'bots.difficulty': v }),
    };
    const comfortRow: Toggle = {
      kind: 'toggle', id: 'comfort', label: 'Comfort mode', desc: 'Turns off head bob, screen shake and the sprint zoom, and calms gun sway. For motion sickness.',
      paths: Object.keys(COMFORT),
      get: () => Object.entries(COMFORT).every(([p, v]) => same(getP(t, p), v)),
      set: (on) => rowSet(on ? COMFORT : Object.fromEntries(Object.keys(COMFORT).map((p) => [p, getP(this.def, p)]))),
    };
    const bobRow: Toggle = {
      kind: 'toggle', id: 'bob', label: 'Head bob', desc: 'The view rises and falls with your steps.', paths: ['feel.headBob'],
      get: () => t.feel.headBob > 0, set: (on) => this.put('feel.headBob', on ? 1 : 0),
    };
    const sprintZoomRow: Toggle = {
      kind: 'toggle', id: 'sprintzoom', label: 'Sprint zoom', desc: 'The view widens a little while you sprint.', paths: ['feel.sprintFov'],
      get: () => t.feel.sprintFov > 0, set: (on) => this.put('feel.sprintFov', on ? 8 : 0),
    };
    const peekBtnRow: Toggle = {
      kind: 'toggle', id: 'peek-btns', label: 'Peek buttons', desc: 'Show the two peek buttons on screen. Place them in Customize.', paths: ['hud.leanL.visible', 'hud.leanR.visible'], after: () => h.layoutChanged(),
      get: () => t.hud.leanL?.visible !== false && t.hud.leanR?.visible !== false,
      set: (on) => { if (t.hud.leanL) this.put('hud.leanL.visible', on); if (t.hud.leanR) this.put('hud.leanR.visible', on); },
    };
    const gyroOn = () => t.gyro.mode !== 'off';
    const layout = () => h.layoutChanged();
    const render = () => h.renderChanged();
    const audio = () => h.audioChanged();
    const sens = (v: number) => v.toFixed(v < 10 ? 1 : 0);
    const io = document.createElement('textarea');
    io.className = 'st-io';
    io.placeholder = 'Exported settings appear here. Paste settings here and press Import.';

    const cats: Category[] = [
      {
        id: 'gameplay', name: 'Gameplay', icon: 'gameplay', blurb: 'Bots, practice and what the game tells you about your shots.',
        rows: [
          { kind: 'head', id: 'g-bots', label: 'Bots', paths: [] },
          diffRow,
          { kind: 'slider', id: 'practice-bots', label: 'Bots in practice', desc: 'How many bots walk the map on the practice range.', paths: ['bots.count'], min: 0, max: 5, step: 1, fmt: (v) => (v ? String(v) : 'None') },
          { kind: 'toggle', id: 'god', label: 'Can’t die in practice', desc: 'Bots still shoot you on the practice range, but you never go down.', paths: ['game.godMode'] },
          { kind: 'action', id: 'spawn', label: 'Back to spawn', desc: 'Stuck somewhere on the practice range? Start again at spawn.', button: 'Respawn', paths: [], when: () => h.inPractice(), run: () => { h.respawn(); this.hide(); } },
          { kind: 'head', id: 'g-fb', label: 'Shot feedback', paths: [] },
          { kind: 'toggle', id: 'dmg', label: 'Damage numbers', desc: 'Show how much damage each hit did, next to the target.', paths: ['game.damageNumbers'] },
          { kind: 'toggle', id: 'spread', label: 'Spread circle', desc: 'A ring around the crosshair showing where your next shot can land.', paths: ['game.spreadCircle'] },
          { kind: 'head', id: 'g-adv', label: 'Match rules and recoil', adv: true, paths: [] },
          { kind: 'slider', id: 'buy', adv: true, label: 'Buy phase', desc: 'Seconds to shop at the start of each round in round-based modes.', paths: ['match.buyS'], min: 5, max: 40, step: 1, fmt: (v) => `${v} s` },
          { kind: 'slider', id: 'round', adv: true, label: 'Round time', desc: 'The round clock in round-based modes.', paths: ['match.roundS'], min: 30, max: 180, step: 5, fmt: (v) => `${v} s` },
          { kind: 'slider', id: 'respawn-you', adv: true, label: 'Your respawn time', desc: 'In practice and deathmatch.', paths: ['game.respawnS'], min: 1, max: 10, step: 1, fmt: (v) => `${v} s` },
          { kind: 'slider', id: 'respawn-bots', adv: true, label: 'Bot respawn time', desc: 'In practice and deathmatch.', paths: ['bots.respawnS'], min: 1, max: 20, step: 1, fmt: (v) => `${v} s` },
          { kind: 'slider', id: 'viewkick', adv: true, label: 'View follows recoil', desc: 'At 100% the view climbs with the bullets, so the crosshair shows where they go. Lower keeps the view steadier, and the bullets climb away from the crosshair.', paths: ['weapons.viewKick'], min: 0, max: 1.5, step: 0.05, fmt: pct },
        ],
      },
      {
        id: 'controls', name: 'Controls', icon: 'controls', blurb: 'Aim speed for touch and gyro, the joystick and your buttons.',
        rows: [
          { kind: 'head', id: 'c-touch', label: 'Touch aim', paths: [] },
          { kind: 'slider', id: 'look', label: 'Look speed', desc: 'How far the view turns for each swipe, from the hip.', paths: ['look.sensitivity'], min: 2, max: 80, step: 0.5, fmt: sens },
          { kind: 'slider', id: 'look-ads', label: 'Aimed in', desc: 'Swipe speed while aiming down sights, compared with the hip.', paths: ['look.adsMult'], min: 0.1, max: 1.5, step: 0.01, fmt: pct },
          { kind: 'slider', id: 'look-scope', label: 'Sniper scope', desc: 'Swipe speed while scoped in, compared with the hip.', paths: ['look.scopeMult'], min: 0.05, max: 1.2, step: 0.01, fmt: pct },
          { kind: 'toggle', id: 'invert', label: 'Invert look up and down', paths: ['look.invertY'] },
          { kind: 'head', id: 'c-gyro', label: 'Gyroscope', paths: [] },
          { kind: 'seg', id: 'gyro', label: 'Gyro aim', desc: 'Turn the phone to aim. When aiming uses it only while you aim down sights.', paths: ['gyro.mode'], options: [{ v: 'off', label: 'Off' }, { v: 'always', label: 'Always' }, { v: 'ads', label: 'When aiming' }] },
          { kind: 'action', id: 'gyro-allow', label: 'Motion access', desc: 'iPhone asks once before a web game can read the gyroscope.', button: 'Allow motion', paths: [], when: gyroOn, status: () => this.gyroStatus, run: async () => { this.gyroStatus = await h.requestGyro(); } },
          { kind: 'slider', id: 'gyro-sens', label: 'Gyro speed', desc: 'How far the view turns for each degree you turn the phone.', paths: ['gyro.sensitivity'], min: 0.2, max: 4, step: 0.05, when: gyroOn, fmt: (v) => v.toFixed(2) },
          { kind: 'slider', id: 'gyro-ads', label: 'Gyro aimed in', desc: 'Gyro speed while aiming down sights, compared with the hip.', paths: ['gyro.adsMult'], min: 0.1, max: 1.5, step: 0.01, when: gyroOn, fmt: pct },
          { kind: 'slider', id: 'gyro-scope', label: 'Gyro sniper scope', desc: 'Gyro speed while scoped in, compared with the hip.', paths: ['gyro.scopeMult'], min: 0.05, max: 1.2, step: 0.01, when: gyroOn, fmt: pct },
          { kind: 'head', id: 'c-press', label: 'Aim, crouch and peek', paths: [] },
          { kind: 'seg', id: 'ads-mode', label: 'Aim down sights', desc: PRESS_DESC, paths: ['input.adsMode'], options: PRESS_OPTS },
          { kind: 'toggle', id: 'ads-drag', label: 'Swipe on the aim button', desc: 'Keep your finger on the aim button and swipe to turn your view. Off, it only aims.', paths: ['input.adsDrag'] },
          { kind: 'seg', id: 'fire-aims', label: 'Fire button aims', desc: 'Every gun but snipers. Hold fire to aim down sights and shoot; let go and you are back at the hip. Shotguns fire straight from the hip.', paths: ['fire.aims'], options: FIRE_OPTS },
          { kind: 'seg', id: 'fire-scopes', label: 'Fire button scopes in', desc: 'Snipers only. Hold fire to scope in and let go to shoot, or just tap it. Tap the aim button to call the shot off.', paths: ['fire.scopes'], options: FIRE_OPTS },
          { kind: 'seg', id: 'crouch-mode', label: 'Crouch', desc: 'Crouching lowers you behind cover and steadies your shots, but slows you down.', paths: ['input.crouchMode'], options: PRESS_OPTS },
          { kind: 'seg', id: 'peek-mode', label: 'Peek', desc: 'Lean out past a corner to the left or right, showing only your head and a shoulder.', paths: ['input.peekMode'], options: PRESS_OPTS },
          peekBtnRow,
          { kind: 'head', id: 'c-move', label: 'Movement and buttons', paths: [] },
          { kind: 'seg', id: 'joy', label: 'Joystick', desc: 'Floating starts wherever your thumb lands on the left side. Fixed stays where you placed it.', paths: ['hudOpts.joystickMode'], options: [{ v: 'floating', label: 'Floating' }, { v: 'fixed', label: 'Fixed' }], after: layout },
          { kind: 'seg', id: 'sprint', label: 'Sprint lock', desc: 'Push the joystick up past its edge to keep sprinting hands-free. Short locks with a small push.', paths: ['joystick.sprintPull'], options: [{ v: 0, label: 'Off' }, { v: 0.35, label: 'Short' }, { v: 0.55, label: 'Standard' }, { v: 0.9, label: 'Long' }] },
          assistRow,
          { kind: 'action', id: 'layout', label: 'Button layout and crosshair', desc: 'Move and resize every button, save layouts, and style your crosshair.', button: 'Customize', paths: [], run: () => { this.hide(); h.editHud(); } },
          { kind: 'head', id: 'c-adv-touch', label: 'Touch response', adv: true, paths: [] },
          { kind: 'slider', id: 'mixed-ms', adv: true, label: 'Mixed: hold after', desc: 'For aim, crouch and peek on Mixed. Keep your finger down longer than this and it lets go when you lift; anything shorter is a tap and stays on.', paths: ['input.mixedMs'], min: 100, max: 400, step: 10, fmt: (v) => `${(v / 1000).toFixed(2)} s` },
          { kind: 'slider', id: 'vert', adv: true, label: 'Vertical speed', desc: 'Up and down swipes compared with left and right.', paths: ['look.verticalMult'], min: 0.3, max: 1.5, step: 0.01, fmt: pct },
          { kind: 'slider', id: 'curve', adv: true, label: 'Acceleration curve', desc: '1 is linear. Higher makes slow swipes finer and fast flicks turn further.', paths: ['look.curveExponent'], min: 1, max: 2, step: 0.01 },
          { kind: 'slider', id: 'curve-ref', adv: true, label: 'Curve neutral speed', desc: 'Swipe speed (cm/s) at which the curve neither slows nor speeds the view.', paths: ['look.curveRefSpeed'], min: 2, max: 40, step: 0.5 },
          { kind: 'slider', id: 'curve-min', adv: true, label: 'Curve lowest gain', desc: 'The most the curve can slow the slowest swipes.', paths: ['look.curveMinGain'], min: 0.2, max: 1, step: 0.01 },
          { kind: 'slider', id: 'curve-max', adv: true, label: 'Curve highest gain', desc: 'The most the curve can speed the fastest flicks.', paths: ['look.curveMaxGain'], min: 1, max: 4, step: 0.05 },
          { kind: 'slider', id: 'drag', adv: true, label: 'Aim while holding fire', desc: 'Swipe speed when you drag the fire button to aim, compared with a normal swipe.', paths: ['fire.dragMult'], min: 0.3, max: 2, step: 0.01, fmt: pct },
          { kind: 'toggle', id: 'left-drag', adv: true, label: 'Aim with the left fire button', desc: 'Dragging on the left fire button turns your view, like the right one. Off, it only fires.', paths: ['fire.leftDrag'] },
          { kind: 'slider', id: 'mouse', adv: true, label: 'Mouse speed', desc: 'Degrees per pixel when playing with a mouse on a computer.', paths: ['look.mouseSens'], min: 0.01, max: 0.5, step: 0.005, fmt: (v) => v.toFixed(3) },
          { kind: 'head', id: 'c-adv-gyro', label: 'Gyroscope response', adv: true, paths: [] },
          { kind: 'slider', id: 'gyro-vert', adv: true, label: 'Gyro vertical speed', paths: ['gyro.verticalMult'], min: 0.2, max: 2, step: 0.01, fmt: pct },
          { kind: 'slider', id: 'gyro-dz', adv: true, label: 'Gyro deadzone', desc: 'Turns slower than this (degrees per second) are ignored, so hand tremor doesn’t move your aim.', paths: ['gyro.deadzone'], min: 0, max: 6, step: 0.1 },
          { kind: 'toggle', id: 'gyro-ix', adv: true, label: 'Invert gyro left and right', paths: ['gyro.invertX'] },
          { kind: 'toggle', id: 'gyro-iy', adv: true, label: 'Invert gyro up and down', paths: ['gyro.invertY'] },
          { kind: 'head', id: 'c-adv-stick', label: 'Joystick and aim assist', adv: true, paths: [] },
          { kind: 'slider', id: 'dz', adv: true, label: 'Joystick deadzone', desc: 'How far the stick moves before you do.', paths: ['joystick.deadzone'], min: 0, max: 0.4, step: 0.01, fmt: pct },
          { kind: 'slider', id: 'zone', adv: true, label: 'Joystick area', desc: 'How much of the screen, from the left, starts the floating stick.', paths: ['joystick.zoneWidth'], min: 0.2, max: 0.6, step: 0.01, fmt: pct },
          { kind: 'toggle', id: 'follow', adv: true, label: 'Stick follows your thumb', desc: 'Dragging past the edge pulls the stick along, so changing direction is instant.', paths: ['joystick.follow'] },
          { kind: 'slider', id: 'pull', adv: true, label: 'Sprint lock distance', desc: 'How far past the edge locks the sprint, in stick widths. 0 turns it off.', paths: ['joystick.sprintPull'], min: 0, max: 1.5, step: 0.05 },
          { kind: 'slider', id: 'aa-inner', adv: true, label: 'Aim assist inner cone', desc: 'Full slowdown inside this size, in target widths.', paths: ['aimAssist.innerScale'], min: 0.5, max: 3, step: 0.05 },
          { kind: 'slider', id: 'aa-outer', adv: true, label: 'Aim assist outer cone', desc: 'The slowdown fades out by this size.', paths: ['aimAssist.outerScale'], min: 1, max: 6, step: 0.05 },
          { kind: 'slider', id: 'aa-dist', adv: true, label: 'Aim assist range', paths: ['aimAssist.maxDistance'], min: 5, max: 80, step: 1, fmt: (v) => `${v} m` },
        ],
      },
      {
        id: 'graphics', name: 'Graphics', icon: 'graphics', blurb: '',
        rows: [
          nowRow, qualityRow, fpsRow,
          { kind: 'toggle', id: 'msaa', label: 'Anti-aliasing', desc: 'Smooth edges. Off gives the phone less to draw.', paths: ['render.msaa'], after: drawn },
          { kind: 'toggle', id: 'adjust', label: 'Auto-adjust graphics', desc: 'When play isn’t smooth, lowers the picture first, then the frame rate, even in a match. Off, your picks never change.', paths: ['render.adjust'], after: drawn },
          systemRow,
          { kind: 'head', id: 'gr-v', label: 'View', paths: [] },
          { kind: 'slider', id: 'fov', label: 'Field of view', desc: 'How wide you see. Wider shows more around you, and makes everything smaller.', paths: ['camera.hfov'], min: 70, max: 120, step: 1, fmt: (v) => `${v}°`, after: render },
          { kind: 'toggle', id: 'gun', label: 'Show your gun', desc: 'Hide it for a clearer view; you still see sights when aiming.', paths: ['feel.viewmodel'] },
          shakeRow, bobRow, sprintZoomRow,
          { kind: 'head', id: 'gr-adv', label: 'Rendering', adv: true, paths: [] },
          { kind: 'slider', id: 'dpr', adv: true, late: true, label: 'Pixel density', desc: 'Pixels drawn per screen point. Your screen goes up to 3; 2 looks nearly as sharp for far less work.', paths: ['render.maxDpr'], min: 1, max: 3, step: 0.25, fmt: (v) => `${v}×`, after: drawn },
          { kind: 'slider', id: 'sharpen', adv: true, late: true, label: 'Sharpening', paths: ['render.sharpen'], min: 0, max: 1, step: 0.05, fmt: pct, after: drawn },
          { kind: 'slider', id: 'scale', adv: true, late: true, label: 'Resolution', desc: 'A share of full.', paths: ['render.renderScale'], min: 0.4, max: 1, step: 0.01, fmt: pct, after: drawn, when: () => !adjusting() && !t.render.dynamicResolution },
          { kind: 'toggle', id: 'drs', adv: true, label: 'Dynamic resolution', desc: 'Lowers only the resolution, for a moment, when frames run late. Auto-adjust does this too.', paths: ['render.dynamicResolution'], after: drawn, when: () => !adjusting() },
          { kind: 'slider', id: 'minscale', adv: true, late: true, label: 'Lowest resolution', desc: 'The furthest dynamic resolution may drop.', paths: ['render.minScale'], min: 0.4, max: 1, step: 0.01, fmt: pct, after: drawn, when: () => !adjusting() && t.render.dynamicResolution },
          { kind: 'head', id: 'gr-adv2', label: 'Camera and gun', adv: true, paths: [] },
          { kind: 'slider', id: 'adszoom', adv: true, label: 'Aim zoom', desc: 'How much aiming down sights magnifies (sniper scopes have their own).', paths: ['camera.adsZoom'], min: 1, max: 2.5, step: 0.05, fmt: (v) => `${v.toFixed(2)}×`, after: render },
          { kind: 'slider', id: 'vmfov', adv: true, label: 'Gun field of view', desc: 'Lower draws your gun bigger and closer.', paths: ['feel.viewmodelFov'], min: 35, max: 80, step: 1, fmt: (v) => `${v}°` },
          { kind: 'slider', id: 'sway', adv: true, label: 'Gun sway', paths: ['feel.viewmodelSway'], min: 0, max: 2, step: 0.05, fmt: pct },
          { kind: 'slider', id: 'shake-n', adv: true, label: 'Shot shake strength', paths: ['feel.shake'], min: 0, max: 2, step: 0.05, fmt: pct },
          { kind: 'slider', id: 'land-n', adv: true, label: 'Landing dip strength', paths: ['feel.landingDip'], min: 0, max: 2, step: 0.05, fmt: pct },
          { kind: 'slider', id: 'bob-n', adv: true, label: 'Head bob strength', paths: ['feel.headBob'], min: 0, max: 2, step: 0.05, fmt: pct },
          { kind: 'slider', id: 'sfov-n', adv: true, label: 'Sprint zoom amount', paths: ['feel.sprintFov'], min: 0, max: 20, step: 0.5, fmt: (v) => `${v}°` },
        ],
      },
      {
        id: 'audio', name: 'Audio', icon: 'audio', blurb: 'Volume and the sounds that tell you what’s happening.',
        rows: [
          { kind: 'slider', id: 'master', label: 'Master volume', paths: ['audio.master'], min: 0, max: 1, step: 0.01, fmt: pct, after: audio },
          { kind: 'slider', id: 'ui', label: 'Button sounds', desc: 'Taps and selections in the lobby, Settings and the shop.', paths: ['audio.ui'], min: 0, max: 1, step: 0.01, fmt: pct, after: audio },
          { kind: 'toggle', id: 'around', label: '3D sound for headphones', desc: 'Places steps and shots in front of, behind and beside you. Leave it off for the phone’s own speakers.', paths: ['audio.around'], after: audio },
          { kind: 'toggle', id: 'ambient', label: 'Map background sound', desc: 'Wind, sea, birds or the crowd, quietly behind the match.', paths: ['audio.ambient'], after: audio },
          { kind: 'toggle', id: 'tap-feel', label: 'Feel your taps', desc: 'A light tick under your finger when you press a button in the lobby or Settings. Works where the iPhone allows it, with System Haptics on.', paths: ['audio.tapFeel'] },
          { kind: 'toggle', id: 'steps', label: 'Footsteps', desc: 'Your own and other players’ steps. Enemy footsteps tell you where they are.', paths: ['feel.footsteps'] },
          { kind: 'toggle', id: 'heart', label: 'Low health heartbeat', desc: 'A heartbeat when your health drops low.', paths: ['audio.heartbeat'] },
        ],
      },
      {
        id: 'interface', name: 'Interface', icon: 'interface', blurb: 'Buttons, comfort and accessibility.',
        rows: [
          { kind: 'head', id: 'i-a', label: 'Accessibility', paths: [] },
          comfortRow,
          { kind: 'head', id: 'i-b', label: 'Buttons', paths: [] },
          { kind: 'slider', id: 'hudscale', label: 'Button size', desc: 'Every on-screen button at once. Move single buttons in Customize.', paths: ['hudOpts.scale'], min: 0.5, max: 1.8, step: 0.05, fmt: pct, after: layout },
          { kind: 'slider', id: 'hudop', label: 'Button opacity', paths: ['hudOpts.opacity'], min: 0.15, max: 1, step: 0.05, fmt: pct, after: layout },
          { kind: 'action', id: 'layout2', label: 'Button layout and crosshair', desc: 'Move and resize buttons, save layouts, and style your crosshair.', button: 'Customize', paths: [], run: () => { this.hide(); h.editHud(); } },
          { kind: 'head', id: 'i-c', label: 'About', paths: [] },
          { kind: 'action', id: 'credits', label: 'Credits and licences', desc: `Whose work Aural is built on. This is version ${__BUILD_ID__.split(' ')[0]}.`, button: 'Show', paths: [], run: () => { this.hide(); h.credits(); } },
          { kind: 'head', id: 'i-adv', label: 'Screen size', adv: true, paths: [] },
          { kind: 'slider', id: 'pxcm', adv: true, label: 'Screen calibration', desc: `Pixels per centimetre, so swipe speeds match across phones. 0 uses the value found for this phone (${h.pxPerCmInfo()}).`, paths: ['device.pxPerCmOverride'], min: 0, max: 120, step: 0.5, fmt: (v) => (v ? v.toFixed(1) : 'Auto'), after: layout },
        ],
      },
      {
        id: 'performance', name: 'Performance', icon: 'performance', blurb: 'See how the game runs on this phone.',
        rows: [
          { kind: 'toggle', id: 'overlay', label: 'Performance overlay', desc: 'Frame rate, frame time and draw calls in the corner while you play.', paths: ['debug.overlay'], after: () => h.setOverlay(t.debug.overlay) },
          { kind: 'action', id: 'minute', label: 'Your last minute of play', desc: 'How evenly the last minute of a match ran on this phone, gyro included. Play first, then open this.', button: 'Show figures', paths: [], run: () => { this.hide(); h.lastMinute(); } },
          { kind: 'action', id: 'connection', label: 'Connection report', desc: 'Ping, lost data and every drop in your last match with friends, and what caused each. Open it after the match.', button: 'Show report', paths: [], run: () => { this.hide(); h.connection(); } },
          { kind: 'action', id: 'glitch', label: 'Glitch report', desc: 'Something looked wrong? Open this soon after: it says what the game was doing over the last few minutes. Nothing is sent by itself.', button: 'Copy glitch report', paths: [], run: () => { this.hide(); h.glitchReport(); } },
          { kind: 'action', id: 'bench', label: 'Benchmark', desc: 'A 60-second scripted fight that measures how smoothly the game runs here.', button: 'Run benchmark', paths: [], run: () => { this.hide(); h.runBenchmark(); } },
          { kind: 'action', id: 'lab', label: 'Full performance check', desc: 'About a minute. Runs the same path with one part of the picture left out at a time, to find what costs the most on this phone.', button: 'Run full check', paths: [], run: () => { this.hide(); h.runCheck(); } },
          { kind: 'custom', id: 'offline', label: 'Play without internet', get desc() { return h.offline().say; }, paths: [], build: () => { const d = document.createElement('div'); d.className = 'st-c'; d.innerHTML = `<span class="st-status">${h.offline().ready ? 'Ready' : 'Not yet'}</span>`; return d; } },
        ],
      },
      {
        id: 'save', name: 'Save data', icon: 'save', blurb: 'Your progress lives on this phone only, and deleting Aural deletes it. A backup brings everything back.',
        rows: [
          { kind: 'custom', id: 'save-now', label: '', paths: [], build: () => { const d = document.createElement('div'); d.className = 'sv-card sv-now'; d.innerHTML = hereCard(); return d; } },
          { kind: 'action', id: 'back-up', label: 'Back up', desc: 'Puts your level, challenges, settings, buttons, guns and finishes in one save file. Choose Save to Files to keep it in iCloud Drive or on this phone.', button: 'Back up', paths: [], status: () => this.backedUp || lastBackup(), run: async () => { this.backedUp = await backUp(); } },
          { kind: 'action', id: 'restore', label: 'Restore', desc: 'Opens a save file and shows what’s in it before anything changes.', button: 'Restore', paths: [], run: () => openRestore((k) => h.sound(k)) },
        ],
      },
      {
        id: 'developer', name: 'Developer', icon: 'developer', adv: true, blurb: 'Gun and movement tuning, and moving settings between devices. These change how the game plays, not just how it feels to you.',
        rows: [
          { kind: 'head', id: 'd-data', label: 'Settings data', paths: [] },
          { kind: 'custom', id: 'io', label: 'Export or import', desc: 'Copy every setting as text, or paste text from another device.', paths: [], build: () => {
            const box = document.createElement('div');
            box.className = 'st-c st-iobox';
            box.appendChild(io);
            const btns = document.createElement('div');
            btns.className = 'st-iobtns';
            btns.innerHTML = '<button class="st-btn" data-a="exp">Export and copy</button><button class="st-btn" data-a="imp">Import</button>';
            btns.querySelector('[data-a=exp]')!.addEventListener('click', async () => {
              io.value = JSON.stringify(t, null, 1);
              try { await navigator.clipboard.writeText(io.value); io.placeholder = 'Copied.'; } catch { /* the text is in the box */ }
              io.select();
            });
            btns.querySelector('[data-a=imp]')!.addEventListener('click', () => {
              try {
                const o = JSON.parse(io.value); carryRender(o); carryAmmo(o); carryFire(o); mergeKnown(t, o); this.sanitize(); saveTuningSoon(t);
                h.layoutChanged(); h.renderChanged(); h.audioChanged(); h.setOverlay(t.debug.overlay);
                io.value = 'Imported.'; this.render();
              } catch (e) { io.value = 'Could not read that: ' + (e as Error).message; }
            });
            box.appendChild(btns);
            return box;
          } },
          { kind: 'head', id: 'd-move', label: 'Movement', paths: [] },
          ...([
            ['walkSpeed', 'Walk speed', 1, 6, 0.05, 'm/s'], ['runSpeed', 'Run speed', 2, 9, 0.05, 'm/s'], ['sprintSpeed', 'Sprint speed', 3, 10, 0.05, 'm/s'],
            ['walkZone', 'Walk below stick push', 0.1, 0.9, 0.01, ''], ['groundAccel', 'Acceleration', 5, 120, 1, 'm/s²'], ['groundDecel', 'Stopping', 5, 120, 1, 'm/s²'],
            ['airAccel', 'Air control', 0, 10, 0.1, ''], ['gravity', 'Gravity', 5, 40, 0.5, 'm/s²'], ['jumpSpeed', 'Jump speed', 2, 10, 0.05, 'm/s'],
            ['stepHeight', 'Step height', 0, 0.5, 0.01, 'm'], ['maxSlopeDeg', 'Steepest walkable slope', 20, 60, 1, '°'], ['accurateBelow', 'Accurate below', 0, 3, 0.05, 'm/s'],
          ] as [string, string, number, number, number, string][]).map(([k, label, min, max, step, u]): Slider => ({ kind: 'slider', id: 'mv-' + k, label, paths: ['movement.' + k], min, max, step, fmt: (v) => `${+v.toFixed(2)}${u ? ' ' + u : ''}` })),
          { kind: 'slider', id: 'stf', label: 'Sprint to fire delay', desc: 'How long after a sprint before the gun can fire.', paths: ['fire.sprintToFireMs'], min: 0, max: 500, step: 5, fmt: (v) => `${v} ms` },
          ...CATALOG.flatMap((spec): Row[] => [
            { kind: 'head', id: 'w-' + spec.key, label: spec.name, paths: [] },
            ...([
              ['rpm', 'Fire rate', 60, 1200, 10, 'rpm'], ['damage', 'Body damage', 5, 150, 1, ''], ['headMult', 'Head multiplier', 1, 6, 0.1, '×'], ['legMult', 'Legs multiplier', 0.3, 1, 0.05, '×'],
              ['mag', 'Magazine', 1, 60, 1, ''], ['reloadMs', 'Reload', 300, 4000, 50, 'ms'], ['equipMs', 'Draw', 100, 1500, 25, 'ms'],
              ['baseSpread', 'First-shot spread', 0, 2, 0.01, '°'], ['moveSpread', 'Running spread', 0, 12, 0.1, '°'], ['airSpread', 'Jumping spread', 0, 20, 0.1, '°'],
              ['bloomPerShot', 'Spread per shot', 0, 2, 0.01, '°'], ['bloomMax', 'Most added spread', 0, 8, 0.1, '°'], ['recoilScale', 'Recoil size', 0, 2, 0.05, '×'],
              ['recoilRecovery', 'Recoil recovery', 1, 20, 0.5, ''], ['adsSpreadMult', 'Aimed spread', 0.2, 1, 0.05, '×'], ['adsRecoilMult', 'Aimed recoil', 0.2, 1, 0.05, '×'],
            ] as [string, string, number, number, number, string][])
              .filter(([k]) => typeof (t.weapons as any)[spec.key]?.[k] === 'number' && !(k === 'reloadMs' && spec.shells))
              .map(([k, label, min, max, step, u]): Slider => ({ kind: 'slider', id: `w-${spec.key}-${k}`, label, paths: [`weapons.${spec.key}.${k}`], min, max: Math.max(max, Math.ceil((t.weapons as any)[spec.key][k] * 1.25)), step, fmt: (v) => `${+v.toFixed(2)}${u ? ' ' + u : ''}` })),
          ]),
        ],
      },
    ];
    return cats;
  }
}
