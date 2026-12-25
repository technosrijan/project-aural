import { BACKED, gather, readSave, restore, saveFile, sumUp, unpack, type Save, type Summary } from '../platform/save';
import { levelOf, rankOf } from './profile';

/** Backing progress up to a file and restoring it (platform/save.ts): Settings, Save data, and a new install's first screen. */
const safe = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const standalone = () => (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

const stat = (label: string, v: string | number) => `<span><small>${label}</small><b>${v}</b></span>`;

/** The career in a save: name, level and rank with the bar, then the figures and the last line. */
export function careerCard(s: Summary, lastLabel: string, last: string): string {
  const l = levelOf(s.xp);
  return `<div class="sv-who"><i class="sv-lvl"><u>${l.level}</u></i><div><b>${safe(s.name) || 'Player'}</b><small>${rankOf(l.level)} · ${s.xp.toLocaleString('en-US')} XP</small>` +
    `<div class="sv-xp"><i style="transform:scaleX(${l.frac.toFixed(3)})"></i></div></div></div>` +
    `<div class="sv-stats">${stat('Matches', s.matches)}${stat('Wins', s.wins)}${stat('Kills', s.kills)}${stat(lastLabel, last)}</div>`;
}

/** this phone's own card */
export function hereCard(): string { const s = sumUp(gather(localStorage)); return careerCard(s, 'Last match', s.last ? day(s.last) : 'None yet'); }

export function lastBackup(): string {
  let at = 0;
  try { at = Number(localStorage.getItem(BACKED)); } catch { /* private mode */ }
  return at > 0 ? `Last backup: ${day(at)}, ${clock(at)}` : 'No backup yet';
}

/**
 * Makes the save file and opens the phone's share sheet on it (Save to Files, AirDrop, Mail). Runs inside the tap,
 * which iOS wants for the sheet. Resolves to what happened, for the line beside the button.
 * A download link is only for a browser tab: in a Home Screen app iOS shows the file over the game with no way back.
 */
export async function backUp(): Promise<string> {
  const at = Date.now(), text = saveFile(gather(localStorage), at), d = new Date(at), two = (n: number) => String(n).padStart(2, '0');
  const name = `Aural save ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const kept = () => { try { localStorage.setItem(BACKED, String(at)); } catch { /* private mode */ } return lastBackup(); };
  const files = [new File([text], name + '.json', { type: 'application/json' }), new File([text], name + '.txt', { type: 'text/plain' })];
  const file = files.find((f) => { try { return navigator.canShare?.({ files: [f] }); } catch { return false; } });
  if (file) {
    // files only: with a title or a text iOS adds a second, useless file
    try { await navigator.share({ files: [file] }); return kept(); } catch (e) {
      return (e as Error).name === 'AbortError' ? 'Not saved' : 'This iPhone wouldn’t open the save sheet. Try again.';
    }
  }
  if (standalone()) return 'This phone can’t save files from here.';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(files[0]); a.download = files[0].name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return kept();
}

const FILE_ICON = '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9.5 14.5L12 17l2.5-2.5"/></svg>';

/** The restore screen: this phone's progress beside the save's, and nothing changes until Restore is pressed. */
export function openRestore(sfx: (kind: 'tap' | 'confirm') => void = () => {}): void {
  document.querySelector('.sv')?.remove();
  const m = document.createElement('div');
  m.className = 'sv';
  m.innerHTML = '<div class="sv-box"><header><h2>Restore progress</h2><button class="sv-x" data-a="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button></header>' +
    `<div class="sv-two"><section class="sv-card"><h3>On this phone</h3>${hereCard()}</section><i class="sv-arrow"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></i><section class="sv-card sv-save"></section></div>` +
    '<footer><p></p><button class="sv-alt" data-a="old">Use a text copy</button><button class="st-btn" data-a="pick">Another file</button><button class="st-btn primary" data-a="go">Restore</button></footer>' +
    '<input type="file" accept=".json,.txt,application/json,text/plain" hidden></div>';
  const $ = <T extends HTMLElement>(q: string) => m.querySelector<T>(q)!;
  const card = $('.sv-save'), note = $('footer p'), input = $<HTMLInputElement>('input[type=file]');
  let ready: Save | null = null, typing = false;

  const show = (bad = '') => {
    m.classList.toggle('has', !!ready);
    if (ready) {
      const s = sumUp(ready.data);
      card.innerHTML = `<h3>Your save</h3>${careerCard(s, ready.at ? 'Saved' : 'Last match', ready.at ? day(ready.at) : s.last ? day(s.last) : 'None yet')}`;
      note.textContent = (ready.sure ? '' : 'This save may have a small error in it. Check your settings afterwards. ') + 'Restoring replaces the progress, settings and buttons on this phone.';
      return;
    }
    note.textContent = '';
    card.innerHTML = `<h3>Your save</h3><div class="sv-empty">${FILE_ICON}<p class="${bad ? 'bad' : ''}">${bad ? safe(bad) : typing ? 'Hold in the box and choose Paste.' : 'Look for “Aural save” in Files or iCloud Drive.'}</p>` +
      (typing ? '<input class="sv-line" type="text" placeholder="Paste here" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">' : '') +
      '<button class="st-btn primary" data-a="pick">Choose save file</button></div>';
    card.querySelector('.sv-line')?.addEventListener('input', (e) => take(() => unpack((e.target as HTMLInputElement).value)));
  };
  const take = (read: () => Save) => { try { ready = read(); show(); } catch (e) { ready = null; show((e as Error).message); } };

  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.value = ''; // the same file again counts too
    if (!f) return;
    typing = false;
    let text = '';
    if (f.size < 2e6) try { text = await f.text(); } catch { ready = null; show('That file couldn’t be opened. If it’s in iCloud, open Files, let it download, then retry.'); return; }
    take(() => readSave(text));
  });
  m.addEventListener('click', async (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (!a) return;
    sfx(a === 'go' ? 'confirm' : 'tap');
    if (a === 'close') m.remove();
    else if (a === 'pick') input.click();
    else if (a === 'old') {
      // a text copy from before there were save files: the clipboard as it is now, or by hand where iOS says no
      typing = true;
      let t = '';
      try { t = await navigator.clipboard.readText(); } catch { ready = null; show(); return; }
      take(() => unpack(t));
    } else if (a === 'go' && ready) {
      const b = { ...ready.data };
      delete b[BACKED];
      if (ready.at) b[BACKED] = String(ready.at);
      try { restore(localStorage, b); } catch (err) { note.textContent = (err as Error).message; note.classList.add('bad'); return; }
      try { sessionStorage.setItem(DONE, '1'); } catch { /* only the welcome is lost */ }
      // the running game may still save what it had: the save goes in once more as the page goes, and the game starts afresh on it
      addEventListener('pagehide', () => { try { restore(localStorage, b); } catch { /* it is in already */ } });
      location.reload();
    }
  });
  show();
  document.body.appendChild(m);
}

const DONE = 'aural-restored';
/** After a restore the game starts again: says once, over the lobby, that it worked. */
export function welcomeBack(): void {
  try { if (!sessionStorage.getItem(DONE)) return; sessionStorage.removeItem(DONE); } catch { return; }
  const s = sumUp(gather(localStorage)), l = levelOf(s.xp).level, el = document.createElement('div');
  el.className = 'sv-toast';
  el.innerHTML = `<i class="sv-lvl"><u>${l}</u></i><div><b>Progress restored</b><small>${s.name ? `Welcome back, ${safe(s.name)}` : `Level ${l}, ${rankOf(l)}`}</small></div>`;
  document.body.appendChild(el);
  // its time starts with the first picture that has it in, however long that takes to draw
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => el.remove(), 4200)));
}
