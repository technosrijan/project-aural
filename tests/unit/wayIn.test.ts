import { describe, expect, it } from 'vitest';
import { done, fresh, names, play, player, until, world } from './pretendRoom';
import { relayAddress, relayList } from '../../src/net/relay';
import { kindOf } from '../../src/net/peer';

describe('the way into a friend\'s room', () => {
  it('two networks that block each other: neither phone says you are in, both say who can\'t connect', async () => {
    world.blocked = true; world.phone = 'pa';
    const host = await player('Host'), a = await player('Aman', host.net.code);
    expect(await until(() => a.net.step === 'blocked', 8000)).toBe(true);
    expect(a.net.admitted).toBe(false);
    expect(await until(() => host.net.atDoor[0]?.state === 'blocked', 5000)).toBe(true);
    expect(names(host)).toBe('Host');
    expect(host.net.atDoor.map((d) => `${d.name} ${d.state}`)).toEqual(['Aman blocked']);
    expect(host.net.admitted).toBe(true);
    // the report says what was tried, and nobody's address, name or code
    const report = JSON.stringify([a.net.report(), host.net.report()]);
    expect(report).toContain('srflx v6');
    for (const secret of ['2401:', 'Aman', host.net.code]) expect(report.includes(secret)).toBe(false);
    // one of them moves to Wi-Fi: it gets in by itself, and nobody is left at the door
    world.blocked = false;
    expect(await until(() => a.net.admitted, 9000)).toBe(true);
    expect(a.net.step).toBe('linked');
    expect(names(host)).toBe('Host,Aman');
    expect(host.net.atDoor).toEqual([]);
    done(host, a);
  }, 40000);

  it('a wrong code: says that nobody answers, and never that you are in', async () => {
    const a = await player('Aman', 'ZZZZ');
    expect(a.net.step).toBe('searching');
    await play(3000);
    expect(a.net.step).toBe('searching');
    expect(await until(() => a.net.step === 'nobody', 14000)).toBe(true);
    expect(a.net.admitted).toBe(false);
    done(a);
  }, 40000);

  it('gets in and plays though the lookup servers lose half of the messages', async () => {
    for (let k = 0; k < 2; k++) {
      world.lose = 0.5; world.phone = 'p' + k;
      const host = await player('Host'), a = await player('Aman', host.net.code);
      expect(await until(() => a.net.admitted, 45000)).toBe(true);
      host.net.start();
      expect(await until(() => fresh(a), 3000, host, a)).toBe(true);
      done(host, a);
      world.lose = 0;
    }
  }, 110000);
});

describe('the relay\'s answer', () => {
  const turn = { urls: ['turn:t.example:3478?transport=udp', 'turn:t.example:53?transport=udp'], username: 'u', credential: 'c' };
  it('takes a list or { iceServers }, and only relays that come with a password', () => {
    const want = [{ urls: ['turn:t.example:3478?transport=udp'], username: 'u', credential: 'c' }];
    expect(relayList({ iceServers: [{ urls: ['stun:s.example'] }, turn] })).toEqual(want);
    expect(relayList([turn])).toEqual(want);
    expect(relayList({ iceServers: turn })).toEqual(want);
    expect(relayList({ iceServers: [{ urls: 'turn:t.example' }] })).toEqual([]);
    for (const junk of [null, 'no', 4, {}, { error: 'x' }, [null]]) expect(relayList(junk)).toEqual([]);
  });
  it('finds the address in whatever was pasted, or none', () => {
    const at = 'https://aural.metered.live/api/v1/turn/credentials?apiKey=0a1b';
    for (const t of [at, ` ${at}\n`, `const response = await fetch("${at}");`]) expect(relayAddress(t)).toBe(at);
    for (const t of ['', '\n', 'http://a.example', 'soon']) expect(relayAddress(t)).toBe('');
  });
  it('a report names kinds of address, never the address', () => {
    expect(kindOf('candidate:1 1 udp 211 2401:4900::1 50000 typ srflx raddr :: rport 0')).toBe('srflx v6');
    expect(kindOf('candidate:1 1 udp 211 1b2c.local 50000 typ host')).toBe('host hidden');
    expect(kindOf('candidate:1 1 tcp 211 1.2.3.4 9 typ relay')).toBe('relay v4 tcp');
  });
});
