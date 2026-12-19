import './modes.css';
import { Item, itemDef } from '../sim/match';

/** the guns you can come back with in the deathmatch modes, in menu order */
const DM_GUNS: readonly Item[] = [Item.Rifle, Item.Smg, Item.Shotgun, Item.Sniper];
const KIND: Partial<Record<Item, string>> = { [Item.Rifle]: 'Rifle', [Item.Smg]: 'SMG', [Item.Shotgun]: 'Shotgun', [Item.Sniper]: 'Sniper' };

/**
 * Screens that belong to one mode rather than to every match. For now: the gun
 * picker on the death screen in Team Deathmatch and Deathmatch. Picks go out as buy
 * commands, so they reach the sim on the next tick like a shop buy.
 */
export class ModeUi {
  /** a buy code for the sim */
  onPick: (code: number) => void = () => {};
  private readonly picker: HTMLDivElement;
  private readonly chips = new Map<Item, HTMLButtonElement>();
  private pickerOn = false;
  private picked: Item = Item.None;

  constructor() {
    this.picker = document.createElement('div');
    this.picker.className = 'mu-pick';
    this.picker.innerHTML = '<div class="mu-pick-title">Next life</div><div class="mu-pick-row"></div>';
    const row = this.picker.querySelector('.mu-pick-row') as HTMLDivElement;
    for (const id of DM_GUNS) {
      const b = document.createElement('button');
      b.className = 'mu-gun';
      b.dataset.item = String(id);
      b.innerHTML = `<i class="m-ico ico-${id}"></i><b>${itemDef(id).name}</b><small>${KIND[id] ?? ''}</small>`;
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
  }

  /** Per frame. show: you're dead in a deathmatch mode. current: the shop item of the gun you'll come back with. */
  deathPicker(show: boolean, current: Item): void {
    if (show !== this.pickerOn) {
      this.pickerOn = show;
      this.picker.classList.toggle('on', show);
    }
    if (show && current !== this.picked) this.setPicked(current);
  }

  private setPicked(id: Item): void {
    this.picked = id;
    for (const [k, b] of this.chips) b.classList.toggle('on', k === id);
  }
}
