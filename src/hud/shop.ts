import { finishOf } from '../arsenal/finishPick';
import { CATALOG, type GunClass } from '../arsenal/catalog';
import { ITEMS, Item, MAX_SMOKES, SHIELD_OF, gunOf, isGunItem, type ItemDef } from '../sim/match';
import type { WeaponDef } from '../sim/weapons';

/**
 * The armory: guns in class tabs, gear in its own tab. Tapping a card shows the gun
 * on the right (a turning 3D model drawn by GunPreview into the hole in the panel,
 * its stats as bars) with a buy or sell button; tapping the selected card again buys
 * or sells it, so a quick buy is still two taps on one card.
 */
export interface ShopView {
  credits: number;
  /** shop item of the primary gun you carry, Item.None if none */
  primary: Item;
  /** shop item of the sidearm you carry, Item.None for the free one */
  sidearm: Item;
  shield: number;
  smokes: number;
  /** items bought this buy phase (can be sold back), by Item */
  bought: Uint8Array;
}

type Tab = GunClass | 'gear';
const TABS: [Tab, string][] = [['sidearm', 'Sidearms'], ['smg', 'SMGs'], ['shotgun', 'Shotguns'], ['rifle', 'Rifles'], ['sniper', 'Snipers'], ['heavy', 'Heavy'], ['gear', 'Gear']];
const CLASS_LABEL: Record<GunClass, string> = { sidearm: 'Sidearm', smg: 'SMG', shotgun: 'Shotgun', rifle: 'Rifle', sniper: 'Sniper', heavy: 'Machine gun' };
const PEN_LABEL = ['None', 'Light', 'Medium', 'Heavy'];

const tabOf = (id: Item): Tab => (isGunItem(id) ? CATALOG[gunOf(id)].cls : 'gear');
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Stat bars, 0..1, with the number shown beside each. */
export function gunStats(d: WeaponDef, mobility: number): [string, number, string][] {
  const pellets = Math.max(1, d.pellets);
  const rangeM = d.falloffMin >= 0.99 ? 100 : d.falloffStart + (d.falloffEnd - d.falloffStart) * d.falloffMin;
  const acc = 1 - (d.baseSpread * d.adsSpreadMult * 1.5 + d.bloomPerShot * 2 + d.recoilScale * 0.35 * (d.auto ? 1 : 0.6)) / 3;
  const rate = d.burst ? d.rpm / ((d.burst - 1) + (d.burstGapMs ?? 250) * d.rpm / 60000 + 1) * d.burst / 1.5 : d.rpmMax ?? d.rpm;
  return [
    ['Damage', clamp01(d.damage * pellets / 150), pellets > 1 ? `${d.damage}×${pellets}` : String(d.damage)],
    ['Fire rate', clamp01(rate / 1000), d.burst ? `${d.burst}-burst` : `${d.rpmMax ?? d.rpm} rpm`],
    ['Range', clamp01(rangeM / 60), d.falloffMin >= 0.99 ? 'Full' : `${Math.round(rangeM)} m`],
    ['Accuracy', clamp01(acc), ''],
    ['Mobility', clamp01((mobility - 0.82) / 0.26), `${Math.round(mobility * 100)}%`],
  ];
}

export class ShopPanel {
  readonly el: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly detail: HTMLDivElement;
  readonly view: HTMLDivElement;
  private readonly credits: HTMLSpanElement;
  readonly clock: HTMLSpanElement;
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private readonly cards = new Map<Item, HTMLButtonElement>();
  private readonly buyBtn: HTMLButtonElement;
  private selected: Item = Item.Rifle;
  private state: ShopView | null = null;
  private key = '';
  /** a buy (Item), a sell (Item | 0x80), or ready (0x7e) */
  onBuy: (code: number) => void = () => {};
  onClose: () => void = () => {};
  onTap: () => void = () => {};
  /** the gun shown in the preview changed (gun id, or -1 for gear) */
  onShow: (gun: number) => void = () => {};
  onFinish: (gun: number, finish: number) => void = () => {};

