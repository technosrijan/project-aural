import { PRESETS } from '../hud/presets';
import { pasteEverything } from './carryUi';
import type { Tuning } from '../config/tuning';

/**
 * Asked once, on a phone with no saved settings: how you hold it, whether turning the phone aims,
 * and how fast looking is. A friend who joins from a link would otherwise land in a match with the
 * four-finger layout and no gyro. Everything here can be changed later in Settings.
 */
const SEEN = 'aural.setup';
const SPEEDS = [{ v: 15, name: 'Slow' }, { v: 22, name: 'Medium' }, { v: 32, name: 'Fast' }];
const GYRO: { v: Tuning['gyro']['mode']; name: string }[] = [{ v: 'off', name: 'Off' }, { v: 'ads', name: 'When aiming' }, { v: 'always', name: 'Always' }];
const HOLDS = [
  { id: '2t', name: 'Two thumbs', line: 'Easiest to start with' },
  { id: '3f', name: 'Three fingers', line: 'Left index finger fires' },
  { id: '4f', name: 'Four fingers', line: 'Index fingers fire and aim' },
];

export function needsFirstRun(): boolean {
  try {
    return !localStorage.getItem(SEEN) && !localStorage.getItem('aural.tuning.v2') && !localStorage.getItem('aural.tuning.v1');
  } catch { return false; } // private mode: it would come back every time
}

/** The layout as a little phone, drawn from the real button positions. */
function phone(id: string): string {
  const items = PRESETS.find((p) => p.id === id)!.items;
  return '<i class="fs-phone">' + Object.entries(items)
    .filter(([k, i]) => i.visible && k !== 'settings' && k !== 'debug')
    .map(([k, i]) => `<u class="${k.startsWith('fire') ? 'f' : k === 'ads' ? 'a' : ''}" style="left:${i.x * 100}%;top:${i.y * 100}%;width:${(i.size / 12.2) * 100}%"></u>`).join('') + '</i>';
}

export interface FirstRunHooks {
  preset: (index: number) => void;
  /** inside the tap, so iOS shows its motion question */
  requestGyro: () => void;
  save: () => void;
  sfx: (kind: 'tap' | 'confirm') => void;
}

export function firstRun(t: Tuning, h: FirstRunHooks): void {
  let hold = '2t', gyro: Tuning['gyro']['mode'] = 'off', speed = 22;
  const el = document.createElement('div');
  el.className = 'fs';
  const seg = (k: string, opts: { v: string | number; name: string }[], cur: string | number) =>
    `<div class="fs-seg" data-k="${k}">` + opts.map((o) => `<button data-v="${o.v}"${o.v === cur ? ' class="on"' : ''}>${o.name}</button>`).join('') + '</div>';
  el.innerHTML = '<div class="fs-box"><h2>Set up your controls</h2>' +
    '<div class="fs-holds" data-k="hold">' + HOLDS.map((o) => `<button data-v="${o.id}"${o.id === hold ? ' class="on"' : ''}>${phone(o.id)}<b>${o.name}</b><small>${o.line}</small></button>`).join('') + '</div>' +
    `<div class="fs-row"><span>Turn the phone to aim</span>${seg('gyro', GYRO, gyro)}</div>` +
    `<div class="fs-row"><span>Look speed</span>${seg('speed', SPEEDS, speed)}</div>` +
    '<div class="fs-foot"><small>You can change all of this in Settings.</small><button class="fs-carry">I have a copy to paste</button><button class="fs-go">Ready</button></div></div>';
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    // a new Home Screen icon, with everything still in the old one
    if (b.classList.contains('fs-carry')) { h.sfx('tap'); pasteEverything(); return; }
    if (b.classList.contains('fs-go')) {
      h.sfx('confirm');
      h.preset(PRESETS.findIndex((p) => p.id === hold));
      t.gyro.mode = gyro;
      t.look.sensitivity = speed;
      if (gyro !== 'off') h.requestGyro();
      h.save();
      try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
      el.remove();
      return;
    }
    h.sfx('tap');
    const k = (b.closest('[data-k]') as HTMLElement).dataset.k, v = b.dataset.v!;
    if (k === 'hold') hold = v;
    else if (k === 'gyro') gyro = v as Tuning['gyro']['mode'];
    else speed = Number(v);
    for (const o of b.parentElement!.children) o.classList.toggle('on', o === b);
  });
  document.body.appendChild(el);
}
