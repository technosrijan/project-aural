import { ITEMS, Item, MAX_SMOKES, Phase, SHIELD_OF, isGunItem, type Match } from '../sim/match';
import { mvp, scoreTables, type ScoreRow } from '../ui/scoreboard';

export interface ShopState {
  credits: number;
  /** shop item of the primary gun you carry, Item.None if none */
  primary: Item;
  shield: number;
  smokes: number;
  /** items bought this buy phase (can be sold back), by Item */
  bought: Uint8Array;
}

/** What the round bar shows: built by main from the match each frame. */
export interface RoundView {
  /** left and right numbers (rounds, team kills, or your kills and the leader's) */
  sA: number; sB: number;
  /** alive and total on your side and theirs; totalA 0 hides the pips */
  aliveA: number; totalA: number; aliveB: number; totalB: number;
  /** under the clock */
  label: string;
  /** objective line (charge), '' for none */
  obj: string;
  /** charge planted: the clock turns red and counts the fuse */
  planted: boolean;
}

/**
 * Match HUD: the round bar (score, clock, who's alive), round banners, money and
 * the shop, the smoke hint, the smoke veil, and the end-of-match screen. Plain DOM
 * written only when a value changes.
 */
export class MatchHud {
  /** called with a buy code (Item, Item | SELL, or READY) */
  onBuy: (code: number) => void = () => {};
  onPlayAgain: () => void = () => {};
  onPractice: () => void = () => {};
  onMenu: () => void = () => {};
  /** the score bar was tapped: show the scoreboard */
  onBoard: () => void = () => {};
  /** the shop opened or closed (controls should let go of held touches) */
  onShop: (open: boolean) => void = () => {};
  /** the mode has money and a shop (Strike); off hides the money and the BUY button */
  economy = true;

  private readonly root: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly scoreA: HTMLSpanElement;
  private readonly scoreB: HTMLSpanElement;
  private readonly clock: HTMLSpanElement;
  private readonly phaseLbl: HTMLSpanElement;
  private readonly pipsA: HTMLDivElement;
  private readonly pipsB: HTMLDivElement;
  private readonly banner: HTMLDivElement;
  private readonly bannerTitle: HTMLDivElement;
  private readonly bannerSub: HTMLDivElement;
  private readonly money: HTMLDivElement;
  private readonly moneyNum: HTMLSpanElement;
  private readonly buyBtn: HTMLButtonElement;
  private readonly shop: HTMLDivElement;
  private readonly shopCredits: HTMLSpanElement;
  private readonly shopClock: HTMLSpanElement;
  private readonly cards = new Map<Item, HTMLButtonElement>();
  private readonly over: HTMLDivElement;
  private readonly board: HTMLDivElement;
  private boardUntil = 0;
  private objUntil = 0;
  private readonly hint: HTMLDivElement;
  private readonly veil: HTMLDivElement;
  private readonly shieldEl: HTMLDivElement;
  private readonly smokeEl: HTMLDivElement;
  private readonly objEl: HTMLDivElement;
  private readonly actBtn: HTMLButtonElement;
  private readonly actLbl: HTMLSpanElement;
  /** the plant/defuse button is held down */
  actHeld = false;
  private actGun = '';
  private actPointer = -1;
  private actMode = -1;
  private actP = -1;
  private obj = '';
  private label = '';
  private planted = false;

  private shown = false;
  private sA = -1; private sB = -1; private clockS = -1; private phase = -1;
  private aliveA = -1; private aliveB = -1; private teamA = -1; private teamB = -1;
  private credits = -1;
  private shopOpen = false;
  private bannerUntil = 0;
  private hintOn = false;
  private veilOp = -1;
  private shieldV = -1;
  private smokeV = -1;
  private shopKey = '';

