/** A gun's flat white mark (public/guns/marks.webp, made by scripts/gunmarks.py from the shop pictures). Sized by --h. */
export const gunMark = (gun: number, cls = ''): string => `<i class="gm${cls ? ' ' + cls : ''}" style="--g:${gun}"></i>`;

/** the sheet's address depends on where the game is served from, so its rule is written once here */
export function gunMarkStyles(count: number): void {
  const s = document.createElement('style');
  s.textContent = `.gm{background-image:url("${import.meta.env.BASE_URL}guns/marks.webp");background-size:100% ${count * 100}%;background-position:0 calc(var(--g)*100%/${count - 1})}`;
  document.head.appendChild(s);
}
