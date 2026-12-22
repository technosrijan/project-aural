import { faceNamed } from './faces';

export interface ScoreRow { name: string; agent: string; kills: number; deaths: number; alive: boolean; squad: number; you: boolean }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const face = (agent: string): string => { const u = faceNamed(agent); return u ? `<i class="sb-face" style="background-image:url(${u})"></i>` : ''; };

/** One team's table, best first. */
function table(rows: ScoreRow[], cls: string, title: string): string {
  const sorted = [...rows].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  return `<div class="sb-team ${cls}"><div class="sb-title">${title}</div><table><thead><tr><th></th><th>K</th><th>D</th><th>K/D</th></tr></thead><tbody>` +
    sorted.map((r) => `<tr class="${r.you ? 'you' : ''}${r.alive ? '' : ' down'}"><td>${face(r.agent)}<b>${esc(r.name)}</b><small>${esc(r.agent)}</small></td>` +
      `<td>${r.kills}</td><td>${r.deaths}</td><td>${(r.kills / Math.max(1, r.deaths)).toFixed(1)}</td></tr>`).join('') +
    '</tbody></table></div>';
}

/** Both teams side by side (or everyone in one list in free-for-all). */
export function scoreTables(rows: ScoreRow[], ffa: boolean): string {
  if (ffa) return `<div class="sb-tables one">${table(rows, 'all', 'Players')}</div>`;
  return `<div class="sb-tables">${table(rows.filter((r) => r.squad === 0), 'ally', 'Your team')}${table(rows.filter((r) => r.squad !== 0), 'foe', 'Enemy team')}</div>`;
}

/** The best player: most kills, fewest deaths. */
export function mvp(rows: ScoreRow[]): ScoreRow | null {
  let best: ScoreRow | null = null;
  for (const r of rows) if (!best || r.kills > best.kills || (r.kills === best.kills && r.deaths < best.deaths)) best = r;
  return best;
}
