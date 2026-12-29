import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { CONTROL_ICONS as SOLID } from '../../src/hud/icons';

/** a four-finger layout read off a player's own iPhone 15 screenshot (smoke.spec.ts) */
const CLAW: Record<string, [number, number, number]> = {
  fireLeft: [0.154, 0.195, 1.77], ads: [0.781, 0.202, 1.72], fire: [0.843, 0.727, 1.61], jump: [0.966, 0.607, 1.00], crouch: [0.730, 0.900, 0.91],
  reload: [0.679, 0.769, 0.81], swap: [0.500, 0.900, 0.87], ability: [0.610, 0.900, 0.87], walk: [0.310, 0.900, 0.77], leanL: [0.699, 0.404, 0.74],
  leanR: [0.781, 0.446, 0.74], joystick: [0.144, 0.768, 1.91], settings: [0.970, 0.061, 0.72], debug: [0.030, 0.061, 0.72],
};
const SETS: [string, Record<string, string>, string][] = [['final', SOLID, '']];

async function wear(page: Page, icons: Record<string, string>, css: string): Promise<void> {
  await page.evaluate(([icons, css]) => {
    for (const [id, svg] of Object.entries(icons as Record<string, string>)) document.querySelector(`.hud-${id} > .hud-icon`)!.innerHTML = svg;
    let s = document.getElementById('set'); if (!s) { s = document.createElement('style'); s.id = 'set'; document.head.append(s); } s.textContent = css as string;
  }, [icons, css] as const);
}

const SPOTS: Record<string, [string, number, number, number, number, number][]> = {
  piazza: [['street', 37, 0.1, -13.5, 0, 0], ['shops', 38, 0.1, -17, -0.35, 0.02]],
};
test.describe.configure({ mode: 'parallel' });
for (const [map, one] of Object.entries(SPOTS)) for (const spots of map === 'piazza' ? [one.slice(0, 1), one.slice(1)] : [one]) test(`hud icon sets ${map} ${spots[0][0]}`, async ({ page }) => {
  test.setTimeout(500_000);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.addInitScript(() => { (window as any).__safe = [59, 0, 59, 21]; Object.defineProperty(window, 'orientation', { value: -90 }); });
  await page.goto(`./?autostart=match&mode=tdm&size=4&map=${map}`);
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 10 && (window as any).__aural.vm.kit.ready, null, { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).__aural.bakeMs() >= 0 && (window as any).__aural.texturesReady(), null, { timeout: 90_000 });
  await page.evaluate((claw) => {
    const a = (window as any).__aural;
    for (const [id, [x, y, size]] of Object.entries(claw)) Object.assign(a.tuning.hud[id], { x, y, size, visible: true });
    a.hud.layout(); a.radar.place(); a.sim.you.godMode = true;
  }, CLAW);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/perf.json', JSON.stringify(await page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.hud-btn')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.id, [r.left, r.top, r.width]]; })))));
  for (const [name, x, y, z, yaw, pitch] of spots) for (const kit of ['bare', 'busy']) {
    
    await page.evaluate(([x, y, z, yaw, pitch, kit]) => {
      const a = (window as any).__aural, you = a.sim.you, w = you.w;
      const put = () => {
        let k = 0;
        for (const b of a.sim.actors) if (b !== you) { b.brain = null; b.cmd.buttons = 0; b.cmd.moveX = b.cmd.moveY = 0; if (b.team !== you.team && !k++) b.s.pos.set(x - Math.sin(yaw) * 14 + Math.cos(yaw) * 2, y, z - Math.cos(yaw) * 14 - Math.sin(yaw) * 2); else b.s.pos.set(-20 + 2 * b.index, 0.1, 44); b.s.prevPos.copy(b.s.pos); }
        const p = a.sim.player; p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0);
      };
      w.owned = kit === 'bare' ? 2 : 3; w.gun[0] = 0; w.slot = kit === 'bare' ? 1 : 0; a.sim.refillGuns(you); w.equipT = w.reloadT = 0;
      you.load.smokes = kit === 'bare' ? 0 : 2;
      a.setView(yaw, pitch);
      for (let i = 0; i < 10; i++) { put(); a.stepFrames(1); }
      if (kit === 'busy') { const h = a.hud; h.setToggled('ads', true); h.setToggled('crouch', true); h.setPressed('fire', true); h.setRing('reload', 0.6); h.setToggled('leanR', true); }
    }, [x, y, z, yaw, pitch, kit] as const);
    for (const [set, icons, css] of SETS) {
      await wear(page, icons, css);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `test-results/screens/icons-${map}-${name}-${kit}-${set}.png` });
    }
    await page.evaluate(() => { const h = (window as any).__aural.hud; for (const i of ['ads', 'crouch', 'leanR']) h.setToggled(i, false); h.setPressed('fire', false); });
  }
  expect(await page.locator('.hud-btn .hud-icon svg').count()).toBe(13);
});
