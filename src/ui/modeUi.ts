import './modes.css';
import { taken } from './spots';
import { vh, vw } from '../platform/viewport';
import { ITEM_OF_GUN, Item, gunOf, itemDef } from '../sim/match';
import { gunMark } from './gunMark';
import { GUN_IDS } from '../arsenal/catalog';
import type { LoadoutCard } from '../sim/modes';
import { GUN_KINDS, GUN_NAMES } from '../sim/weapons';

/* picked buttons use 'sel', not 'on': the app's old global button.on style paints any button gold */
/** the guns you can come back with in the deathmatch modes, in menu order */
const DM_GUNS: readonly Item[] = ['rifle', 'saber', 'quill', 'verdict', 'smg', 'rattler', 'shotgun', 'brawler', 'kestrel', 'sniper', 'anvil']
  .map((k) => ITEM_OF_GUN[GUN_IDS[k]]);
const KIND: Partial<Record<Item, string>> = Object.fromEntries(DM_GUNS.map((id) => [id, GUN_KINDS[gunOf(id)]]));

/**
 * Screens that belong to one mode rather than to every match: the gun picker on the
 * death screen in Team Deathmatch and Deathmatch, and the two loadout cards before
 * each Retake round. Picks go out as buy commands, so they reach the sim on the next
 * tick like a shop buy.
 */
export class ModeUi {
  /** a buy code for the sim */
  onPick: (code: number) => void = () => {};
  /** done picking: start the round sooner */
  onReady: () => void = () => {};
  private readonly deck: HTMLDivElement;
  private readonly deckClock: HTMLSpanElement;
  private readonly deckCards: HTMLButtonElement[] = [];
  private deckOn = false;
  private deckKey = '';
  private deckPick = -1;
  private deckLeft = -1;
  private readonly picker: HTMLDivElement;
  private readonly chips = new Map<Item, HTMLButtonElement>();
  private pickerOn = false;
  private picked: Item = Item.None;

  constructor() {
    this.picker = document.createElement('div');
    this.picker.className = 'mu-pick';
    this.picker.innerHTML = '<div class="mu-pick-title">Come back with</div><div class="mu-pick-row"></div>';
    const row = this.picker.querySelector('.mu-pick-row') as HTMLDivElement;
    for (const id of DM_GUNS) {
      const b = document.createElement('button');
      b.className = 'mu-gun';
      b.dataset.item = String(id);
      b.title = KIND[id] ?? '';
      b.innerHTML = `${gunMark(gunOf(id))}<b>${itemDef(id).name}</b>`;
      row.appendChild(b);
      this.chips.set(id, b);
    }
    // its own touches, like the plant button, so the game's look and fire don't see them
    this.picker.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const b = (e.target as HTMLElement).closest('.mu-gun') as HTMLElement | null;
      if (!b) return;
      const id = Number(b.dataset.item) as Item;
      this.setPicked(id);
      this.onPick(id);
    });
    document.body.appendChild(this.picker);

    this.deck = document.createElement('div');
    this.deck.className = 'mu-deck';
    this.deck.innerHTML = '<div class="mu-deck-head"><b>Pick a loadout</b><span class="mu-deck-clock"></span></div>' +
      '<div class="mu-deck-row"></div><button class="mu-ready">Ready</button>';
    this.deckClock = this.deck.querySelector('.mu-deck-clock') as HTMLSpanElement;
    const drow = this.deck.querySelector('.mu-deck-row') as HTMLDivElement;
    for (let i = 0; i < 2; i++) {
      const b = document.createElement('button');
      b.className = 'mu-card';
      b.dataset.card = String(i);
      drow.appendChild(b);
      this.deckCards.push(b);
    }
    this.deck.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const t = e.target as HTMLElement;
      const card = t.closest('.mu-card') as HTMLElement | null;
      if (card) { const i = Number(card.dataset.card); this.setDeckPick(i); this.onPick(0x60 | i); return; }
      if (t.closest('.mu-ready')) this.onReady();
    });
    document.body.appendChild(this.deck);
  }

  /**
   * Per frame. Retake: the two cards on offer while the round is about to start.
   * picked: the card you hold (0 or 1); left: seconds until the round goes live.
   */
  cards(show: boolean, a: LoadoutCard | null, b: LoadoutCard | null, picked: number, left: number): void {
    if (show !== this.deckOn) {
      this.deckOn = show;
      this.deck.classList.toggle('on', show);
      document.body.classList.toggle('deck-open', show);
    }
    if (!show || !a || !b) return;
    const key = `${a.name}|${b.name}`;
    if (key !== this.deckKey) {
      this.deckKey = key;
      [a, b].forEach((c, i) => { this.deckCards[i].innerHTML = cardHtml(c); });
      this.deckPick = -1;
    }
    if (picked !== this.deckPick) this.setDeckPick(picked);
    if (left !== this.deckLeft) { this.deckLeft = left; this.deckClock.textContent = `Round starts in ${left}`; }
  }

  /** Leaving a match, whatever state it is in: both screens go. */
  clear(): void { this.deathPicker(false, Item.None); this.cards(false, null, null, -1, 0); }

  private setDeckPick(i: number): void {
    this.deckPick = i;
    this.deckCards.forEach((b, k) => b.classList.toggle('sel', k === i));
  }

  /** Per frame. show: you're dead in a deathmatch mode. current: the shop item of the gun you'll come back with. */
  deathPicker(show: boolean, current: Item): void {
    if (show !== this.pickerOn) {
      this.pickerOn = show;
      if (show) this.placePicker();
      this.picker.classList.toggle('on', show);
      document.body.classList.toggle('picking', show);
    }
    if (show && current !== this.picked) this.setPicked(current);
  }

  /** The guns sit between the stick and the right fire button, so a thumb resting there never picks one. */
  private placePicker(): void {
    const W = vw(), H = vh();
    let lo = 0, hi = W;
    for (const r of taken('.hud-joystick, .hud-fire, .hud-fireLeft')) {
      if (r.bottom < H * 0.6) continue;
      if ((r.left + r.right) / 2 < W / 2) lo = Math.max(lo, r.right); else hi = Math.min(hi, r.left);
    }
    // two rows of six where that fits, a little narrower if need be
    const six = Math.min(70, Math.floor((hi - lo - 8) / 6) - 4), n = six >= 60 ? 6 : Math.max(4, Math.floor((hi - lo - 8) / 74)), t = six >= 60 ? six : 70, w = n * (t + 4) - 4;
    const x = Math.max(lo + 6 + w / 2, Math.min(hi - 6 - w / 2, W / 2));
    this.picker.style.setProperty('--n', String(n)); this.picker.style.setProperty('--w', `${t}px`); this.picker.style.setProperty('--x', `${Math.round(x)}px`);
  }

  private setPicked(id: Item): void {
    this.picked = id;
    for (const [k, b] of this.chips) b.classList.toggle('sel', k === id);
  }
}

function cardHtml(c: LoadoutCard): string {
  const shield = c.shield >= 50 ? 'Heavy shield' : c.shield > 0 ? 'Light shield' : 'No shield';
  return `<em>${c.name}</em><i class="m-ico ico-${ITEM_OF_GUN[c.gun]}"></i><b>${GUN_NAMES[c.gun]}</b><small>${GUN_KINDS[c.gun]}</small>` +
    `<span class="mu-card-gear"><span>${shield}</span><span>${c.smokes ? `${c.smokes} smoke${c.smokes > 1 ? 's' : ''}` : 'No smokes'}</span></span>`;
}
