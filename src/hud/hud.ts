import { showing } from '../ui/screen';
import {
  HUD_DEFAULTS, HUD_OPTS_DEFAULTS, sanitizeLayout, saveTuningSoon,
  type CrosshairStyle, type HudItem, type JoystickMode, type SavedLayout, type Tuning,
} from '../config/tuning';
import { pxPerCm, playRect, type SafeRect } from '../platform/device';
import { vh, vw } from '../platform/viewport';
import type { HudLike } from '../input/controls';
import { COMING_SOON, CONTROL_IDS, CONTROL_LABELS, CONTROL_NAMES, PRESETS, sizeRange } from './presets';
import { CONTROL_ICONS } from './icons';

interface Drag { id: string; mode: 'move' | 'size'; startX: number; startY: number; ocx: number; ocy: number; moved: boolean; }
interface Hit { id: string; x: number; y: number; r: number; }

const SNAP_CM = 0.25;
const NUDGE_CM = 0.1;
const UNDO_MAX = 60;
const XH_COLORS = ['#6cf2a2', '#d4ff4a', '#4ff0ff', '#ffffff', '#ff6ad5', '#ffd166'];
const XH_STYLES: [CrosshairStyle, string][] = [['cross', 'Classic'], ['t', 'T'], ['dot', 'Dot'], ['circle', 'Circle']];

/**
 * On-screen controls, placed inside the safe area and sized in centimetres, plus
 * the layout editor: tap a control to select it, drag to move, drag its corner dot
 * or the slider to resize, per-control opacity and visibility, presets, three
 * saved layouts and share codes. Nothing here runs per frame: the DOM is only
 * touched when a layout value changes or a button is pressed.
 */
export class Hud implements HudLike {
  editing = false;
  private back: (() => void) | null = null;
  /** set by main: asks iOS for motion access (must run inside a tap) */
  requestGyro: () => Promise<string> = async () => 'ok';

  private readonly root: HTMLDivElement;
  private readonly grid: HTMLDivElement;
  private readonly els = new Map<string, HTMLDivElement>();
  private readonly rect: SafeRect = { left: 0, top: 0, width: 1, height: 1 };
  private readonly drags = new Map<number, Drag>();
  private readonly hits: Hit[] = [];
  /** joystick home centre and radius in CSS px */
  private readonly joy: Hit = { id: 'joystick', x: 0, y: 0, r: 0 };
  private joyActive = false;
  private selected: string | null = null;
  private readonly undo: string[] = [];
  private overlaps = 0;

  // editor UI
  private readonly bar: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly modal: HTMLDivElement;
  private cardFor = '#';

  constructor(private readonly tuning: Tuning) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    document.body.appendChild(this.root);
    this.grid = document.createElement('div');
    this.grid.className = 'hud-grid';
    this.root.appendChild(this.grid);
    for (const id of CONTROL_IDS) {
      const el = document.createElement('div');
      el.className = 'hud-btn hud-' + id;
      el.dataset.id = id;
      const label = document.createElement('span');
      const icon = CONTROL_ICONS[id];
      if (icon) { label.className = 'hud-icon'; label.innerHTML = icon; el.title = CONTROL_NAMES[id] ?? id; }
      else label.textContent = CONTROL_LABELS[id] ?? id;
      el.appendChild(label);
      if (COMING_SOON.has(id)) {
        const soon = document.createElement('i');
        soon.className = 'hud-soon';
        soon.textContent = 'soon';
        el.appendChild(soon);
      }
      const handle = document.createElement('div');
      handle.className = 'hud-handle';
      el.appendChild(handle);
      this.root.appendChild(el);
      this.els.set(id, el);
    }

    this.bar = document.createElement('div');
    this.bar.className = 'hud-editbar';
    this.bar.addEventListener('click', this.onBarClick);
    this.bar.addEventListener('change', this.onBarChange);
    document.body.appendChild(this.bar);

