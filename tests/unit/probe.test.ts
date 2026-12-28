import { it } from 'vitest';
import { resolve6, resolve4 } from 'node:dns/promises';
import { makeSigner, makeEvent, topicKind, RELAYS } from '../../src/net/nostr';
const MORE = ['wss://nostr.oxtr.dev','wss://offchain.pub','wss://nostr.bitcoiner.social','wss://relay.mostr.pub','wss://purplerelay.com','wss://nostr.data.haus','wss://relay.nostromo.social','wss://bitcoiner.social','wss://nostr.wine','wss://relay.fountain.fm','wss://relay.nostr.band','wss://nostr.einundzwanzig.space','wss://nostr.vulpem.com','wss://relay.layer.systems','wss://nostr.sathoarder.com'];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const open = (url: string) => new Promise<WebSocket>((ok, no) => { const w = new WebSocket(url); w.onopen = () => ok(w); w.onerror = () => no(new Error('no open')); setTimeout(() => no(new Error('timeout')), 8000); });
async function probe(url: string) {
  const topic = 'aural-probe-' + Math.random().toString(36).slice(2);
  try {
    const t0 = Date.now(), a = await open(url), openMs = Date.now() - t0, b = await open(url);
    const got = new Map<string, number>(), said: Record<string, number> = {}, no: string[] = [];
    a.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m[0] === 'EVENT') got.set(m[2].content, Date.now()); else said['A ' + m[0]] = (said['A ' + m[0]] ?? 0) + 1; if (m[0] === 'CLOSED' || m[0] === 'NOTICE') no.push(String(m.at(-1)).slice(0, 80)); };
    b.onmessage = (e) => { const m = JSON.parse(String(e.data)); const k = m[0] + (m[0] === 'OK' ? ' ' + m[2] : ''); said[k] = (said[k] ?? 0) + 1; if (m[0] === 'OK' && !m[2] || m[0] === 'NOTICE') no.push(String(m.at(-1)).slice(0, 80)); };
    a.send(JSON.stringify(['REQ', 's', { kinds: [topicKind(topic)], '#x': [topic], limit: 0 }]));
    await wait(1500);
    const s = makeSigner(), now = Math.floor(Date.now() / 1000), sent = new Map<string, number>();
    const put = async (c: string, at: number) => { sent.set(c, Date.now()); b.send(JSON.stringify(['EVENT', await makeEvent(s, topic, c, at)])); };
    for (const [c, d] of [['now', 0], ['-50', -50], ['-90', -90], ['-600', -600], ['+50', 50], ['+300', 300], ['+3600', 3600]] as const) { await put(c, now + d); await wait(300); }
    await wait(1500);
    const skew = [...sent.keys()].filter((c) => got.has(c)).join(' ');
    const ms = got.has('now') ? got.get('now')! - sent.get('now')! : -1;
    // the host's beacon for a minute and a half, with a joining burst in the middle (1.5 kB each)
    let n = 0, h = 0; const pad = 'x'.repeat(1500);
    for (let i = 0; i < 45; i++) { const k = i > 15 && i < 21 ? 4 : 1; for (let j = 0; j < k; j++) { await put(`b${i}.${j}` + pad, Math.floor(Date.now() / 1000)); n++; } await wait(2000); }
    await wait(1000);
    for (const c of got.keys()) if (c[0] === 'b') h++;
    a.close(); b.close();
    return `${url} open ${openMs}ms pass ${ms}ms | ages heard: ${skew} | beacons ${h}/${n} | ${JSON.stringify(said)} ${[...new Set(no)].slice(0, 4).join(' ; ')}`;
  } catch (e) { return `${url} FAILED ${(e as Error).message}`; }
}
it('probe', async () => {
  const out = await Promise.all([...RELAYS, ...MORE].map(probe));
  for (const h of ['stun.l.google.com', 'stun1.l.google.com', 'stun2.l.google.com', 'stun3.l.google.com', 'stun4.l.google.com', 'stun.cloudflare.com', 'global.stun.twilio.com', 'stun.nextcloud.com']) out.push(`${h} v4 ${await resolve4(h).then((l) => l.length, () => 0)} v6 ${await resolve6(h).then((l) => l.length, () => 0)}`);
  for (let i = 0; i < 3; i++) { const r = await fetch('https://technosrijan.github.io/project-aural/?clock', { method: 'HEAD' }); out.push(`date ${r.headers.get('date')} age ${r.headers.get('age')} now ${new Date().toUTCString()}`); await wait(2000); }
  console.log('PROBE\n' + out.join('\n'));
}, 200000);
