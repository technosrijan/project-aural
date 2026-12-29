import { sideSize } from './sides';
import { showing } from '../ui/screen';
import qrcode from 'qrcode-generator';
import type { Sim } from '../sim/sim';
import { MODE_INFO, modeInfo, type ModeId } from '../sim/modes';
import { NetController, type Held, type HostStartConfig, type LobbyState } from './controller';
import { cleanCode } from './signal';
import { netLog } from './netLog';
import type { JoinStep } from './room';
import type { MatchKind } from '../sim/match';
import { MAP_LIST } from '../sim/mapList';

/**
 * Play with friends: host a room (a code and a QR to scan) or join one by code,
 * then a lobby with everyone in it, the mode, sides and bots. The host starts.
 * This file loads only when someone opens Play with friends.
 */

export interface FriendsDeps {
  sim: Sim;
  mapId: string;
  mapName: string;
  sfx(k: 'tap' | 'select' | 'confirm' | 'whoosh'): void;
  /** host: set up the match on this phone */
  hostStart(cfg: HostStartConfig): void;
  /** guest: the host's match began here */
  guestStart(kind: MatchKind): void;
  /** the match on this phone ended because the room ended or the host left */
  matchGone(why: string): void;
  stall(on: boolean): void;
  /** host: a bot took over for a friend who dropped out, or they're back */
  standIn(name: string, bot: boolean): void;
  /** main keeps the controller for its frame hooks */
  setNet(n: NetController | null): void;
  /** show the lobby; the room stays open unless a match is on */
  toMenu(): void;
  /** the room changed: who is in it, or nobody any more (null) */
  party(n: NetController | null): void;
  /** the agent you play */
  agent(): number;
  /** the gun your agent holds in the lobby, and its finish */
  held(): Held;
}

/** the last match's connection report, or null */
export const connectionReport = (): object | null => netLog.report();

const NAME_KEY = 'aural.name';
export function savedName(): string {
  try { const n = localStorage.getItem(NAME_KEY); if (n) return n; } catch { /* private mode */ }
  return 'Player ' + (10 + Math.floor(Math.random() * 90));
}

