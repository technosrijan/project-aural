/**
 * Carrying everything over to a new Home Screen icon. iOS keeps the old icon until the app is added again,
 * and a newly added one starts with empty storage, so what this one holds (career, challenges, settings,
 * buttons, agent, guns, finishes, name) goes across as text on the clipboard.
 *
 * Everything the game remembers is in localStorage under `aural.`; whatever is added there later comes along.
 */
const MARK = 'AURAL-COPY-1';
const OURS = /^aural\.[\w.-]{1,40}$/;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export type Bundle = Record<string, string>;

export function gather(s: Store): Bundle {
  const out: Bundle = {};
  for (let i = 0; i < s.length; i++) { const k = s.key(i)!; if (OURS.test(k)) out[k] = s.getItem(k)!; }
  return out;
}

/** a short sum of the text, so a copy that lost its end or a letter on the way is noticed */
function sum(t: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function pack(b: Bundle): string {
  let bin = '';
  for (const x of new TextEncoder().encode(JSON.stringify(b))) bin += String.fromCharCode(x);
  const body = btoa(bin);
  return `${MARK}:${body}:${sum(body)}`;
}

/** Reads a copy back. Throws, in words for the player, when it isn't a whole one. */
export function unpack(text: string): Bundle {
  // notes and chats may break the line or put words around it
  const t = text.replace(/\s+/g, ''), at = t.indexOf(MARK + ':');
  if (at < 0) throw new Error(t ? 'That isn’t a copy from Aural.' : 'There’s nothing to paste yet. Copy from your old Aural first.');
  const m = /^:([A-Za-z0-9+/=]+):([a-z0-9]+)/.exec(t.slice(at + MARK.length));
  if (!m || sum(m[1]) !== m[2]) throw new Error('Part of the copy is missing. Copy it again from your old Aural.');
  let b: unknown;
  try { b = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); } catch { b = null; }
  const list = b && typeof b === 'object' && !Array.isArray(b) ? Object.entries(b) : [];
  if (!list.length || !list.every(([k, v]) => OURS.test(k) && typeof v === 'string')) throw new Error('That copy can’t be read. Copy it again from your old Aural.');
  for (const [k, v] of list) if (k === 'aural.profile' || k.startsWith('aural.tuning')) {
    let o: unknown; try { o = JSON.parse(v as string); } catch { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('That copy can’t be read. Copy it again from your old Aural.');
  }
  return b as Bundle;
}

/** Makes the storage hold exactly this copy. If the phone won't take all of it, everything is put back as it was. */
export function restore(s: Store, b: Bundle): void {
  const was = gather(s);
  const put = (x: Bundle) => { for (const k of Object.keys(gather(s))) if (!(k in x)) s.removeItem(k); for (const k in x) s.setItem(k, x[k]); };
  try {
    put(b);
    for (const k in b) if (s.getItem(k) !== b[k]) throw new Error();
  } catch { put(was); throw new Error('This phone wouldn’t store the copy. Nothing was changed.'); }
}

/** what is in a copy, to show before it replaces anything */
export function sumUp(b: Bundle): { xp: number; matches: number; name: string } {
  let p: { xp?: unknown; matches?: unknown } = {};
  try { p = JSON.parse(b['aural.profile'] ?? '{}') ?? {}; } catch { /* none */ }
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
  return { xp: n(p.xp), matches: n(p.matches), name: b['aural.name'] ?? '' };
}
