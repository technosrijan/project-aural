import { gather, pack, restore, sumUp, unpack, type Bundle } from '../platform/carry';
import { levelOf } from './profile';

/** The two steps of moving to a new Home Screen icon (platform/carry.ts): copy everything here, paste it there. */
const safe = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const say = (b: Bundle) => { const s = sumUp(b); return `${s.name ? `${safe(s.name)}, l` : 'L'}evel ${levelOf(s.xp).level}, ${s.matches} ${s.matches === 1 ? 'match' : 'matches'}`; };

function sheet(html: string): HTMLElement {
  const m = document.createElement('div');
  m.className = 'bench-modal carry';
  m.innerHTML = html;
  m.addEventListener('click', (e) => { if ((e.target as HTMLElement).dataset.a === 'close') m.remove(); });
  document.body.appendChild(m);
  return m;
}

export async function copyEverything(): Promise<void> {
  const b = gather(localStorage), text = pack(b);
  let done = false;
  try { await navigator.clipboard.writeText(text); done = true; } catch { /* the text is there to copy by hand */ }
  const m = sheet(`<h2>${done ? 'Everything is copied' : 'Copy this text'}</h2><p>${say(b)}, with your settings, buttons, guns and finishes. ` +
    'Open the new Aural and press Paste a copy. Keep this one until the new one shows your level.</p><textarea readonly></textarea>' +
    '<div><button data-a="again">Copy again</button><button class="primary" data-a="close">Done</button></div>');
  const box = m.querySelector('textarea')!;
  box.value = text;
  m.querySelector('[data-a=again]')!.addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(text); } catch { box.select(); document.execCommand('copy'); }
    (e.target as HTMLElement).textContent = 'Copied';
  });
}

export function pasteEverything(): void {
  const m = sheet('<h2>Paste a copy</h2><p class="cy-say">In your old Aural: Settings, Gameplay, Copy everything. Then press Paste here and allow it.</p>' +
    '<textarea placeholder="Or hold here and paste the copied text" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></textarea><div><button data-a="close">Cancel</button><button class="primary" data-a="paste">Paste</button></div>');
  const box = m.querySelector('textarea')!, line = m.querySelector('.cy-say')!, go = m.querySelector<HTMLButtonElement>('[data-a=paste]')!;
  let ready: Bundle | null = null;
  const look = () => {
    ready = null; go.textContent = 'Paste'; line.classList.remove('bad');
    try {
      const got = unpack(box.value);
      ready = got.data;
      line.innerHTML = `The copy: <b>${say(ready)}</b>. This Aural has: ${say(gather(localStorage))}. Replacing can’t be undone.` +
        (got.sure ? '' : ' A letter or two may have changed on the way, so check your settings afterwards.');
      go.textContent = 'Replace with the copy';
    } catch (e) { line.textContent = (e as Error).message; line.classList.add('bad'); }
  };
  box.addEventListener('input', look);
  go.addEventListener('click', async () => {
    if (!ready) {
      // always what is on the clipboard now: the box may still hold a paste that was refused
      try { const t = await navigator.clipboard.readText(); if (t.trim()) box.value = t; } catch { /* not allowed: what is in the box, then */ }
      if (!box.value) { line.textContent = 'Hold the box below, press Paste, then come back to this button.'; box.focus(); return; }
      look();
      return;
    }
    const b = ready;
    try { restore(localStorage, b); } catch (e) { line.textContent = (e as Error).message; line.classList.add('bad'); return; }
    // the running game may still save what it had: the copy goes in once more as the page goes, and the game starts afresh on it
    addEventListener('pagehide', () => { try { restore(localStorage, b); } catch { /* it is in already */ } });
    location.reload();
  });
}