const css = `
.fr { position: fixed; inset: 0; z-index: 60; background: rgba(6, 9, 14, 0.94); color: var(--text, #eef2f7); font: 13px/1.35 var(--display);
  padding: calc(var(--sa-t) + 12px) calc(var(--sa-r) + 18px) calc(var(--sa-b) + 10px) calc(var(--sa-l) + 22px);
  display: flex; flex-direction: column; gap: 10px; overflow: auto; -webkit-overflow-scrolling: touch; }
.fr * { box-sizing: border-box; }
.fr-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.fr-top h2 { margin: 0; font: 700 18px/1 var(--display, system-ui); letter-spacing: 0.0638em; text-transform: uppercase; }
.fr-top small { color: var(--ally, #3fe0c8); font: 600 10.5px/1 var(--display, system-ui); letter-spacing: 0.0686em; text-transform: uppercase; display: block; margin-top: 4px; }
.fr button { font: 600 12px/1 var(--display, system-ui); letter-spacing: 0.0518em; text-transform: uppercase; color: var(--text, #eef2f7);
  background: rgba(255, 255, 255, 0.06); border: 1px solid var(--line, rgba(214,232,255,0.14)); padding: 10px 14px; clip-path: var(--cut-s, none); }
.fr button:active { transform: scale(0.97); }
.fr button.go { background: var(--gold, #ffc94a); color: #1a1305; border-color: var(--gold, #ffc94a); font-size: 14px; padding: 13px 22px; }
.fr button.on { background: rgba(255, 201, 74, 0.22); border-color: rgba(255, 201, 74, 0.6); color: var(--gold, #ffc94a); }
.fr-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; flex: none; align-items: start; }
.fr-card { background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line, rgba(214,232,255,0.14)); padding: 12px 14px; clip-path: var(--cut, none); }
.fr-label { font: 600 10.5px/1 var(--display, system-ui); letter-spacing: 0.071em; text-transform: uppercase; color: var(--faint, #5d6878); margin: 0 0 8px; }
.fr-code { font: 700 40px/1 var(--display, ui-monospace); letter-spacing: 0.071em; color: var(--gold, #ffc94a); }
.fr-qr { width: 112px; height: 112px; background: #fff; padding: 6px; flex: none; }
.fr-qr svg { width: 100%; height: 100%; display: block; }
.fr-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.fr-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.fr-chips button { padding: 8px 10px; font-size: 11px; }
.fr input { font: 700 22px/1 var(--display, ui-monospace); letter-spacing: 0.0734em; width: 7em; padding: 9px 10px; text-transform: uppercase; color: #fff;
  background: rgba(0, 0, 0, 0.35); border: 1px solid var(--line-hi, rgba(214,232,255,0.32)); }
.fr input.name { font: 600 15px/1 var(--display); letter-spacing: 0; text-transform: none; width: 11em; }
.fr-status { color: var(--mute, #8f9bad); font-size: 12px; }
.fr-status.ok { color: var(--ally, #3fe0c8); }
.fr-sides { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.fr-side h4 { margin: 0 0 6px; font: 700 11px/1 var(--display, system-ui); letter-spacing: 0.059em; text-transform: uppercase; }
.fr-side.a h4 { color: var(--ally, #3fe0c8); } .fr-side.b h4 { color: var(--enemy, #ff4d5a); }
.fr-p { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 7px 8px; margin-bottom: 4px; background: rgba(255, 255, 255, 0.05); font-weight: 600; }
.fr-p.bot { color: var(--faint, #5d6878); font-weight: 500; background: rgba(255, 255, 255, 0.02); }
.fr-p.me { outline: 1px solid rgba(255, 201, 74, 0.5); }
.fr-p button { padding: 5px 7px; font-size: 9.5px; }
.fr-big { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; text-align: left; padding: 16px 18px !important; width: 100%; }
.fr-big b { font: 700 17px/1.1 var(--display, system-ui); letter-spacing: 0.047em; }
.fr-big small { text-transform: none; letter-spacing: 0; font: 500 12px/1.3 var(--display); color: var(--mute, #8f9bad); }
.fr-big.go small { color: rgba(26, 19, 5, 0.82); }
.fr-ask { z-index: 70; background: rgba(6, 9, 14, 0.72); align-items: center; justify-content: center; }
.fr-ask .fr-card { width: min(420px, 100%); background: rgba(16, 22, 32, 0.98); padding: 18px 20px; }
.fr-ask h3 { margin: 0 0 6px; font: 700 17px/1.15 var(--display, system-ui); }
.fr-ask p { margin: 0 0 16px; color: var(--mute, #8f9bad); }
.fr-ask .fr-row { justify-content: flex-end; }
.fr-way h3 { margin: 0 0 6px; font: 700 20px/1.15 var(--display, system-ui); }
.fr-way h3::before { content: ''; display: inline-block; width: 9px; height: 9px; margin: 0 10px 2px 0; border-radius: 50%; background: var(--gold, #ffc94a); animation: fr-way 1.1s ease-in-out infinite; }
.fr-way.bad h3::before { background: var(--enemy, #ff4d5a); animation: none; }
.fr-way p { margin: 0 0 14px; max-width: 56ch; color: var(--mute, #8f9bad); }
@keyframes fr-way { 50% { opacity: 0.25; } }
.fr-door { margin: 0 0 6px; padding: 8px 10px; background: rgba(255, 201, 74, 0.1); }
.fr-door.bad { background: rgba(255, 77, 90, 0.13); }
.fr-door small { display: block; margin-top: 3px; color: var(--mute, #8f9bad); font-size: 11.5px; }
.fr-door button { margin-top: 8px; padding: 6px 9px; font-size: 10px; }
.fr-note { color: var(--mute, #8f9bad); font-size: 11.5px; margin: 6px 0 0; }
@media (max-height: 380px) { .fr-code { font-size: 32px; } .fr-qr { width: 92px; height: 92px; } }
`;

/** how long a guest waits for a host who has gone quiet before being asked, and how long before the next time */
const HOST_GONE_MS = 20000, ASK_AGAIN_MS = 30000;

