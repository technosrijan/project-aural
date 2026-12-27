import { describe, expect, it } from 'vitest';
import { SKILLS } from '../../src/sim/bots';
import { Phase, READY } from '../../src/sim/match';
import { GUN_IDS } from '../../src/arsenal/catalog';
import { Slot } from '../../src/sim/weapons';
import { BTN_ADS, BTN_FIRE, phones } from './pretendPhones';

describe('a friend whose phone goes quiet', () => {
  it('stands still for five seconds, then a bot of the match\'s difficulty plays for them, and stops when they are back', () => {
    const p = phones({ difficulty: 'hard', squad: 0, bots: 3 }), a = p.host.actors[1], said: string[] = [];
    p.hs.onStandIn = (n, bot) => said.push(`${n} ${bot}`);
    p.run(2);
    expect(a.remote).toBe(true);
    p.run(4, {}, {}, 'guest');
    expect(a.brain).toBeNull();
    p.run(2, {}, {}, 'guest');
    expect(a.brain!.skill).toBe(SKILLS.hard);
    expect(a.remote).toBe(false);
    const x = a.s.pos.x, z = a.s.pos.z;
    p.run(8, {}, {}, 'guest');
    expect(Math.hypot(a.s.pos.x - x, a.s.pos.z - z) > 2 || a.deaths > 0).toBe(true);
    a.godMode = true;
    p.run(1);
    expect(a.brain).toBeNull();
    expect(a.remote).toBe(true);
    // where the bot left them, on both phones, and theirs to move
    expect(p.guest.player.pos.distanceTo(a.s.pos)).toBeLessThan(0.2);
    expect(said).toEqual(['Guest true', 'Guest false']);
  });

  it('comes back to the gun that is in their hands on the host, and shoots with it', () => {
    const p = phones(), a = p.host.actors[1];
    p.run(2);
    p.run(6, {}, {}, 'guest');
    expect(a.brain === null).toBe(false);
    a.w.slot = Slot.Pistol; a.w.equipT = 0; a.w.mag[1] = 5;
    p.run(1);
    expect(p.guest.you.w.slot).toBe(a.w.slot);
    expect(p.guest.you.w.mag[a.w.slot]).toBe(a.w.mag[a.w.slot]);
    const w = p.host.events.written;
    p.run(0.5, { buttons: BTN_FIRE });
    p.run(0.3);
    expect(p.host.events.written).toBeGreaterThan(w);
    expect(p.guest.you.w.mag[a.w.slot]).toBe(a.w.mag[a.w.slot]);
  });

  it('keeps their gun through a respawn, and spends their own money, not free guns', () => {
    const p = phones({ squad: 0, bots: 2 }), a = p.host.actors[1];
    a.w.gun[0] = GUN_IDS.quill;
    p.run(1);
    p.run(6, {}, {}, 'guest');
    for (let i = 0; i < 12; i++) { p.host.respawnActor(a); expect(a.w.gun[0]).toBe(GUN_IDS.quill); }
    const s = phones({ kind: 'strike', squad: 0, bots: 2 }), b = s.host.actors[1];
    s.run(1);
    b.load.credits = 0;
    s.run(6, {}, {}, 'guest');
    expect(s.host.match!.phase).toBe(Phase.Buy);
    expect(b.brain === null).toBe(false);
    expect([b.load.credits, b.w.owned, b.load.shield]).toEqual([0, 2, 0]);
  });

  it('no longer holds up the buy phase', () => {
    const p = phones({ kind: 'strike', squad: 0, bots: 2 }), left = () => (p.host.match!.phaseEnd - p.host.tick) / 60;
    p.run(1);
    p.tick({}, { buy: READY });
    p.run(3, {}, {}, 'guest');
    expect(left()).toBeGreaterThan(10);
    p.run(2.5, {}, {}, 'guest');
    expect(p.host.match!.phase === Phase.Live || left() <= 3).toBe(true);
  });

  it('is not replaced while the host\'s own phone is paused', () => {
    const p = phones();
    p.run(2);
    p.run(30, {}, {}, 'host');
    p.run(1);
    expect(p.host.actors[1].brain).toBeNull();
  });

  it('other guests see who is a bot now', () => {
    const p = phones({ squad: 0, bots: 1 });
    p.run(1);
    expect(p.guest.actors.map((a) => a.remote)).toEqual([false, true, false]);
  });
});