  constructor(defs: () => readonly WeaponDef[]) {
    this.defs = defs;
    const el = <T extends HTMLElement = HTMLDivElement>(cls: string, parent: HTMLElement, tag = 'div'): T => {
      const e = document.createElement(tag) as T;
      e.className = cls; parent.appendChild(e); return e;
    };
    this.el = el('m-shop s-armory', document.body);
    // the preview: a hole in the panel the 3D gun is drawn into; its shadow darkens the game everywhere else
    this.view = document.createElement('div');
    this.view.className = 's-view';
    const head = el('m-shop-head', this.el);
    el<HTMLSpanElement>('m-shop-title', head, 'span').textContent = 'Armory';
    this.clock = el<HTMLSpanElement>('m-shop-clock', head, 'span');
    this.credits = el<HTMLSpanElement>('m-shop-credits', head, 'span');
    const tabs = el('s-tabs', this.el);
    for (const [t, label] of TABS) {
      const b = el<HTMLButtonElement>('s-tab', tabs, 'button');
      b.textContent = label; b.dataset.tab = t;
      this.tabs.set(t, b);
    }
    const body = el('s-body', this.el);
    this.list = el('s-list', body);
    this.detail = el('s-detail', body);
    for (const it of ITEMS) {
      const b = el<HTMLButtonElement>('s-card', this.list, 'button');
      b.dataset.item = String(it.id);
      b.dataset.tab = tabOf(it.id);
      b.innerHTML = `<i class="m-ico ico-${it.id}"></i><b>${it.name}</b><em>${it.price}</em><u></u>`;
      this.cards.set(it.id, b);
    }
    this.buyBtn = document.createElement('button');
    this.buyBtn.className = 's-buy primary';
    const foot = el('m-shop-foot', this.el);
    foot.innerHTML = '<button data-a="close">Close</button><button data-a="ready" class="primary">Ready</button>';
    this.el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!t) return;
      e.preventDefault();
      this.onTap();
      if (t.dataset.a === 'close') this.onClose();
      else if (t.dataset.a === 'ready') { this.onBuy(0x7e); this.onClose(); }
      else if (t.dataset.a === 'buy') this.act(this.selected);
      else if (t.dataset.finish) {
        const g = gunOf(this.selected);
        this.onFinish(g, Number(t.dataset.finish));
        this.renderDetail();
      }
      else if (t.dataset.tab && !t.dataset.item) this.setTab(t.dataset.tab as Tab);
      else if (t.dataset.item) {
        const id = Number(t.dataset.item) as Item;
        if (id === this.selected) this.act(id);
        else this.select(id);
      }
    });
    gunPictures();
  }

  private readonly defs: () => readonly WeaponDef[];

  /** Opens on the tab you can most likely afford something good in. */
  opened(credits: number): void {
    const t: Tab = credits >= 2050 ? 'rifle' : credits >= 1100 ? 'smg' : 'sidearm';
    this.setTab(t);
  }

  private setTab(t: Tab): void {
    for (const [k, b] of this.tabs) b.classList.toggle('on', k === t);
    let first: Item | null = null;
    for (const [id, b] of this.cards) {
      const on = b.dataset.tab === t;
      b.style.display = on ? '' : 'none';
      if (on && first === null) first = id;
    }
    if (tabOf(this.selected) !== t && first !== null) this.select(first);
  }

  private select(id: Item): void {
    this.selected = id;
    for (const [k, b] of this.cards) b.classList.toggle('sel', k === id);
    this.onShow(isGunItem(id) ? gunOf(id) : -1);
    this.renderDetail();
  }

  private act(id: Item): void {
    const s = this.state;
    if (!s) return;
    if (s.bought[id] > 0) this.onBuy(id | 0x80);
    else if (!this.owns(id)) this.onBuy(id);
  }

  private owns(id: Item): boolean {
    const s = this.state!;
    if (isGunItem(id)) return CATALOG[gunOf(id)].slot === 1 ? s.sidearm === id : s.primary === id;
    return id === Item.Smoke ? s.smokes >= MAX_SMOKES : s.shield >= SHIELD_OF[id];
  }

  private renderDetail(): void {
    const id = this.selected, it = ITEMS.find((x) => x.id === id) as ItemDef | undefined;
    if (!it) return;
    let html = '';
    if (isGunItem(id)) {
      const g = gunOf(id), spec = CATALOG[g], d = this.defs()[g] ?? spec.stats;
      html += `<div class="s-name"><b>${spec.name}</b><small>${CLASS_LABEL[spec.cls]} · ${d.mag} rounds · goes through ${PEN_LABEL[spec.pen].toLowerCase()} cover</small></div>`;
      html += `<p class="s-blurb">${spec.blurb}</p>`;
      const mine = finishOf(g);
      this.view.innerHTML = '<div class="s-finishes">' + spec.finishes.map((f, i) => {
        const a = f.colors.paintA ?? spec.finishes[0].colors.paintA ?? 0x2b3038, b = f.colors.paintB ?? spec.finishes[0].colors.paintB ?? 0x5a616b;
        const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
        return `<button data-finish="${i}" class="${i === mine ? 'on' : ''}"><i style="background:linear-gradient(135deg,${hex(a)} 55%,${hex(b)} 55%)"></i>${f.name}</button>`;
      }).join('') + '</div>';
      html += '<div class="s-stats">';
      for (const [label, v, num] of gunStats(d, spec.mobility)) {
        html += `<div class="s-stat"><span>${label}</span><i><s style="width:${Math.round(v * 100)}%"></s></i><em>${num}</em></div>`;
      }
      html += '</div>';
    } else {
      this.view.innerHTML = '';
      const text = id === Item.LightShield ? 'Soaks up part of every hit, 25 points.' : id === Item.HeavyShield ? 'Soaks up part of every hit, 50 points.' : 'Throw it to block sight for 15 seconds.';
      html += `<div class="s-name"><b>${it.name}</b><small>Gear</small></div><p class="s-blurb">${text}</p>`;
    }
    this.detail.innerHTML = html;
    this.detail.prepend(this.view);
    this.detail.appendChild(this.buyBtn);
    this.buyBtn.dataset.a = 'buy';
    this.updateBuy();
  }

  private updateBuy(): void {
    const s = this.state, id = this.selected, it = ITEMS.find((x) => x.id === id);
    if (!s || !it) return;
    const sell = s.bought[id] > 0, owned = this.owns(id);
    this.buyBtn.textContent = sell ? 'Sell back' : owned ? 'Owned' : s.credits < it.price ? `Need ¤ ${it.price}` : `Buy · ¤ ${it.price}`;
    this.buyBtn.disabled = !sell && (owned || s.credits < it.price);
    this.buyBtn.classList.toggle('sell', sell);
  }

  update(s: ShopView): void {
    this.state = s;
    const key = `${s.credits}|${s.primary}|${s.sidearm}|${s.shield}|${s.smokes}|${s.bought.join('')}`;
    if (key === this.key) return;
    this.key = key;
    this.credits.textContent = `¤ ${s.credits}`;
    for (const it of ITEMS) {
      const b = this.cards.get(it.id)!;
      const sellable = s.bought[it.id] > 0, owned = this.owns(it.id);
      b.classList.toggle('sellable', sellable);
      b.classList.toggle('owned', owned && !sellable);
      b.classList.toggle('poor', !owned && !sellable && s.credits < it.price);
      b.querySelector('u')!.textContent = sellable ? 'Bought' : owned ? 'Owned' : it.id === Item.Smoke ? `${s.smokes}/${MAX_SMOKES}` : '';
    }
    if (this.detail.childElementCount === 0) this.renderDetail();
    else this.updateBuy();
  }
}

let picturesDone = false;
/** Each gun's shop picture (baked with its model, public/guns/<key>.webp) as its icon class. */
function gunPictures(): void {
  if (picturesDone) return;
  picturesDone = true;
  const base = (import.meta as any).env?.BASE_URL ?? '/';
  const css = ITEMS.filter((it) => isGunItem(it.id))
    .map((it) => `.ico-${it.id}{background-image:url("${base}guns/${CATALOG[gunOf(it.id)].key}.webp");background-size:contain}`).join('\n')
    // the free sidearm has no shop item (loadout cards show it as item 0)
    + `\n.ico-0{background-image:url("${base}guns/pistol.webp");background-size:contain}`;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);
}