const TRY_WIFI = 'Put both phones on the same Wi-Fi, or turn on one phone\'s hotspot and join it with the other.';
/** each stage of the way in, said plainly: what is happening, and what helps when it isn't working */
const WAY: Record<Exclude<JoinStep, 'linked'>, { title: (code: string) => string; text: string; bad?: boolean }> = {
  servers: { title: () => 'Getting online…', text: 'Reaching the servers that help phones find each other.' },
  noservers: { title: () => 'Can\'t get online', text: 'Aural can\'t reach the servers that help phones find each other. Check this phone\'s internet, or switch between Wi-Fi and mobile data. Still trying.', bad: true },
  searching: { title: (c) => `Looking for room ${c}…`, text: 'Calling the host\'s phone.' },
  nobody: { title: (c) => `Nobody answers in room ${c}`, text: 'Check the code with the host. Their phone needs Aural open and in front, with the room still up. Still trying.', bad: true },
  linking: { title: () => 'Found the room. Connecting…', text: 'Making a direct link to the host\'s phone. This can take up to 20 seconds.' },
  noanswer: { title: () => 'The host\'s phone isn\'t answering', text: 'The room is there, but nothing came back from it. Ask the host to keep Aural open and in front. Still trying.', bad: true },
  blocked: { title: () => 'Couldn\'t connect your phones', text: `They found each other, but one of the networks won't let them link up directly. That's common on mobile data. ${TRY_WIFI} Still trying.`, bad: true },
  version: { title: () => 'The host has another version', text: 'On both phones, close Aural and open it again while online, so both get the newest one.', bad: true },
};

export class FriendsScreen {
  private asking: HTMLDivElement | null = null;
  private goneTimer: ReturnType<typeof setTimeout> | null = null;
  private el: HTMLDivElement;
  private net: NetController | null = null;
  private status = '';
  private statusOk = false;
  private stateNow: LobbyState | null = null;
  private name = savedName();

  constructor(private d: FriendsDeps) {
    if (!document.getElementById('fr-css')) {
      const st = document.createElement('style'); st.id = 'fr-css'; st.textContent = css; document.head.appendChild(st);
    }
    this.el = document.createElement('div');
    this.el.className = 'fr';
    this.el.addEventListener('click', (e) => this.onClick(e));
  }

  get controller(): NetController | null { return this.net; }

  /** Show the screen: the lobby if you're in a room, else host or join. */
  show(joinCode?: string): void {
    if (!this.el.isConnected) document.body.appendChild(this.el);
    this.el.style.display = '';
    showing('friends', true);
    if (joinCode && !this.net) { void this.join(joinCode); return; }
    this.render();
  }

  hide(): void { this.el.style.display = 'none'; showing('friends', false); }
  get showing(): boolean { return this.el.isConnected && this.el.style.display !== 'none'; }

  private hooks() {
    return {
      mapId: this.d.mapId,
      hostStart: (cfg: HostStartConfig) => { this.hide(); this.d.hostStart(cfg); },
      onStart: (kind: MatchKind) => { this.hostGone(false); this.hide(); this.d.guestStart(kind); },
      onLeave: (why: string) => { this.hostGone(false); if (this.net) this.d.party(this.net); this.d.matchGone(why); this.status = why; this.show(); },
      onStall: (on: boolean) => { this.hostGone(on); this.d.stall(on); },
      onWay: () => { if (this.net) this.d.party(this.net); if (this.showing) this.render(); },
      onStandIn: (name: string, bot: boolean) => this.d.standIn(name, bot),
      onLobby: (s: LobbyState) => { this.stateNow = s; if (this.net) this.d.party(this.net); if (this.showing) this.render(); },
      switchMap: (map: string, code: string) => {
        this.status = 'The host is on another map: switching…'; this.render();
        const u = new URL(location.href);
        u.searchParams.set('map', map); u.searchParams.set('join', code);
        setTimeout(() => location.replace(u.toString()), 400);
      },
      onStatus: (text: string, ok: boolean) => { this.status = text; this.statusOk = ok; if (this.net) this.d.party(this.net); const s = this.el.querySelector('.fr-status'); if (s) { s.textContent = text; s.classList.toggle('ok', ok); } },
    };
  }

  private async host(): Promise<void> {
    this.status = 'Opening a room…'; this.render();
    this.net = await NetController.host(this.d.sim, this.hooks(), this.name, this.d.agent(), this.d.held());
    this.d.setNet(this.net); this.d.party(this.net);
    this.render();
  }