    this.card = document.createElement('div');
    this.card.className = 'hud-card';
    this.card.addEventListener('click', this.onCardClick);
    this.card.addEventListener('input', this.onCardInput);
    this.card.addEventListener('change', this.onCardInput);
    // one undo step per slider drag: snapshot when the thumb goes down on it
    this.card.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.tagName === 'INPUT' && t.type === 'range') this.beginChange();
    });
    document.body.appendChild(this.card);

    this.modal = document.createElement('div');
    this.modal.className = 'hud-modal';
    this.modal.addEventListener('click', this.onModalClick);
    document.body.appendChild(this.modal);

    if (!this.tuning.hudSlots[this.tuning.hudOpts.activeLayout]) this.storeActive();
    this.layout();
  }

  // ================================================================ play-time API

  /** Customise, over whatever is up; back: what to open again when it closes (else what was up is simply there again). */
  setEditing(on: boolean, back: (() => void) | null = null): void {
    this.editing = on;
    showing('customise', on);
    const then = this.back;
    this.back = back;
    this.drags.clear();
    this.selected = null;
    this.cardFor = '#';
    if (on) { this.undo.length = 0; this.renderBar(); }
    else { this.modal.classList.remove('on'); this.storeActive(); saveTuningSoon(this.tuning); }
    this.layout();
    if (!on) then?.();
  }

  /** Recomputes every control's position and look. Call after resize, rotation or a layout change. */
  layout(): void {
    playRect(this.rect);
    const ppc = pxPerCm(this.tuning);
    const o = this.tuning.hudOpts;
    const editing = this.editing;
    this.hits.length = 0;
    for (const [id, el] of this.els) {
      const it = this.item(id);
      const d = it.size * o.scale * ppc;
      // a saved spot can sit nearer the edge than the button is wide (a bigger size, another phone): keep it whole
      const inside = (v: number, max: number) => (d >= max ? max / 2 : Math.max(d / 2 + 1, Math.min(max - d / 2 - 1, v)));
      const cx = inside(this.rect.left + it.x * this.rect.width, vw()), cy = inside(this.rect.top + it.y * this.rect.height, vh());
      const live = it.visible && !COMING_SOON.has(id);
      el.style.width = el.style.height = d + 'px';
      el.style.fontSize = Math.max(8, Math.min(d * 0.2, 15)) + 'px';
      el.style.transform = `translate(${cx - d / 2}px, ${cy - d / 2}px)`;
      if (id === 'joystick') {
        this.joy.x = cx; this.joy.y = cy; this.joy.r = d / 2;
        el.style.display = editing || (live && !this.joyActive) ? 'flex' : 'none';
      } else {
        el.style.display = editing || live ? 'flex' : 'none';
      }
      el.style.opacity = String(editing ? (it.visible ? 1 : 0.35) : it.opacity * o.opacity);
      el.classList.toggle('hidden-ctl', !it.visible);
      el.classList.toggle('selected', editing && this.selected === id);
      el.classList.remove('overlap');
      // over the sniper scope's glass: thinned while scoped (style.css), so it doesn't hide what you look for
      el.classList.toggle('on-glass', Math.hypot(cx - innerWidth / 2, cy - innerHeight / 2) - d / 2 < innerHeight * 0.44);
      if (editing) {
        // in the editor everything is grabbable, and small controls get a usable grab area
        this.hits.push({ id, x: cx, y: cy, r: Math.max(d / 2, 0.45 * ppc) });
      } else if (live && id !== 'joystick') {
        // a little bigger than the drawn circle, so near misses still count
        this.hits.push({ id, x: cx, y: cy, r: (d / 2) * 1.25 });
      }
    }
    if (editing) {
      this.markOverlaps(ppc);
      const g = this.grid.style;
      g.left = this.rect.left + 'px'; g.top = this.rect.top + 'px';
      g.width = this.rect.width + 'px'; g.height = this.rect.height + 'px';
      g.backgroundSize = `${ppc * 0.5}px ${ppc * 0.5}px`;
      this.renderCard();
      this.renderWarn();
    }
    this.applyCrosshair();
  }

  hitTest(x: number, y: number): string | null {
    let best: string | null = null, bestD = Infinity;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d <= h.r && d < bestD) { best = h.id; bestD = d; }
    }
    return best;
  }

  joystick(): { x: number; y: number; r: number } { return this.joy; }
  joystickMode(): JoystickMode { return this.tuning.hudOpts.joystickMode; }
  joystickOpacity(): number { return this.item('joystick').opacity * this.tuning.hudOpts.opacity; }

  setJoystickActive(on: boolean): void {
    if (this.joyActive === on) return;
    this.joyActive = on;
    const el = this.els.get('joystick')!;
    if (!this.editing) el.style.display = !on && this.item('joystick').visible ? 'flex' : 'none';
  }

  setPressed(id: string, on: boolean): void { this.els.get(id)?.classList.toggle('pressed', on); }
  setToggled(id: string, on: boolean): void { this.els.get(id)?.classList.toggle('on', on); }
  private readonly badges = new Map<string, HTMLElement>();
  private readonly badgeText = new Map<string, string>();
  /** Small count on a control (smoke charges); '' hides it. */
  setBadge(id: string, text: string): void {
    if (this.badgeText.get(id) === text) return;
    this.badgeText.set(id, text);
    let b = this.badges.get(id);
    if (!b) {
      const el = this.els.get(id); if (!el) return;
      b = document.createElement('b'); b.className = 'hud-badge'; el.appendChild(b); this.badges.set(id, b);
    }
    // small counts are pips you can read without reading
    const n = Number(text);
    b.innerHTML = text && n <= 3 ? '<u></u>'.repeat(n) : text;
    b.style.display = text && text !== '0' ? '' : 'none';
  }
  /** Nothing to do just now (a full magazine): a touch quieter, still easy to find. */
  setIdle(id: string, on: boolean): void { this.els.get(id)?.classList.toggle('idle', on); }
  /** Strikes a control out (no smoke left, no ammo to load). */
  setDisabled(id: string, off: boolean): void { this.els.get(id)?.classList.toggle('off', off); }

  // ================================================================ editing: touches on the play area

  editDown(pointerId: number, x: number, y: number): void {
    const ppc = pxPerCm(this.tuning);
    // the selected control's resize dot first: it sits on the lower-right edge
    if (this.selected) {
      const h = this.hits.find((q) => q.id === this.selected);
      if (h) {
        const r = this.item(h.id).size * this.tuning.hudOpts.scale * ppc / 2;
        const hx = h.x + r * 0.7071, hy = h.y + r * 0.7071;
        if (Math.hypot(x - hx, y - hy) < 0.45 * ppc) {
          this.drags.set(pointerId, { id: h.id, mode: 'size', startX: x, startY: y, ocx: h.x, ocy: h.y, moved: false });
          return;
        }
      }
    }
    const id = this.hitTest(x, y);
    if (!id) { this.select(null); return; }
    const h = this.hits.find((q) => q.id === id)!;
    if (this.selected !== id) this.select(id);
    this.drags.set(pointerId, { id, mode: 'move', startX: x, startY: y, ocx: h.x, ocy: h.y, moved: false });
  }

  editMove(pointerId: number, x: number, y: number): void {
    const d = this.drags.get(pointerId);
    if (!d) return;
    const ppc = pxPerCm(this.tuning);
    if (!d.moved) {
      if (Math.hypot(x - d.startX, y - d.startY) < 4) return; // a tap selects, it does not nudge
      d.moved = true;
      this.beginChange();
    }
    const it = this.item(d.id);
    if (d.mode === 'move') {
      let cx = d.ocx + (x - d.startX), cy = d.ocy + (y - d.startY);
      if (this.tuning.hudOpts.snap) {
        const step = SNAP_CM * ppc;
        cx = this.rect.left + Math.round((cx - this.rect.left) / step) * step;
        cy = this.rect.top + Math.round((cy - this.rect.top) / step) * step;
      }
      it.x = clamp01((cx - this.rect.left) / this.rect.width);
      it.y = clamp01((cy - this.rect.top) / this.rect.height);
    } else {
      // the dot sits on the edge, so the new diameter is twice its distance from the centre
      const [lo, hi] = sizeRange(d.id);
      const size = 2 * Math.hypot(x - d.ocx, y - d.ocy) / ppc / this.tuning.hudOpts.scale;
      it.size = round2(Math.min(hi, Math.max(lo, size)));
    }
    this.changed();
  }

  editUp(pointerId: number): void { this.drags.delete(pointerId); }

  // ================================================================ layouts, undo, share codes

  private item(id: string): HudItem {
    let it = this.tuning.hud[id];
    if (!it) it = this.tuning.hud[id] = structuredClone(HUD_DEFAULTS[id]);
    return it;
  }

  private current(): SavedLayout {
    const o = this.tuning.hudOpts;
    return { items: structuredClone(this.tuning.hud), scale: o.scale, opacity: o.opacity, joystickMode: o.joystickMode };
  }

  private apply(l: SavedLayout): void {
    for (const id of CONTROL_IDS) Object.assign(this.item(id), structuredClone(l.items[id] ?? HUD_DEFAULTS[id]));
    const o = this.tuning.hudOpts;
    o.scale = l.scale; o.opacity = l.opacity; o.joystickMode = l.joystickMode;
  }

  private presetLayout(i: number): SavedLayout {
    return {
      items: structuredClone(PRESETS[i].items),
      scale: HUD_OPTS_DEFAULTS.scale, opacity: HUD_OPTS_DEFAULTS.opacity, joystickMode: HUD_OPTS_DEFAULTS.joystickMode,
    };
  }

  get presetCount(): number { return PRESETS.length; }

  /** Switches the whole layout to one of the built-in ones (first-time setup). */
  usePreset(i: number): void { this.apply(this.presetLayout(i)); this.changed(); }

  /** Writes the live layout into the active slot. */
  private storeActive(): void {
    this.tuning.hudSlots[this.tuning.hudOpts.activeLayout] = this.current();
  }

  private beginChange(): void {
    this.undo.push(JSON.stringify(this.current()));
    if (this.undo.length > UNDO_MAX) this.undo.shift();
    const u = this.bar.querySelector<HTMLButtonElement>('[data-a="undo"]');
    if (u) u.disabled = false;
  }

  /** After any edit: redraw, save to the active slot and to storage. */
  private changed(): void {
    this.storeActive();
    saveTuningSoon(this.tuning);
    this.layout();
  }

  switchLayout(i: number): void {
    if (i === this.tuning.hudOpts.activeLayout || i < 0 || i > 2) return;
    this.storeActive();
    this.tuning.hudOpts.activeLayout = i;
    this.apply(this.tuning.hudSlots[i] ?? this.presetLayout(0));
    this.undo.length = 0;
    this.selected = null;
    this.changed();
    this.renderBar();
  }

  /** Short text that carries a whole layout, for sharing or backing up. */
  exportCode(): string {
    const l = this.current();
    const items: Record<string, number[]> = {};
    for (const id of CONTROL_IDS) {
      const it = l.items[id];
      items[id] = [r3(it.x), r3(it.y), r3(it.size), it.visible ? 1 : 0, r3(it.opacity)];
    }
    const json = JSON.stringify({ v: 1, s: r3(l.scale), o: r3(l.opacity), j: l.joystickMode === 'fixed' ? 1 : 0, i: items });
    return 'AURAL1:' + btoa(json).replace(/=+$/, '');
  }

  /** Applies a share code to the current layout. Returns an error message, or '' when it worked. */
  importCode(code: string): string {
    const m = /AURAL1:([A-Za-z0-9+/]+)/.exec(code.replace(/\s+/g, ''));
    if (!m) return 'That is not an Aural layout code. It starts with AURAL1:';
    let raw: any;
    try {
      let b = m[1]; while (b.length % 4) b += '=';
      raw = JSON.parse(atob(b));
    } catch { return 'That code is damaged. Copy it again, all of it.'; }
    const items: Record<string, any> = {};
    for (const [id, a] of Object.entries<any>(raw?.i ?? {})) {
      if (Array.isArray(a)) items[id] = { x: a[0], y: a[1], size: a[2], visible: a[3] === 1, opacity: a[4] };
    }
    const l = sanitizeLayout({ items, scale: raw.s, opacity: raw.o, joystickMode: raw.j === 1 ? 'fixed' : 'floating' });
    if (!l || Object.keys(items).length === 0) return 'That code has no controls in it.';
    this.beginChange();
    this.apply(l);
    this.changed();
    return '';
  }

  private select(id: string | null): void {
    this.selected = id;
    this.layout();
  }

  private markOverlaps(ppc: number): void {
    const o = this.tuning.hudOpts;
    const shown: Hit[] = [];
    for (const id of CONTROL_IDS) {
      const it = this.item(id);
      if (!it.visible) continue;
      shown.push({ id, x: it.x * this.rect.width, y: it.y * this.rect.height, r: it.size * o.scale * ppc / 2 });
    }
    const bad = new Set<string>();
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const a = shown[i], b = shown[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * 0.97) { bad.add(a.id); bad.add(b.id); }
    }
    for (const id of bad) this.els.get(id)!.classList.add('overlap');
    this.overlaps = bad.size;
  }

  // ================================================================ editor UI

  private renderBar(): void {
    const o = this.tuning.hudOpts;
    const slots = [0, 1, 2].map((i) =>
      `<button data-a="slot" data-i="${i}" class="${i === o.activeLayout ? 'on' : ''}">${i + 1}</button>`).join('');
    const copyFrom = [0, 1, 2].filter((i) => i !== o.activeLayout && this.tuning.hudSlots[i])
      .map((i) => `<option value="slot:${i}">Copy layout ${i + 1}</option>`).join('');
    this.bar.innerHTML =
      `<button data-a="undo" ${this.undo.length ? '' : 'disabled'}>Undo</button>` +
      `<span class="lbl">Layout</span><span class="seg">${slots}</span>` +
      `<select data-a="preset"><option value="">Presets</option>` +
      PRESETS.map((p, i) => `<option value="preset:${i}">${p.name}</option>`).join('') + copyFrom + `</select>` +
      `<button data-a="share">Share</button>` +
      `<button data-a="reset">Reset</button>` +
      `<span class="warn"></span>` +
      `<button data-a="done" class="primary">Done</button>`;
    this.renderWarn();
  }

  private renderWarn(): void {
    const w = this.bar.querySelector('.warn');
    if (w) w.textContent = this.overlaps ? `${this.overlaps} overlapping` : '';
  }

  private onBarClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    switch (b.dataset.a) {
      case 'done': this.setEditing(false); break;
      case 'undo': {
        const s = this.undo.pop();
        if (s) { this.apply(JSON.parse(s)); this.changed(); }
        b.disabled = this.undo.length === 0;
        break;
      }
      case 'slot': this.switchLayout(Number(b.dataset.i)); break;
      case 'reset': this.beginChange(); this.apply(this.presetLayout(0)); this.changed(); break;
      case 'share': this.openShare(); break;
    }
  };

  private onBarChange = (e: Event): void => {
    const s = e.target as HTMLSelectElement;
    if (s.dataset.a !== 'preset' || !s.value) return;
    const [kind, n] = s.value.split(':');
    const i = Number(n);
    this.beginChange();
    if (kind === 'preset') this.apply(this.presetLayout(i));
    else if (this.tuning.hudSlots[i]) this.apply(structuredClone(this.tuning.hudSlots[i]!));
    this.changed();
    s.value = '';
  };

  /** Rebuilds the inspector card when the selection changes, otherwise only refreshes its values. */
  private renderCard(): void {
    const o = this.tuning.hudOpts;
    const id = this.selected;
    // sit on the side away from the selected control
    this.card.classList.toggle('left', id ? this.item(id).x >= 0.5 : false);
    this.card.classList.toggle('mid', !id);
    if (this.cardFor !== (id ?? '')) {
      this.cardFor = id ?? '';
      if (id) {
        const [lo, hi] = sizeRange(id);
        this.card.innerHTML =
          `<h3>${CONTROL_NAMES[id] ?? id}${COMING_SOON.has(id) ? ' <small>works once weapons arrive</small>' : ''}</h3>` +
          row('Size', `<input type="range" data-k="size" min="${lo}" max="${hi}" step="0.05">`, 'v-size') +
          row('Opacity', `<input type="range" data-k="opacity" min="0.1" max="1" step="0.05">`, 'v-opacity') +
          `<label class="chk"><input type="checkbox" data-k="visible"> Show in game</label>` +
          (id === 'joystick'
            ? `<div class="seg2"><button data-a="jmode" data-v="floating">Floating</button><button data-a="jmode" data-v="fixed">Fixed</button></div>`
            : '') +
          `<div class="nudge"><button data-a="nudge" data-dx="-1" data-dy="0">◀</button><button data-a="nudge" data-dx="0" data-dy="-1">▲</button>` +
          `<button data-a="nudge" data-dx="0" data-dy="1">▼</button><button data-a="nudge" data-dx="1" data-dy="0">▶</button></div>` +
          `<button data-a="deselect" class="wide">All controls</button>`;
      } else {
        this.card.innerHTML =
          `<h3>All controls <small>tap a control to edit it</small></h3>` +
          row('Size', `<input type="range" data-k="scale" min="0.5" max="1.8" step="0.05">`, 'v-scale') +
          row('Opacity', `<input type="range" data-k="gopacity" min="0.15" max="1" step="0.05">`, 'v-gopacity') +
          `<div class="lbl2">Joystick</div><div class="seg2"><button data-a="jmode" data-v="floating">Floating</button><button data-a="jmode" data-v="fixed">Fixed</button></div>` +
          `<div class="lbl2">Gyro</div><div class="seg2"><button data-a="gyro" data-v="off">Off</button><button data-a="gyro" data-v="always">Always</button><button data-a="gyro" data-v="ads">Aiming</button></div>` +
          `<div class="gyro-msg"></div>` +
          `<label class="chk"><input type="checkbox" data-k="snap"> Snap to grid</label>` +
          `<label class="chk"><input type="checkbox" data-k="rescope"> Sniper scopes back in after a shot</label>` +
          `<div class="lbl2">Crosshair</div><div class="xh-stage"><i class="xh-preview"></i></div><div class="seg2 xh">` +
          XH_STYLES.map(([v, n]) => `<button data-a="xh" data-v="${v}">${n}</button>`).join('') + `</div>` +
          `<div class="swatches">` + XH_COLORS.map((c) => `<button data-a="xc" data-v="${c}" style="background:${c}"></button>`).join('') + `</div>` +
          row('Size', `<input type="range" data-k="xsize" min="0.5" max="2" step="0.05">`, 'v-xsize') +
          row('Gap', `<input type="range" data-k="xgap" min="0" max="12" step="1">`, 'v-xgap') +
          row('Length', `<input type="range" data-k="xlen" min="2" max="14" step="1">`, 'v-xlen') +
          row('Thickness', `<input type="range" data-k="xth" min="1" max="5" step="0.5">`, 'v-xth') +
          `<label class="chk"><input type="checkbox" data-k="xdot"> Centre dot</label>` +
          `<label class="chk"><input type="checkbox" data-k="xol"> Outline</label>` +
          `<label class="chk"><input type="checkbox" data-k="xdyn"> Spreads while moving and firing</label>`;
      }
    }
    const set = (k: string, v: number | boolean) => {
      const inp = this.card.querySelector<HTMLInputElement>(`[data-k="${k}"]`);
      if (!inp) return;
      if (inp.type === 'checkbox') inp.checked = v as boolean; else inp.value = String(v);
    };
    const txt = (cls: string, s: string) => { const el = this.card.querySelector('.' + cls); if (el) el.textContent = s; };
    if (id) {
      const it = this.item(id);
      set('size', it.size); set('opacity', it.opacity); set('visible', it.visible);
      txt('v-size', `${(it.size * o.scale).toFixed(2)} cm`);
      txt('v-opacity', `${Math.round(it.opacity * 100)}%`);
    } else {
      set('scale', o.scale); set('gopacity', o.opacity); set('snap', o.snap); set('rescope', o.rescope); set('xsize', o.crosshairSize);
      set('xgap', o.crosshairGap); set('xlen', o.crosshairLength); set('xth', o.crosshairThickness);
      set('xdot', o.crosshairDot); set('xol', o.crosshairOutline); set('xdyn', o.crosshairDynamic);
      txt('v-xgap', `${o.crosshairGap}`); txt('v-xlen', `${o.crosshairLength}`); txt('v-xth', `${o.crosshairThickness}`);
      const pv = this.card.querySelector<HTMLElement>('.xh-preview'); if (pv) this.paintCrosshair(pv);
      txt('v-scale', `${Math.round(o.scale * 100)}%`);
      txt('v-gopacity', `${Math.round(o.opacity * 100)}%`);
      txt('v-xsize', `${Math.round(o.crosshairSize * 100)}%`);
      this.mark('gyro', this.tuning.gyro.mode);
      this.mark('xh', o.crosshairStyle);
      this.mark('xc', o.crosshairColor);
    }
    this.mark('jmode', o.joystickMode);
  }

  private mark(action: string, value: string): void {
    for (const b of this.card.querySelectorAll<HTMLElement>(`[data-a="${action}"]`)) b.classList.toggle('on', b.dataset.v === value);
  }

  private onCardInput = (e: Event): void => {
    const inp = e.target as HTMLInputElement;
    const k = inp.dataset.k;
    if (!k) return;
    const o = this.tuning.hudOpts;
    const isBox = inp.type === 'checkbox';
    if (isBox && e.type !== 'change') return;
    if (isBox) this.beginChange();
    const v = isBox ? inp.checked : Number(inp.value);
    const it = this.selected ? this.item(this.selected) : null;
    switch (k) {
      case 'size': if (it) it.size = v as number; break;
      case 'opacity': if (it) it.opacity = v as number; break;
      case 'visible': if (it) it.visible = v as boolean; break;
      case 'scale': o.scale = v as number; break;
      case 'gopacity': o.opacity = v as number; break;
      case 'snap': o.snap = v as boolean; break;
      case 'rescope': o.rescope = v as boolean; break;
      case 'xsize': o.crosshairSize = v as number; break;
      case 'xgap': o.crosshairGap = v as number; break;
      case 'xlen': o.crosshairLength = v as number; break;
      case 'xth': o.crosshairThickness = v as number; break;
      case 'xdot': o.crosshairDot = v as boolean; break;
      case 'xol': o.crosshairOutline = v as boolean; break;
      case 'xdyn': o.crosshairDynamic = v as boolean; break;
    }
    this.changed();
  };

  private onCardClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    const o = this.tuning.hudOpts;
    switch (b.dataset.a) {
      case 'deselect': this.select(null); return;
      case 'nudge': {
        if (!this.selected) return;
        this.beginChange();
        const ppc = pxPerCm(this.tuning);
        const it = this.item(this.selected);
        it.x = clamp01(it.x + Number(b.dataset.dx) * NUDGE_CM * ppc / this.rect.width);
        it.y = clamp01(it.y + Number(b.dataset.dy) * NUDGE_CM * ppc / this.rect.height);
        break;
      }
      case 'jmode': this.beginChange(); o.joystickMode = b.dataset.v as JoystickMode; break;
      case 'xh': o.crosshairStyle = b.dataset.v as CrosshairStyle; break;
      case 'xc': o.crosshairColor = b.dataset.v!; break;
      case 'gyro': {
        const mode = b.dataset.v as 'off' | 'always' | 'ads';
        this.tuning.gyro.mode = mode;
        if (mode !== 'off') {
          // this tap is the user gesture iOS needs before it shares motion data
          void this.requestGyro().then((msg) => {
            const m = this.card.querySelector('.gyro-msg');
            if (m) m.textContent = msg === 'ok' ? '' : msg;
          });
        }
        saveTuningSoon(this.tuning);
        this.layout();
        return;
      }
      default: return;
    }
    this.changed();
  };

  private openShare(): void {
    this.modal.innerHTML =
      `<div class="box"><h3>Share this layout</h3>` +
      `<p>Copy the code to keep a backup or send it to a friend. Paste a code here and tap Use code to load it into layout ${this.tuning.hudOpts.activeLayout + 1}.</p>` +
      `<textarea spellcheck="false"></textarea><div class="err"></div>` +
      `<div class="row"><button data-a="copy">Copy</button><button data-a="use">Use code</button><button data-a="close" class="primary">Close</button></div></div>`;
    this.modal.querySelector('textarea')!.value = this.exportCode();
    this.modal.classList.add('on');
  }

  private onModalClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    const ta = this.modal.querySelector('textarea')!;
    const err = this.modal.querySelector('.err')!;
    if (b.dataset.a === 'close') this.modal.classList.remove('on');
    if (b.dataset.a === 'copy') {
      ta.value = this.exportCode();
      const fallback = () => { ta.select(); document.execCommand('copy'); err.textContent = 'Copied.'; };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(ta.value).then(() => { err.textContent = 'Copied.'; }, fallback);
      else fallback();
    }
    if (b.dataset.a === 'use') {
      const msg = this.importCode(ta.value);
      err.textContent = msg || 'Layout loaded.';
      if (!msg) this.modal.classList.remove('on');
    }
  };

  private applyCrosshair(): void {
    for (const el of document.querySelectorAll<HTMLElement>('#crosshair, .xh-preview')) this.paintCrosshair(el);
  }

  /** Draws the crosshair from the settings: lines around a gap, a centre dot, a ring. */
  paintCrosshair(el: HTMLElement): void {
    if (!el.firstElementChild) el.innerHTML = '<i class="xl t"></i><i class="xl b"></i><i class="xl l"></i><i class="xl r"></i><i class="xr"></i><i class="xd"></i>';
    const o = this.tuning.hudOpts;
    // the old "ring and dot" style is the circle now
    const style = o.crosshairStyle === 'cross-dot' ? 'circle' : o.crosshairStyle;
    if (el.dataset.xh !== style) el.dataset.xh = style;
    el.dataset.dot = o.crosshairDot || style === 'circle' || style === 'dot' ? '1' : '0';
    el.dataset.ol = o.crosshairOutline ? '1' : '0';
    el.style.setProperty('--xh-base', o.crosshairColor);
    el.style.setProperty('--xs', String(o.crosshairSize));
    el.style.setProperty('--gap', String(o.crosshairGap));
    el.style.setProperty('--len', String(o.crosshairLength));
    el.style.setProperty('--th', String(o.crosshairThickness));
  }

  private spreadShown = -1;
  private spreadX = 0; private spreadV = 0;
  /**
   * The lines move apart toward where shots can land (moving, jumping, firing), on a spring:
   * they open fast and close a little slower, never snapping. dt in seconds.
   */
  setSpread(px: number, dt = 1 / 60): void {
    const target = this.tuning.hudOpts.crosshairDynamic ? Math.min(40, Math.max(0, px)) : 0;
    const k = target > this.spreadX ? 900 : 260, d = 2 * Math.sqrt(k) * 0.9;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.spreadV += (k * (target - this.spreadX) - d * this.spreadV) * h;
      this.spreadX += this.spreadV * h;
    }
    if (this.spreadX < 0) { this.spreadX = 0; this.spreadV = Math.max(0, this.spreadV); }
    const v = Math.round(this.spreadX * 4) / 4;
    if (v === this.spreadShown) return;
    this.spreadShown = v;
    document.getElementById('crosshair')?.style.setProperty('--spread', v + 'px');
  }

  /** A shot: the lines jump out by about px and spring back in. */
  crosshairKick(px: number): void {
    if (!this.tuning.hudOpts.crosshairDynamic) return;
    this.spreadV += px * 34;
  }

  /** A ring around a control, 0..1 (reload progress, smoke recharge, ammo left); -1 hides it. */
  private readonly ringV = new Map<string, number>();
  setRing(id: string, v: number, low = false): void {
    const q = v < 0 ? -1 : Math.round(v * 100) / 100;
    const key = q + (low ? 10 : 0);
    if (this.ringV.get(id) === key) return;
    this.ringV.set(id, key);
    const el = this.els.get(id); if (!el) return;
    el.classList.toggle('ring', q >= 0);
    el.classList.toggle('ring-low', low);
    if (q >= 0) el.style.setProperty('--p', String(q));
  }

  /** The gun a control would bring up, drawn in place of its icon (-1: none, the plain icon). */
  private readonly markOf = new Map<string, number>();
  setGun(id: string, gun: number, name: string): void {
    if (this.markOf.get(id) === gun) return;
    this.markOf.set(id, gun);
    const el = this.els.get(id); if (!el) return;
    let b = el.querySelector<HTMLElement>('.gm');
    if (!b) { b = document.createElement('i'); b.className = 'gm'; el.appendChild(b); }
    b.style.setProperty('--g', String(Math.max(0, gun)));
    el.classList.toggle('has-gun', gun >= 0);
    el.title = gun >= 0 ? name : CONTROL_NAMES[id] ?? id;
  }

  /** A quick pulse on a control's icon (each shot on the fire buttons). */
  pulse(id: string): void {
    const ic = this.els.get(id)?.querySelector('.hud-icon') as HTMLElement | null;
    ic?.animate?.([{ transform: 'scale(0.84)' }, { transform: 'scale(1)' }], { duration: 110, easing: 'ease-out' });
  }
}

function row(label: string, input: string, valueCls: string): string {
  return `<div class="row"><span class="lbl2">${label}</span>${input}<span class="val ${valueCls}"></span></div>`;
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const round2 = (v: number) => Math.round(v * 100) / 100;
