import { test } from '@playwright/test';

/** Times the match picture on a real Apple graphics chip (GitHub's Mac), one way of painting against another. */
const SPOTS: Record<string, [string, number, number, number, number, number][]> = {
  hanabi: [['spawn', 0, 0.1, 40, 0, 0.05], ['lane', -3.5, 0.1, 38, 0, 0.03]],
  piazza: [['mid-street', 0, 0.1, 18, 0, 0.03], ['a-site', -19.5, 0.1, -33.5, 0.93, 0]],
  taj: [['forecourt', -4, 0.1, 27.5, -0.05, 0.14], ['west-bazaar', -36.5, 0.1, 6, -1.35, 0.08]],
  jantar: [['spawn', 9, 0.1, 45, 0.25, 0.08]],
};
const WAYS: [string, Record<string, number> | null, boolean][] = [
  ['now', null, false], ['split', {}, true], ['early', { X_EARLY: 1 }, false], ['split+early', { X_EARLY: 1 }, true], ['light', { LIGHT: 1 }, true],
  ['-shadow', { X_NOSHADOW: 1 }, false], ['oneshadow', { X_ONE: 1 }, false], ['-macro', { X_NOMACRO: 1 }, false], ['-under', { X_NOUNDER: 1 }, false], ['-grain', { X_NOGRAIN: 1 }, false], ['-edge', { X_NOEDGE: 1 }, false], ['flat', { X_FLAT: 1 }, false],
];
for (const [map, spots] of Object.entries(SPOTS)) test(`paint cost ${map}`, async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 852, height: 393 });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
  await page.goto(`./?${process.env.MODE ?? 'autostart'}&map=${map}`);
  await page.waitForFunction(() => (window as any).__aural?.stats.totalFrames > 5 && (window as any).__aural.bakeMs() >= 0 && (window as any).__aural.texturesReady(), null, { timeout: 120_000 });
  await page.waitForTimeout(4000); // the sharp set
  const out = await page.evaluate(async ([spots]) => {
    const a = (window as any).__aural, g = a.gfx, r = g.renderer, gl: any = r.getContext(), px = new Uint8Array(4);
    a.sim.you.godMode = true; a.lookAs(0); a.stepFrames(1);
    const skins = () => { const l: any[] = []; g.scene.traverseVisible((o: any) => { if (o.isSkinnedMesh) l.push(o); }); return l; };
    const res: any = { gpu: g.gpuName, size: `${g.width}x${g.height}`, samples: g.rt.samples };
    // every call that could end a pass, between the draws, in one real frame
    const trace = () => {
      const log: string[] = [], undo: (() => void)[] = []; let draws = 0;
      const flush = () => { if (draws) log.push(`${draws} draws`); draws = 0; };
      for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = gl[k], own = Object.hasOwn(gl, k); gl[k] = (...x: any[]) => { draws++; return f.apply(gl, x); }; undo.push(() => { if (own) gl[k] = f; else delete gl[k]; }); }
      for (const k of ['texSubImage2D', 'texImage2D', 'texSubImage3D', 'bufferSubData', 'bufferData', 'bindFramebuffer', 'clear', 'blitFramebuffer', 'invalidateFramebuffer', 'framebufferTexture2D', 'generateMipmap', 'readPixels', 'flush', 'finish', 'fenceSync', 'clearBufferfv']) {
        const f = gl[k], own = Object.hasOwn(gl, k); gl[k] = (...x: any[]) => { flush(); const say = k + (k === 'bindFramebuffer' ? (x[1] ? ' rt' : ' screen') : k === 'clear' ? ' ' + x[0] : k.startsWith('texSub') ? ` ${x[4]}x${x[5]}` : ''); if (log[log.length - 1]?.startsWith(say)) { const m = / x(\d+)$/.exec(log[log.length - 1]); log[log.length - 1] = say + ' x' + ((m ? +m[1] : 1) + 1); } else log.push(say); return f.apply(gl, x); }; undo.push(() => { if (own) gl[k] = f; else delete gl[k]; }); }
      a.stepFrames(1); flush(); undo.reverse().forEach((u) => u()); return log.join(' | ');
    };
    const done = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (const [name, x, y, z, yaw, pitch] of spots as any) {
      const p = a.sim.player, put = () => { p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); a.setView(yaw, pitch); };
      put(); a.stepFrames(3); res[name + ' frame'] = trace();
      // the bones go up before anything is drawn, instead of among the draws
      const early = () => { for (const o of skins()) { const s = o.skeleton; if (!s.boneTexture) s.computeBoneTexture(); delete s.update; s.update(); r.initTexture(s.boneTexture); s.update = () => {}; } };
      const late = () => { for (const o of skins()) delete o.skeleton.update; };
      const overlay = { scene: a.vm.scene, camera: a.vm.camera };
      const time = (n: number, before: () => void, ov: any) => { done(); const t = performance.now(); for (let i = 0; i < n; i++) { before(); g.render(ov); } done(); return (performance.now() - t) / n; };
      const t: Record<string, number[]> = {}, add = (k: string, v: number) => (t[k] ??= []).push(v);
      const all = skins();
      for (let round = 0; round < 7; round++) {
        await new Promise((ok) => setTimeout(ok, 30)); time(6, late, overlay); add('now', time(40, late, overlay)); add('bones first', time(40, early, overlay)); late();
        add('now, no gun', time(40, late, null)); add('bones first, no gun', time(40, early, null)); late();
        all.forEach((o) => { o.visible = false; }); add('no figures', time(40, late, overlay)); add('no figures, no gun', time(40, late, null)); all.forEach((o) => { o.visible = true; });
        for (const [k, vis] of [['real frames', true], ['real frames, no figures', false]] as any) {
          for (const o of a.world.mesh.parent.children) if (o.name === 'agents') o.scale.setScalar(vis ? 1 : 1), (o.userData.no = !vis);
          const vs = a.world.mesh.parent.children.filter((o: any) => o.name === 'agents'), was = vs.map((o: any) => o.layers.mask); if (!vis) vs.forEach((o: any) => o.traverse((q: any) => q.layers.set(5)));
          put(); done(); const s = performance.now(); a.stepFrames(24); done(); add(k, (performance.now() - s) / 24); if (!vis) vs.forEach((o: any) => o.traverse((q: any) => q.layers.set(0))); void was;
        }
      }
      const S = (l: number[]) => [...l].sort((p, q) => p - q);
      res[name] = Object.fromEntries(Object.keys(t).map((k) => [k, `${S(t[k])[0].toFixed(2)} ${S(t[k])[3].toFixed(2)}`])); res[name].skins = all.length;
    }
    return res;
  }, [spots] as any);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