describe('whose place is it', () => {
  const live = (...ids: string[]) => (id: string) => ids.includes(id);
  const three = () => {
    const h = phones().hs, g = h.guests.get('g')!;
    h.guests.clear();
    [['a', 'pa', 'Aman'], ['b', 'pb', 'Aman'], ['c', 'pc', 'Zoya']].forEach(([id, phone, name], k) => h.guests.set(id, { ...g, id, phone, name, actor: k + 1 }));
    return h;
  };
  it('a reopened app gets its own place by its phone, also with a namesake in the match', () => {
    expect(three().findDropped('pb', 'Aman', live('a', 'c'))!.id).toBe('b');
    expect(three().findDropped('pa', 'Aman', live('b', 'c'))!.id).toBe('a');
  });
  it('nobody takes the place of someone who is playing, or of one of two namesakes', () => {
    expect(three().findDropped('pc', 'Zoya', live('a', 'b', 'c'))).toBeNull();
    expect(three().findDropped('new', 'Zoya', live('a', 'b', 'c'))).toBeNull();
    expect(three().findDropped('new', 'Aman', live('a', 'c'))).toBeNull();
    expect(three().findDropped('new', 'Aman', live('c'))).toBeNull();
  });
  it('a name nobody shares is enough when they come back from another browser', () => {
    expect(three().findDropped('new', 'Zoya', live('a', 'b'))!.id).toBe('c');
  });
});

describe('after a hiccup, and over a long distance', () => {
  it('everyone moves smoothly again within half a second of the host\'s phone coming back', () => {
    for (const s of [0.12, 1, 20]) {
      const p = phones({ jitter: 10, loss: 0.01 });
      p.run(5);
      p.run(s, {}, {}, 'host');
      p.run(0.5);
      let stuck = 0;
      for (let i = 0; i < 180; i++) { p.tick(); if (p.held()) stuck++; }
      expect(stuck).toBeLessThan(12);
    }
  });

  it('one late packet does not set the clock back', () => {
    const p = phones(), at = () => (p.cs as any).renderTick as number;
    p.run(3);
    let last = at();
    for (let i = 0; i < 120; i++) {
      p.net.late = i % 40 < 2 ? 130 : 0;
      p.tick();
      expect(at()).toBeGreaterThanOrEqual(last);
      last = at();
    }
  });

  it('shots aimed at what is on the guest\'s screen hit at 300 ms of ping', () => {
    const p = phones({ delay: 145, jitter: 10, loss: 0.01 });
    p.run(3);
    const nav = p.host.nav, H = p.host.actors[0], G = p.host.actors[1];
    let A = -1, B = -1;
    for (let i = 0; i < nav.x.length && A < 0; i++) for (let j = 0; j < nav.x.length; j++) {
      const dx = nav.x[j] - nav.x[i], dz = nav.z[j] - nav.z[i], d = Math.hypot(dx, dz);
      if (d < 14 || d > 20 || nav.y[i] > 0.5 || nav.y[j] > 0.5) continue;
      if ([-3.5, -1.7, 0, 1.7, 3.5].every((k) => { const x = nav.x[j] - (dz / d) * k, z = nav.z[j] + (dx / d) * k; return p.host.lineClear(nav.x[i], 1.6, nav.z[i], x, 1.2, z) && p.host.lineClear(nav.x[j], 0.5, nav.z[j], x, 0.5, z); })) { A = i; B = j; break; }
    }
    expect(A).toBeGreaterThanOrEqual(0);
    H.godMode = true;
    G.s.pos.set(nav.x[A], nav.y[A] + 0.1, nav.z[A]); H.s.pos.set(nav.x[B], nav.y[B] + 0.1, nav.z[B]);
    const face = Math.atan2(nav.x[B] - nav.x[A], nav.z[B] - nav.z[A]);
    p.run(1, {}, { yaw: face });
    let hits = 0;
    for (let i = 0; i < 900; i++) {
      const t = p.guest.actors[1].s.pos, m = p.guest.player.pos, dx = t.x - m.x, dz = t.z - m.z;
      p.tick({ yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(t.y + 1.05 - (m.y + 1.6), Math.hypot(dx, dz)), buttons: BTN_ADS | (i % 30 === 0 ? BTN_FIRE : 0) },
        { yaw: face, moveX: Math.floor(i / 45) % 2 ? 1 : -1 });
      if (H.lastHitTick === p.host.tick) hits++;
    }
    expect(hits).toBeGreaterThanOrEqual(25); // of 30, the first and the last still on their way (with a rewind of 250 ms: 9)
  });
});
