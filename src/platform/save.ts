/**
 * The save file. Everything the game remembers (career, challenges, settings, buttons, agent, guns, finishes, name)
 * is in localStorage under `aural.`, on this phone only: iOS deletes it with the Home Screen app, and a newly added
 * one starts empty. A backup is one JSON file with all of it; whatever is added under `aural.` later comes along.
 */
const OURS = /^aural\.[\w.-]{1,40}$/;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export type Bundle = Record<string, string>;
/** when this phone's progress was last backed up (ms); it isn't part of a save itself */
export const BACKED = 'aural.backup';

export function gather(s: Store): Bundle {
  const out: Bundle = {};
  for (let i = 0; i < s.length; i++) { const k = s.key(i)!; if (OURS.test(k)) out[k] = s.getItem(k)!; }
  return out;
}

/** a short sum of the text, so a save that lost its end or a letter on the way is noticed */
export function sum(t: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** the text of a save file */
export function saveFile(b: Bundle, at: number): string {
  const data = { ...b };
  delete data[BACKED];
  return JSON.stringify({ game: 'Aural', kind: 'save', version: 1, savedAt: new Date(at).toISOString(), check: sum(JSON.stringify(data)), data }, null, 1);
}

/** a save read back: sure is false when it reads well but its closing check doesn't match; at is when it was made, if it says */
export interface Save { data: Bundle; sure: boolean; at?: number }

function checked(b: unknown): b is Bundle {
  const list = b && typeof b === 'object' && !Array.isArray(b) ? Object.entries(b) : [];
  return list.length > 0 && list.every(([k, v]) => {
    if (!OURS.test(k) || typeof v !== 'string') return false;
    if (k !== 'aural.profile' && !k.startsWith('aural.tuning')) return true;
    try { const o = JSON.parse(v); return !!o && typeof o === 'object' && !Array.isArray(o); } catch { return false; }
  });
}

/** Reads a save file, or a file with a text copy in it. Throws, in words for the player, when it can't be read. */
export function readSave(text: string): Save {
  let f: { game?: unknown; version?: unknown; savedAt?: unknown; check?: unknown; data?: unknown } | null = null;
  try { f = JSON.parse(text.replace(/^\ufeff/, '')); } catch { /* not a save file; perhaps a text copy, or half a file */ }
  if (!f || typeof f !== 'object' || f.game !== 'Aural') {
    if (/eyJ[A-Za-z0-9+/]{40}/.test(text)) return unpack(text);
    throw new Error(/^\W*"game":\s*"Aural"/.test(text) ? 'This save file is damaged. Try another one.' : 'That isn’t an Aural save file.');
  }
  if (typeof f.version === 'number' && f.version > 1) throw new Error('This save is from a newer Aural. Close the game, open it again and retry.');
  if (!checked(f.data)) throw new Error('This save file is damaged. Try another one.');
  const at = Date.parse(String(f.savedAt));
  return { data: f.data, sure: f.check === sum(JSON.stringify(f.data)), ...(at > 0 ? { at } : {}) };
}

/**
 * Reads the text copies Aural made before it had save files (24 Dec 2026): `AURAL-COPY-1:<base64>:<check>`. iOS took
 * the start for a web address, most likely, and gave it back as `aural-copy-1:`. So whatever is around it is let be:
 * only the data itself counts, which always begins `eyJ`, a brace and a quote in base64. Throws, in words for
 * the player, when it can't be read. sure: false when it reads well but its closing check doesn't match.
 */
export function unpack(text: string): Save {
  const t = text.replace(/[\s\u200b-\u200f\u2060\ufeff\u00ad]+/g, '');
  const m = /(eyJ[A-Za-z0-9+/]{8,}={0,2})(?:[^A-Za-z0-9+/=]+([A-Za-z0-9]{8,}))?/.exec(t);
  if (!m) {
    if (!t) throw new Error('There’s nothing copied yet. Copy the text first.');
    if (/^https?:/i.test(t)) throw new Error('That’s a web link, not a copy from Aural. Copy the long text again.');
    throw new Error(`That isn’t a copy from Aural. It begins with “${text.trim().slice(0, 24)}”. Copy the long text again.`);
  }
  const sure = !!m[2]?.toLowerCase().startsWith(sum(m[1]));
  const no = () => new Error(sure ? 'That copy can’t be read.' : 'Part of the copy is missing. Copy all of it again, from the first letter to the last.');
  let b: unknown;
  try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); } catch { throw no(); }
  if (!checked(b)) throw no();
  return { data: b, sure };
}

/** Makes the storage hold exactly this save. If the phone won't take all of it, everything is put back as it was. */
export function restore(s: Store, b: Bundle): void {
  const was = gather(s);
  const put = (x: Bundle) => { for (const k of Object.keys(gather(s))) if (!(k in x)) s.removeItem(k); for (const k in x) s.setItem(k, x[k]); };
  try {
    put(b);
    for (const k in b) if (s.getItem(k) !== b[k]) throw new Error();
  } catch { put(was); throw new Error('This phone wouldn’t store the save. Nothing was changed.'); }
}

/** what is in a save, to show before it replaces anything; last: when the newest match in it was played (0 if none) */
export interface Summary { name: string; xp: number; matches: number; wins: number; kills: number; last: number }
export function sumUp(b: Bundle): Summary {
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(b['aural.profile'] ?? '{}') ?? {}; } catch { /* none */ }
  const n = (v: unknown) => (typeof v === 'number' && v > 0 && v < 1e15 ? Math.floor(v) : 0);
  const last = Array.isArray(p.recent) ? Math.max(0, ...p.recent.map((r) => n((r as { at?: unknown } | null)?.at))) : 0;
  return { name: b['aural.name'] ?? '', xp: n(p.xp), matches: n(p.matches), wins: n(p.wins), kills: n(p.kills), last };
}
