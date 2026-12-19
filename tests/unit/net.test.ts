import { describe, expect, it } from 'vitest';
import { schnorr } from '@noble/secp256k1';
import { makeEvent, makeSigner, sha256, toHex, topicKind } from '../../src/net/nostr';
import { CODE_ALPHABET, RoomCrypto, cleanCode, makeCode } from '../../src/net/signal';
import { PingStats } from '../../src/net/pingStats';

const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));

describe('nostr events', () => {
  it('are valid NIP-01: id is the hash of the serialised event, signature verifies', async () => {
    const s = makeSigner();
    const ev = await makeEvent(s, 'abc', 'hello', 1700000000);
    expect(ev.kind).toBe(topicKind('abc'));
    expect(ev.kind).toBeGreaterThanOrEqual(20000);
    expect(ev.kind).toBeLessThan(30000);
    const id = toHex(await sha256(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
    expect(ev.id).toBe(id);
    expect(ev.pubkey).toHaveLength(64);
    expect(await schnorr.verifyAsync(fromHex(ev.sig), fromHex(ev.id), fromHex(ev.pubkey))).toBe(true);
  });
});

describe('room codes and sealing', () => {
  it('makes four-letter codes with no look-alike letters', () => {
    for (let i = 0; i < 200; i++) {
      const c = makeCode();
      expect(c).toHaveLength(4);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
    expect(cleanCode(' ab-c d9z ')).toBe('ABCD');
    expect(cleanCode('olio')).toBe('');
  });
  it('seals so only the same code opens it', async () => {
    const a = await RoomCrypto.make('ABCD'), b = await RoomCrypto.make('ABCD'), c = await RoomCrypto.make('ABCE');
    const s = await a.seal('{"t":"offer"}');
    expect(await b.open(s)).toBe('{"t":"offer"}');
    expect(await c.open(s)).toBeNull();
  });
});

describe('ping stats', () => {
  it('measures round trips and counts pings that never came back', () => {
    const p = new PingStats(10000, 1000);
    for (let i = 0; i < 100; i++) {
      const s = p.sendNow(i * 33);
      if (i % 10 !== 0) p.echo(s, i * 33 + 8 + (i % 3));
    }
    const r = p.summary(5000);
    expect(r.n).toBe(90);
    expect(r.p50).toBeGreaterThanOrEqual(8);
    expect(r.p50).toBeLessThanOrEqual(10);
    expect(r.lossPct).toBeCloseTo(10, 0);
  });
});
