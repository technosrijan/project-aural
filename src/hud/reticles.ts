/**
 * Reticles drawn over the aimed-in view, as vector art in units of 1% of the screen's height.
 * The origin (0, 0) is the middle of the screen, which is exactly where a shot goes, so whatever
 * a reticle tells you to aim with has to be drawn at the origin. That element carries data-aim:
 * "tip" when its top corner is the aim point (a chevron), "mid" when its centre is (a dot).
 * The e2e test "sights: ... aim point" measures those on screen against the shot's centre.
 */
export type ReticleKind = 'holo' | 'optic';

/** A chevron with its outer tip on the origin: half as wide as `w`, `t` thick measured along the side. */
const chevron = (w: number, t: number): string => `0,0 ${w},${w} ${w - t},${w} 0,${t} ${t - w},${w} ${-w},${w}`;

const ART: Record<ReticleKind, string> = {
  holo: '<circle class="r-ring" r="2.15"/><circle class="r-dot" data-aim="mid" r="0.3"/>',
  optic: `<path class="r-line" d="M-35 0H-9M9 0H35M-1.1 6H1.1M-0.8 11H0.8M-0.55 16H0.55"/><polygon class="r-chev" data-aim="tip" points="${chevron(3.1, 0.85)}"/>`,
};

export function reticleSvg(kind: ReticleKind): string {
  return `<svg class="reticle ${kind}" viewBox="-50 -50 100 100" aria-hidden="true">${ART[kind]}</svg>`;
}