  private async join(code: string): Promise<void> {
    code = cleanCode(code);
    if (code.length !== 4) return;
    this.status = `Joining ${code}…`; this.render();
    this.net = await NetController.join(this.d.sim, this.hooks(), this.name, code, this.d.agent(), this.d.held());
    this.d.setNet(this.net); this.d.party(this.net);
    const u = new URL(location.href);
    if (u.searchParams.has('join')) { u.searchParams.delete('join'); history.replaceState(null, '', u.toString()); }
    this.render();
  }

  /** A short question over whatever is up: a line, a word on what it means, and two answers. */
  private ask(title: string, text: string, no: string, yes: string, then: (yes: boolean) => void): void {
    this.unask();
    const el = this.asking = document.createElement('div');
    el.className = 'fr fr-ask';
    el.innerHTML = `<div class="fr-card" role="alertdialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="fr-row"><button data-q="yes">${yes}</button><button class="go" data-q="no">${no}</button></div></div>`;
    el.addEventListener('click', (e) => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('[data-q]')?.dataset.q;
      if (!q) return;
      e.preventDefault(); e.stopPropagation();
      this.d.sfx('tap'); this.unask(); then(q === 'yes');
    });
    document.body.appendChild(el);
  }
  private unask(): void { this.asking?.remove(); this.asking = null; }

  /** guest: the host went quiet, or is back. Quiet for long: wait on, or leave? */
  private hostGone(gone: boolean): void {
    if (!gone) { if (this.goneTimer) { clearTimeout(this.goneTimer); this.goneTimer = null; this.unask(); } return; }
    if (this.goneTimer) return;
    const later = (ms: number) => {
      this.goneTimer = setTimeout(() => this.ask('The host is gone', 'Their phone hasn\'t answered for a while. The match goes on if they come back.', 'Keep waiting', 'Leave match', (leave) => {
        if (!leave) { later(ASK_AGAIN_MS); return; }
        this.goneTimer = null;
        this.hide(); this.d.toMenu();
      }), ms);
    };
    later(HOST_GONE_MS);
  }

  leave(): void {
    this.hostGone(false); this.unask();
    this.net?.leave();
    this.net = null; this.stateNow = null; this.status = '';
    this.d.setNet(null); this.d.party(null);
  }

  private render(): void {
    if (!this.net) { this.renderStart(); return; }
    if (!this.net.admitted && !this.net.inMatch) { this.renderWay(); return; }
    this.renderLobby();
  }

  private top(sub: string, start = ''): string {
    return `<header class="fr-top"><div><h2>Play with friends</h2><small>${sub}</small></div>
      <div class="fr-row">${start}${this.net ? '<button data-a="leave">Leave room</button>' : ''}<button data-a="menu">Back to lobby</button></div></header>`;
  }

  private renderStart(): void {
    this.el.innerHTML = this.top('Phones together, over Wi-Fi or the internet') + `
      <div class="fr-cols">
        <div class="fr-card">
          <div class="fr-label">Your name</div>
          <input class="name" maxlength="16" value="${esc(this.name)}" autocomplete="off" spellcheck="false">
          <div style="height:12px"></div>
          <button class="fr-big go" data-a="host"><b>Host a match</b><small>Get a code your friends join with. Your phone runs the match.</small></button>
        </div>
        <div class="fr-card">
          <div class="fr-label">Join a friend</div>
          <div class="fr-row"><input class="code" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="go" data-a="join">Join</button></div>
          <p class="fr-note">Ask the host for the four-letter code on their screen, or scan their QR code with the iPhone camera.</p>
          <p class="fr-note">Phones find each other through the internet in a few seconds; the match itself runs phone to phone, fastest on the same Wi-Fi.</p>
        </div>
      </div>
      <div class="fr-status${this.statusOk ? ' ok' : ''}">${esc(this.status)}</div>`;
    const nameIn = this.el.querySelector('input.name') as HTMLInputElement;
    nameIn.addEventListener('input', () => {
      this.name = nameIn.value.trim().slice(0, 16) || 'Player';
      try { localStorage.setItem(NAME_KEY, this.name); } catch { /* private mode */ }
    });
    const codeIn = this.el.querySelector('input.code') as HTMLInputElement;
    codeIn.addEventListener('input', () => { codeIn.value = cleanCode(codeIn.value); });
    codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') void this.join(codeIn.value); });
  }

  /** A guest who isn't in yet: how far it has got, and what helps. Nothing of the lobby, as nothing about it is known. */
  private renderWay(): void {
    const n = this.net!, step = n.step, w = WAY[step === 'linked' ? 'linking' : step];
    this.el.innerHTML = this.top(`Room ${esc(n.code)}`) + `
      <div class="fr-card fr-way${w.bad ? ' bad' : ''}" data-step="${step}" role="status"><h3>${esc(w.title(n.code))}</h3><p>${esc(w.text)}</p>
        <div class="fr-row"><button data-a="code">${step === 'nobody' ? 'Change the code' : 'Another code'}</button>${w.bad ? '<button data-a="details">Copy details</button>' : ''}</div></div>`;
  }

  /** host: whoever has the code and isn't in yet */
  private door(): string {
    return this.net!.atDoor.map((d) => {
      const name = esc(d.name);
      if (d.state === 'linking') return `<div class="fr-door"><b>${name}</b> is connecting…</div>`;
      if (d.state === 'version') return `<div class="fr-door bad"><b>${name}</b> has another version of Aural<small>On both phones, close Aural and open it again while online.</small></div>`;
      return `<div class="fr-door bad"><b>${name}</b> can't connect<small>One of your networks won't let the phones link up directly. ${TRY_WIFI}</small><button data-a="details">Copy details</button></div>`;
    }).join('');
  }

  private renderLobby(): void {
    const n = this.net!, s = this.stateNow ?? n.state, host = n.role === 'host';
    const info = modeInfo(s.kind) ?? MODE_INFO[0];
    const ffa = s.kind === 'ffa' || s.kind === 'ladder';
    const joinUrl = new URL(location.href);
    joinUrl.search = ''; joinUrl.hash = '';
    joinUrl.searchParams.set('map', s.map); joinUrl.searchParams.set('join', s.code);
    const qr = qrcode(0, 'M');
    qr.addData(joinUrl.toString());
    qr.make();
    const svg = qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
    const me = n.myId;
    const row = (p: { id: string; name: string; squad: number }) => {
      const mine = p.id === me;
      const can = !ffa && !s.playing && p.id !== 'host' && (host || mine);
      return `<div class="fr-p${mine ? ' me' : ''}"><span>${esc(p.name)}${p.id === 'host' ? ' · host' : ''}</span>${can ? `<button data-a="side" data-id="${p.id}">Switch</button>` : ''}</div>`;
    };
    const size = ffa ? 8 : sideSize(s.size, s.players.filter((p) => !p.squad).length, s.players.filter((p) => p.squad).length, s.kind);
    const bots = (have: number, slots: number) => (s.fill ? Array.from({ length: Math.max(0, slots - have) }, () => '<div class="fr-p bot"><span>Bot</span></div>').join('') : '');
    let sides: string;
    if (ffa) {
      sides = `<div class="fr-side a"><h4>Everyone</h4>${s.players.map(row).join('')}${bots(s.players.length, size)}</div>`;
    } else {
      const a = s.players.filter((p) => p.squad === 0), b = s.players.filter((p) => p.squad === 1);
      sides = `<div class="fr-sides"><div class="fr-side a"><h4>Host's team</h4>${a.map(row).join('')}${bots(a.length, size)}</div>` +
        `<div class="fr-side b"><h4>Other team</h4>${b.map(row).join('')}${bots(b.length, size)}</div></div>`;
    }
    const chip = (a: string, v: string | number, label: string, on: boolean) => `<button data-a="${a}" data-v="${v}" class="${on ? 'on' : ''}"${host ? '' : ' disabled'}>${label}</button>`;
    const settings = `
      <div class="fr-label">Mode</div>
      <div class="fr-chips">${MODE_INFO.map((m) => chip('mode', m.id, m.name, m.id === s.kind)).join('')}</div>
      ${info.sizes.length ? `<div class="fr-label">Players a side</div><div class="fr-chips">${info.sizes.map((k) => chip('size', k, `${k} v ${k}`, k === size)).join('')}</div>` : ''}
      ${info.lengths ? `<div class="fr-label">Length</div><div class="fr-chips">${chip('length', 'quick', 'Quick', s.length === 'quick')}${chip('length', 'full', 'Full', s.length === 'full')}</div>` : ''}
      <div class="fr-label">Bots</div>
      <div class="fr-chips">${chip('fill', 1, 'Fill empty places', s.fill)}${chip('fill', 0, 'No bots', !s.fill)}
        ${s.fill ? ['easy', 'normal', 'hard'].map((k) => chip('diff', k, k, s.difficulty === k)).join('') : ''}</div>`;
    const startBtn = host ? `<button class="go" data-a="start">${s.playing ? 'Restart match' : 'Start match'}</button>` : '';
    this.el.innerHTML = this.top(`${info.name} · ${esc(this.mapLabel(s.map))}`, startBtn) + `
      <div class="fr-cols">
        <div class="fr-card">
          <div class="fr-row" style="align-items:flex-start;gap:14px">
            <div><div class="fr-label">Room code</div><div class="fr-code">${s.code}</div>
              <p class="fr-note">${host ? 'Friends tap Play with friends, then Join, and type this.' : 'You are in. The host starts the match.'}</p></div>
            ${host ? `<div class="fr-qr">${svg}</div>` : ''}
          </div>
          <div style="height:8px"></div>${host ? this.door() : ''}${sides}
          ${s.playing ? `<p class="fr-note">${host ? 'A match is on.' : 'A match is on: you join the next one.'}</p>` : ''}
        </div>
        <div class="fr-card">${settings}
          <div class="fr-row" style="margin-top:6px">${host
            ? (s.playing ? '<button data-a="stop">End the match for everyone</button>' : '')
            : '<span class="fr-note">Waiting for the host to start…</span>'}</div>
          <p class="fr-note">Map: ${esc(this.mapLabel(s.map))}${host ? ' · pick another map in the lobby before hosting' : ''}</p>
        </div>
      </div>
      <div class="fr-status${this.statusOk ? ' ok' : ''}">${esc(this.status)}</div>`;
  }

  private mapLabel(id: string): string { return id === this.d.mapId ? this.d.mapName : MAP_LIST.find((m) => m.id === id)?.name ?? id; }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    e.preventDefault();
    const a = b.dataset.a, v = b.dataset.v ?? '';
    this.d.sfx(a === 'start' || a === 'host' || a === 'join' ? 'confirm' : 'tap');
    const n = this.net;
    if (a === 'code') { const c = n?.code ?? ''; this.leave(); this.render(); const i = this.el.querySelector('input.code') as HTMLInputElement; i.value = c; i.focus(); return; }
    if (a === 'details') {
      const text = JSON.stringify({ ...n?.report(), build: __BUILD_ID__, on: (navigator as { connection?: { type?: string } }).connection?.type, userAgent: navigator.userAgent });
      void navigator.clipboard?.writeText(text).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Couldn\'t copy'; });
      return;
    }
    if (a === 'menu' || a === 'leave') {
      const go = () => { if (a === 'menu') { this.hide(); this.d.toMenu(); } else { this.leave(); this.render(); } };
      // the match runs on this phone: leaving ends it for the friends in it too
      if (n?.wouldEnd) this.ask('End the match for everyone?', 'Your phone runs this match, so it ends for your friends too.', 'Keep playing', 'End match', (end) => { if (end) go(); else this.hide(); });
      else go();
      return;
    }
    if ((a === 'host' || a === 'join') && navigator.onLine === false) {
      this.status = 'No internet. A match with friends needs it; against bots you can play without.'; this.statusOk = false;
      this.render(); this.el.querySelector('.fr-status')!.scrollIntoView({ block: 'nearest' }); return;
    }
    if (a === 'host') { void this.host(); return; }
    if (a === 'join') { void this.join((this.el.querySelector('input.code') as HTMLInputElement).value); return; }
    if (!n) return;
    if (a === 'side') n.switchSide(b.dataset.id!);
    else if (a === 'mode') n.set({ kind: v as ModeId });
    else if (a === 'size') n.set({ size: Number(v) });
    else if (a === 'length') n.set({ length: v as 'quick' | 'full' });
    else if (a === 'fill') n.set({ fill: v === '1' });
    else if (a === 'diff') n.set({ difficulty: v as 'easy' | 'normal' | 'hard' });
    else if (a === 'start') n.start();
    else if (a === 'stop') n.stopMatch();
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
