import { describe, expect, it } from 'vitest';
import { netLog } from '../../src/net/netLog';
import { done, fresh, match, names, pcs, play, player, swipeAway, until, world } from './pretendRoom';

describe('dropping out of a friends\' match and coming back', () => {
  it('a reopened app gets its place back, though the host still thinks the old link is alive', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    host.sim.actors[1].kills = 7;
    swipeAway(a);
    world.phone = 'pa';
    const b = await player('Aman', host.net.code);
    expect(await until(() => fresh(b), 12000, host, b)).toBe(true);
    expect(b.net.client!.hostIndex).toBe(1);
    expect(b.sim.actors[0].kills).toBe(7);
    expect(names(host)).toBe('Host,Aman');
    done(host, b);
  }, 40000);

  it('a namesake joining late waits for the next match, and the first one keeps their place', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    world.phone = 'pb';
    const b = await player('Aman', host.net.code);
    await play(6000, host, a, b);
    expect(fresh(a)).toBe(true);
    expect(b.net.client).toBeNull();
    expect(names(host)).toBe('Host,Aman,Aman');
    // not even when the first one drops out: that place is kept for them
    swipeAway(a);
    await play(6000, host, b);
    expect(b.net.client).toBeNull();
    world.phone = 'pa';
    const c = await player('Aman', host.net.code);
    expect(await until(() => fresh(c), 12000, host, b, c)).toBe(true);
    done(host, b, c);
  }, 40000);

  it('another network: the same link carries on another way within seconds, and nobody leaves the match', async () => {
    const [host, a] = await match(['Aman', 'pa']), was = pcs(a)[0];
    const t0 = performance.now();
    for (const pc of [...pcs(host), ...pcs(a)]) pc.cut = true;
    expect(fresh(a)).toBe(true);
    await play(1000, host, a);
    expect(fresh(a)).toBe(false);
    expect(await until(() => fresh(a), 5000, host, a)).toBe(true);
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(pcs(a).length === 1 && pcs(a)[0] === was).toBe(true);
    expect(a.log).toEqual(['start']);
    expect(names(host)).toBe('Host,Aman');
    const said = JSON.stringify(netLog.report());
    expect(/looking for another way.*back after [123]\.\d s silent: network/.test(said)).toBe(true);
    for (const secret of ['Aman', host.net.code, '2401:']) expect(said.includes(secret)).toBe(false);
    done(host, a);
  }, 40000);

  it('no other way for the old link: a new one, and the same place in the match', async () => {
    const [host, a] = await match(['Aman', 'pa']), was = pcs(a)[0];
    world.stuck = true;
    host.sim.actors[1].kills = 4;
    for (const pc of [...pcs(host), ...pcs(a)]) pc.cut = true;
    await play(2000, host, a);
    expect(await until(() => fresh(a), 16000, host, a)).toBe(true);
    world.stuck = false;
    expect(pcs(a)[0] === was).toBe(false);
    expect(a.sim.actors[0].kills).toBe(4);
    expect(names(host)).toBe('Host,Aman');
    done(host, a);
  }, 40000);

  it('the match ended while they were cut off: they are out of it too, and in the next one', async () => {
    const [host, a] = await match(['Aman', 'pa']);
    for (const pc of [...pcs(host), ...pcs(a)]) pc.cut = true;
    host.net.stopMatch();
    expect(await until(() => a.net.client === null, 12000, a)).toBe(true);
    expect(a.log.at(-1)).toBe('The host ended the match');
    host.net.start();
    expect(await until(() => fresh(a), 4000, host, a)).toBe(true);
    done(host, a);
  }, 40000);
});
