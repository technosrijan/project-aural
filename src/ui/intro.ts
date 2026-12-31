import { esc } from './esc';

export interface IntroPlayer { name: string; agent: string; you?: boolean }

/** Takes the intro away before its time (the match was left). */
export function clearIntro(): void { document.querySelector('.intro')?.remove(); }

/**
 * The match intro: mode, map and your side, then the two teams face off. It plays
 * over the start of the buy phase and never blocks a touch.
 */
export function showIntro(o: { mode: string; map: string; side: string; allies: IntroPlayer[]; foes: IntroPlayer[] }): void {
  document.querySelector('.intro')?.remove();
  const el = document.createElement('div');
  el.className = 'intro';
  const row = (p: IntroPlayer, i: number) =>
    `<li style="--i:${i}" class="${p.you ? 'you' : ''}"><b>${esc(p.name)}</b><small>${esc(p.agent)}</small></li>`;
  const teams = o.allies.length
    ? `<div class="intro-teams"><ul class="ally">${o.allies.map(row).join('')}</ul><span class="intro-vs">VS</span>` +
      `<ul class="foe">${o.foes.map(row).join('')}</ul></div>`
    : `<div class="intro-teams ffa"><ul class="foe">${o.foes.map(row).join('')}</ul></div>`;
  el.innerHTML =
    `<div class="intro-band"><span class="intro-mode">${o.mode}</span><h2>${o.map}</h2><span class="intro-side">${o.side}</span></div>` + teams;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3200);
}
