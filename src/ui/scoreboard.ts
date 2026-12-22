import { faceNamed } from './faces';
import { gunMark } from './gunMark';

export interface ScoreRow { name: string; agent: string; kills: number; deaths: number; alive: boolean; squad: number; you: boolean; /** the gun in hand, for your own side (-1: not told) */ gun?: number }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const face = (agent: string): string => { const u = faceNamed(agent); return u ? `<i class="sb-face" style="background-image:url(${u})"></i>` : ''; };

/** One team's table, best first. best: the match's top player gets the star. */
function table(rows: ScoreRow[], cls: string, title: string, best: ScoreRow | null, score: number): string {
  const sorted = [...rows].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths), top = Math.max(1, ...rows.map((r) => r.kills));
  return `<div class="sb-team ${cls}"><div class="sb-title"><span>${title}</span>${score >= 0 ? `<b>${score}</b>` : ''}</div><table><thead><tr><th></th><th>K</th><th>D</th><th>K/D</th></tr></thead><tbody>` +
    sorted.map((r) => `<tr class="${r.you ? 'you' : ''}${r.alive ? '' : ' down'}" style="--k:${(r.kills / top).toFixed(2)}"><td>${face(r.agent)}<b>${esc(r.name)}${r === best && r.kills ? '<i class="sb-star"></i>' : ''}</b>` +
      `<small>${esc(r.agent)}</small>${r.gun !== undefined && r.gun >= 0 ? gunMark(r.gun) : ''}</td>` +
      `<td>${r.kills}</td><td>${r.deaths}</td><td>${(r.kills / Math.max(1, r.deaths)).toFixed(1)}</td></tr>`).join('') +
    '</tbody></table></div>';
}

/** Both teams side by side (or everyone in one list in free-for-all). score: each side's, for the headings. */
export function scoreTables(rows: ScoreRow[], ffa: boolean, score: [number, number] | null = null): string {
  const best = mvp(rows);
  if (ffa) return `<div class="sb-tables one">${table(rows, 'all', 'Players', best, -1)}</div>`;
  return `<div class="sb-tables">${table(rows.filter((r) => r.squad === 0), 'ally', 'Your team', best, score ? score[0] : -1)}${table(rows.filter((r) => r.squad !== 0), 'foe', 'Enemy team', best, score ? score[1] : -1)}</div>`;
}

/** The best player: most kills, fewest deaths. */
export function mvp(rows: ScoreRow[]): ScoreRow | null {
  let best: ScoreRow | null = null;
  for (const r of rows) if (!best || r.kills > best.kills || (r.kills === best.kills && r.deaths < best.deaths)) best = r;
  return best;
}
