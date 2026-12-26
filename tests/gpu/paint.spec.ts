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
    const skins = (): any[] => { const l: any[] = []; g.scene.traverseVisible((o: any) => { if (o.isSkinnedMesh) l.push(o); }); return l; };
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
      const all = skins(), proto = Object.getPrototypeOf(all[0].skeleton).update;
      const off = () => { for (const o of all) { delete o.skeleton.update; if (o.skeleton.first) o.skeleton.boneTexture = o.skeleton.first; } };
      const early = () => { for (const o of all) { const k = o.skeleton; if (!k.boneTexture) k.computeBoneTexture(); k.first ??= k.boneTexture; proto.call(k); r.initTexture(k.boneTexture); k.update = () => {}; } };
      let n = 0;
      // each pose into a texture the chip isn't reading from any more
      const ring = (size: number, first: boolean) => () => { n++; for (const o of all) { const k = o.skeleton; if (!k.boneTexture) k.computeBoneTexture(); k.first ??= k.boneTexture;
        k.ring ??= Array.from({ length: 6 }, () => { const t = k.first.clone(); t.image = { ...k.first.image }; t.needsUpdate = true; return t; });
        k.boneTexture = k.ring[n % size]; proto.call(k); if (first) r.initTexture(k.boneTexture); k.update = () => {}; } };
      const still = () => { for (const o of all) o.skeleton.update = () => {}; };
      const none = () => {};
      const overlay = { scene: a.vm.scene, camera: a.vm.camera };
      const time = (m: number, before: () => void, ov: any) => { done(); const t = performance.now(); for (let i = 0; i < m; i++) { before(); g.render(ov); } done(); return (performance.now() - t) / m; };
      const t: Record<string, number[]> = {}, add = (k: string, v: number) => (t[k] ??= []).push(v);
      // the gun without its own clear of the depth: what the clear itself costs (the picture is wrong)
      const noClear = () => { const was = r.clearDepth; r.clearDepth = () => {}; return () => { r.clearDepth = was; }; };
      for (let round = 0; round < 9; round++) {
        await new Promise((ok) => setTimeout(ok, 30)); off(); time(6, none, overlay);
        for (const [k, f] of [['now', none], ['first', early], ['ring3', ring(3, false)], ['ring3 first', ring(3, true)], ['ring6 first', ring(6, true)], ['still', still]] as any) { off(); time(3, f, overlay); add(k, time(30, f, overlay)); }
        off(); const u = noClear(); add('now, depth kept', time(30, none, overlay)); u(); add('now, no gun', time(30, none, null));
        still(); add('still, no gun', time(30, none, null)); const v = noClear(); add('still, depth kept', time(30, none, overlay)); v(); off();
        all.forEach((o: any) => { o.visible = false; }); add('no figures', time(30, none, overlay)); all.forEach((o: any) => { o.visible = true; });
        g.forceScale = 0.05; add('tiny now', time(30, none, null)); still(); add('tiny still', time(30, none, null)); g.forceScale = 0; off();
      }
      // three pictures of the same moment have to be one and the same
      const shot = () => { const w = g.width, h = g.height, b = new Uint8Array(w * h * 4); g.render(overlay); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      off(); const A = shot(); ring(3, true)(); const B = shot(); off(); let far = 0; for (let q = 0; q < A.length; q++) far = Math.max(far, Math.abs(A[q] - B[q])); res[name + ' ring picture differs by'] = far;
      const S = (l: number[]) => [...l].sort((p, q) => p - q);
      res[name] = Object.fromEntries(Object.keys(t).map((k) => [k, `${S(t[k])[0].toFixed(2)} ${S(t[k])[3].toFixed(2)}`])); res[name].skins = all.length;
    }
    return res;
  }, [spots] as any);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
