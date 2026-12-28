import { ICE_SERVERS } from './peer';
import pasted from './relay.txt?raw';

/**
 * The relay: a server that passes packets between two phones whose networks won't let them reach each other
 * directly (two phones on mobile data, often). It is only used when a direct way can't be found.
 *
 * relay.txt holds one address that answers with the relay's servers and passwords, and nothing else: whatever is
 * in it can be read by anyone who opens the game, so it has to be one that is meant for that (Metered's "ICE
 * servers" address with its apiKey, or a small server of our own that hands out passwords for a few hours).
 * Empty: no relay, direct links only.
 */
export const relayAddress = (text: string): string => /https:\/\/[^\s"'`<>]+/.exec(text)?.[0] ?? '';
const RELAY_URL = relayAddress(((globalThis as { __relay?: string }).__relay ?? '') || pasted);

const WAIT_MS = 2500, FRESH_MS = 60 * 60 * 1000;
let have: RTCIceServer[] | null = null, at = 0, asking: Promise<void> | null = null;

/** what a relay address may answer: a list, or { iceServers: list }; only turn: and turns: entries with a password count */
export function relayList(answer: unknown): RTCIceServer[] {
  const l = Array.isArray(answer) ? answer : (answer as { iceServers?: unknown } | null)?.iceServers;
  const out: RTCIceServer[] = [];
  for (const s of Array.isArray(l) ? l : l ? [l] : []) {
    const q = s as { urls?: unknown; url?: unknown; username?: unknown; credential?: unknown } | null;
    // (port 53 is one that browsers refuse, and wait on)
    const urls = [q?.urls ?? q?.url].flat().filter((u): u is string => typeof u === 'string' && /^turns?:/.test(u) && !/:53(\?|$)/.test(u));
    if (urls.length && typeof q!.username === 'string' && typeof q!.credential === 'string') out.push({ urls, username: q!.username, credential: q!.credential });
  }
  return out;
}

async function ask(url: string): Promise<void> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!r.ok) return;
    const l = relayList(await r.json());
    if (l.length) { have = l; at = Date.now(); }
  } catch { /* no relay this time: direct links still work */ }
}

/** Gets passwords for the relay ahead of time, or new ones once they're an hour old. Never waits long: a link can do without. */
export async function readyRelay(url = RELAY_URL): Promise<void> {
  if (!url || (have && Date.now() - at < FRESH_MS)) return;
  asking ??= ask(url).finally(() => { asking = null; });
  if (!have) await Promise.race([asking, new Promise((r) => setTimeout(r, WAIT_MS))]);
}

export const hasRelay = (): boolean => !!have;
/** the servers a new link may use */
export const iceServers = (): RTCIceServer[] => (have ? [...ICE_SERVERS, ...have] : ICE_SERVERS);