  constructor() {
    const el = <T extends HTMLElement = HTMLDivElement>(cls: string, parent: HTMLElement, tag = 'div'): T => {
      const e = document.createElement(tag) as T; e.className = cls; parent.appendChild(e); return e;
    };
    this.veil = el('m-veil', document.body);
    this.root = el('match', document.body);
    this.bar = el('m-bar', this.root);
    this.pipsA = el('m-pips a', this.bar);
    this.scoreA = el<HTMLSpanElement>('m-score a', this.bar, 'span');
    const mid = el('m-mid', this.bar);
    this.clock = el<HTMLSpanElement>('m-clock', mid, 'span');
    this.phaseLbl = el<HTMLSpanElement>('m-phase', mid, 'span');
    this.scoreB = el<HTMLSpanElement>('m-score b', this.bar, 'span');
    this.pipsB = el('m-pips b', this.bar);
    this.bar.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.onBoard(); });
    this.board = el('m-board', document.body);
    this.board.addEventListener('pointerdown', (e) => { e.preventDefault(); this.hideBoard(); });

    this.banner = el('m-banner', this.root);
    this.bannerTitle = el('m-banner-title', this.banner);
    this.bannerSub = el('m-banner-sub', this.banner);

    this.money = el('m-money', this.root);
    this.moneyNum = el<HTMLSpanElement>('m-money-num', this.money, 'span');
    this.buyBtn = el<HTMLButtonElement>('m-buy-btn', this.money, 'button');
    this.buyBtn.textContent = 'BUY';
    this.buyBtn.addEventListener('click', (e) => { e.preventDefault(); this.setShop(true); });

    this.shieldEl = el('m-shield', document.body);
    this.smokeEl = el('m-smokes', document.body);

    this.objEl = el('m-obj', this.root);
    // hold to plant or defuse: its own touch, so it works alongside move and look thumbs
    this.actBtn = el<HTMLButtonElement>('m-act', document.body, 'button');
    this.actBtn.innerHTML = '<i class="ring"></i><i class="ico"></i>';
    this.actLbl = el<HTMLSpanElement>('m-act-lbl', this.actBtn, 'span');
    const up = (e: PointerEvent) => { if (e.pointerId === this.actPointer) { this.actPointer = -1; this.actHeld = false; this.actBtn.classList.remove('held'); } };
    this.actBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.actPointer = e.pointerId; this.actHeld = true; this.actBtn.classList.add('held');
    });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);

    this.hint = el('m-hint', this.root);
    this.hint.textContent = 'Fire to throw the smoke · SMOKE again to put it away';

    // shop
    this.shop = el('m-shop', document.body);
    const head = el('m-shop-head', this.shop);
    const title = el<HTMLSpanElement>('m-shop-title', head, 'span');
    title.textContent = 'Armory';
    this.shopClock = el<HTMLSpanElement>('m-shop-clock', head, 'span');
    this.shopCredits = el<HTMLSpanElement>('m-shop-credits', head, 'span');
    const grid = el('m-shop-grid', this.shop);
    for (const it of ITEMS) {
      const b = el<HTMLButtonElement>('m-card', grid, 'button');
      b.dataset.item = String(it.id);
      b.innerHTML = `<i class="m-ico ico-${it.id}"></i><b>${it.name}</b><small>${blurb(it.id)}</small><em>${it.price}</em><u></u>`;
      this.cards.set(it.id, b);
    }
    const foot = el('m-shop-foot', this.shop);
    foot.innerHTML = '<button data-a="close">Close</button><button data-a="ready" class="primary">Ready</button>';
    this.shop.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!t) return;
      e.preventDefault();
      if (t.dataset.a === 'close') this.setShop(false);
      else if (t.dataset.a === 'ready') { this.onBuy(0x7e); this.setShop(false); }
      else if (t.dataset.item) {
        const id = Number(t.dataset.item) as Item;
        // tapping something you bought this round sells it back
        this.onBuy(t.classList.contains('sellable') ? (id | 0x80) : id);
      }
    });

    // end of match
    this.over = el('m-over', document.body);
    this.over.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).dataset.a;
      if (a === 'again') this.onPlayAgain();
      if (a === 'practice') this.onPractice();
      if (a === 'menu') this.onMenu();
    });
  }

  get shopShowing(): boolean { return this.shopOpen; }

  setShop(open: boolean): void {
    if (open === this.shopOpen) return;
    this.shopOpen = open;
    this.shop.classList.toggle('on', open);
    document.body.classList.toggle('shop-open', open);
    this.onShop(open);
  }

  /** Practice mode hides the round bar and money; shield and smokes stay. */
  setMatch(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.root.classList.toggle('on', on);
    document.body.classList.toggle('in-match', on);
    if (!on) { this.setShop(false); this.hideOver(); this.phase = -1; this.setAct(0, 0); }
  }

  /** A big line in the middle of the screen for a moment. */
  showBanner(now: number, title: string, sub: string, kind: string, ms = 2200): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.className = 'm-banner';
    void this.banner.offsetWidth; // restart the entrance
    this.banner.className = 'm-banner on ' + kind;
    this.bannerUntil = now + ms;
  }

  /** outcome: 1 won, 0 lost, -1 draw. scoreLine: big line under the title; extra: a line above the stats. */
  matchOver(outcome: number, scoreLine: string, kills: number, deaths: number, extra = '', rows: ScoreRow[] = [], ffa = false): void {
    this.setShop(false);
    this.setAct(0, 0);
    this.hideBoard();
    const cls = outcome > 0 ? 'won' : outcome < 0 ? 'draw' : 'lost';
    const title = outcome > 0 ? 'Victory' : outcome < 0 ? 'Draw' : 'Defeat';
    const best = mvp(rows);
    const mvpCard = best
      ? `<div class="m-mvp${best.squad === 0 ? '' : ' foe'}"><span class="m-mvp-tag">MVP</span><b>${best.name}</b><small>${best.agent}</small>` +
        `<div class="m-mvp-stats"><span><i>${best.kills}</i>Kills</span><span><i>${best.deaths}</i>Deaths</span></div></div>`
      : '';
    this.over.innerHTML =
      `<div class="m-over-card ${cls}"><div class="m-over-head"><h1>${title}</h1>` +
      `<p class="m-over-score">${scoreLine}</p>${extra ? `<p class="m-over-extra">${extra}</p>` : ''}<p class="m-over-you">You · ${kills} kills · ${deaths} deaths</p></div>` +
      `<div class="m-over-body">${mvpCard}${rows.length ? scoreTables(rows, ffa) : ''}</div>` +
      '<div class="m-over-btns"><button data-a="menu">Menu</button><button data-a="practice">Practice</button><button data-a="again" class="primary">Play again</button></div></div>';
    document.body.classList.add('over-open');
    this.over.classList.add('on');
  }

  /** The scoreboard over the match for a few seconds (tap it to close). */
  showBoard(now: number, rows: ScoreRow[], ffa: boolean, title: string): void {
    this.board.innerHTML = `<div class="m-board-card"><div class="m-board-head">${title}</div>${scoreTables(rows, ffa)}<small>Tap to close</small></div>`;
    this.board.classList.add('on');
    this.boardUntil = now + 5000;
  }

  hideBoard(): void { this.board.classList.remove('on'); this.boardUntil = 0; }

  hideOver(): void { this.over.classList.remove('on'); document.body.classList.remove('over-open'); }

  /** The act button: 0 hidden, 1 plant, 2 defuse (held), 3 pick up the gun named by `gun` (a tap); progress 0..1 fills its ring. */
  setAct(mode: number, progress: number, gun = ''): void {
    if (mode !== this.actMode || (mode === 3 && gun !== this.actGun)) {
      this.actMode = mode; this.actGun = gun;
      this.actBtn.className = 'm-act' + (mode ? ' show' : '') + (mode === 2 ? ' defuse' : '') + (mode === 3 ? ' pick' : '') + (this.actHeld ? ' held' : '');
      this.actLbl.textContent = mode === 1 ? 'HOLD · PLANT' : mode === 2 ? 'HOLD · DEFUSE' : mode === 3 ? `TAP · TAKE ${gun.toUpperCase()}` : '';
      if (!mode) { this.actHeld = false; this.actPointer = -1; }
    }
    const q = Math.round(progress * 60) / 60;
    if (q !== this.actP) { this.actP = q; this.actBtn.style.setProperty('--p', String(q)); }
  }

  /** Per frame. */
  update(now: number, m: Match | null, tick: number, v: RoundView, shop: ShopState): void {
    if (this.bannerUntil && now > this.bannerUntil) { this.bannerUntil = 0; this.banner.className = 'm-banner'; }
    if (this.boardUntil && now > this.boardUntil) this.hideBoard();
    if (shop.shield !== this.shieldV) {
      this.shieldV = shop.shield;
      this.shieldEl.textContent = shop.shield > 0 ? `◈ ${shop.shield}` : '';
      this.shieldEl.classList.toggle('on', shop.shield > 0);
    }
    if (shop.smokes !== this.smokeV) {
      this.smokeV = shop.smokes;
      this.smokeEl.textContent = '● '.repeat(shop.smokes).trim() + '○ '.repeat(Math.max(0, MAX_SMOKES - shop.smokes)).trimEnd();
    }
    if (!m) return;
    if (v.sA !== this.sA) { this.sA = v.sA; this.scoreA.textContent = String(this.sA); }
    if (v.sB !== this.sB) { this.sB = v.sB; this.scoreB.textContent = String(this.sB); }
    if (v.obj !== this.obj) { this.obj = v.obj; this.objEl.textContent = v.obj; this.objEl.classList.toggle('on', v.obj !== ''); this.objUntil = now + 5000; }
    if (this.objUntil && now > this.objUntil) { this.objUntil = 0; this.objEl.classList.remove('on'); }
    if (v.planted !== this.planted) { this.planted = v.planted; this.clock.classList.toggle('planted', v.planted); this.clockS = -9; }
    const left = Math.max(0, Math.ceil((m.phaseEnd - tick) / 60));
    const showClock = m.phase === Phase.Buy || m.phase === Phase.Live ? left : -2;
    if (showClock !== this.clockS) {
      this.clockS = showClock;
      this.clock.textContent = showClock < 0 ? '' : `${Math.floor(showClock / 60)}:${String(showClock % 60).padStart(2, '0')}`;
      this.clock.classList.toggle('low', m.phase === Phase.Live && showClock <= 10 && !v.planted);
      this.shopClock.textContent = m.phase === Phase.Buy ? `Round starts in ${showClock}` : '';
    }
    if (v.label !== this.label) { this.label = v.label; this.phaseLbl.textContent = v.label; }
    if (m.phase !== this.phase) {
      this.phase = m.phase;
      this.money.classList.toggle('on', m.phase === Phase.Buy && this.economy);
      if (m.phase !== Phase.Buy) this.setShop(false);
    }
    if (v.aliveA !== this.aliveA || v.aliveB !== this.aliveB || v.totalA !== this.teamA || v.totalB !== this.teamB) {
      this.aliveA = v.aliveA; this.aliveB = v.aliveB; this.teamA = v.totalA; this.teamB = v.totalB;
      this.pipsA.innerHTML = pips(v.totalA, v.aliveA);
      this.pipsB.innerHTML = pips(v.totalB, v.aliveB);
    }
    if (shop.credits !== this.credits) {
      this.credits = shop.credits;
      this.moneyNum.textContent = `¤ ${shop.credits}`;
      this.shopCredits.textContent = `¤ ${shop.credits}`;
    }
    if (this.shopOpen) {
      const key = `${shop.credits}|${shop.primary}|${shop.shield}|${shop.smokes}|${shop.bought.join('')}`;
      if (key !== this.shopKey) {
        this.shopKey = key;
        for (const it of ITEMS) {
          const b = this.cards.get(it.id)!;
          const sellable = shop.bought[it.id] > 0;
          const owned = isGunItem(it.id) ? shop.primary === it.id
            : it.id === Item.Smoke ? shop.smokes >= MAX_SMOKES
              : shop.shield >= SHIELD_OF[it.id];
          b.classList.toggle('sellable', sellable);
          b.classList.toggle('owned', owned && !sellable);
          b.classList.toggle('poor', !owned && !sellable && shop.credits < it.price);
          b.querySelector('u')!.textContent = sellable ? 'Tap to sell' : owned ? 'Owned'
            : it.id === Item.Smoke ? `${shop.smokes}/${MAX_SMOKES}` : '';
        }
      }
    }
  }

  /** The smoke is ready to throw. */
  smokeHint(on: boolean): void {
    if (on === this.hintOn) return;
    this.hintOn = on;
    this.hint.classList.toggle('on', on);
  }

  /** 0..1: how deep in a smoke the camera is. */
  smokeVeil(v: number): void {
    const q = Math.round(v * 40) / 40;
    if (q === this.veilOp) return;
    this.veilOp = q;
    this.veil.style.opacity = String(q);
  }
}

function pips(total: number, alive: number): string {
  let s = '';
  for (let i = 0; i < total; i++) s += `<i class="${i < alive ? 'up' : ''}"></i>`;
  return s;
}

function blurb(id: Item): string {
  switch (id) {
    case Item.Rifle: return 'Rifle · full auto · 25 rounds';
    case Item.Smg: return 'SMG · fast fire · 30 rounds';
    case Item.Shotgun: return 'Shotgun · pump · close range';
    case Item.Sniper: return 'Sniper · scoped · 150 damage';
    case Item.LightShield: return '+25 armor';
    case Item.HeavyShield: return '+50 armor';
    case Item.Smoke: return 'Blocks sight 15 s';
    default: return '';
  }
}
