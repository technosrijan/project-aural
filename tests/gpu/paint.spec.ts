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
      const still = () => { for (const o of all) o.skeleton.update = () => {}; }, none = () => {};
      const overlay = { scene: a.vm.scene, camera: a.vm.camera };
      const time = (m: number, before: () => void, ov: any) => { done(); const t = performance.now(); for (let i = 0; i < m; i++) { before(); g.render(ov); } done(); return (performance.now() - t) / m; };
      const t: Record<string, number[]> = {}, add = (k: string, v: number) => (t[k] ??= []).push(v);
      const shot = () => { const w = g.width, h = g.height, b = new Uint8Array(w * h * 4); g.render(overlay); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      const apart = (A: Uint8Array, B: Uint8Array) => { let far = 0, n = 0; for (let q = 0; q < A.length; q++) { const d = Math.abs(A[q] - B[q]); if (d) n++; far = Math.max(far, d); } return `${far} at ${n}`; };
      for (let q = 0; q < 6; q++) add('before: now', time(30, none, overlay));
      off(); const A = shot(), A2 = shot();
      // poses as numbers handed over with the draw
      const orig = new Map<any, any>();
      const bones = async (on: boolean) => { for (const o of all) { const m = o.material, k = o.skeleton; if (!orig.has(m)) orig.set(m, m.onBeforeCompile); const was = orig.get(m);
        m.onBeforeCompile = on ? (sh: any, rr: any) => { was(sh, rr); sh.uniforms.uBones = { value: k.boneMatrices.subarray(0, k.bones.length * 16) };
          sh.vertexShader = sh.vertexShader.replace('#include <skinning_pars_vertex>', `#ifdef USE_SKINNING\nuniform mat4 bindMatrix;\nuniform mat4 bindMatrixInverse;\nuniform mat4 uBones[${k.bones.length}];\nmat4 getBoneMatrix(const in float i) { return uBones[int(i)]; }\n#endif`); } : was;
        m.needsUpdate = true; } g.render(overlay); done(); await new Promise((ok) => setTimeout(ok, 300)); };
      res.bones = all[0].skeleton.bones.length; res.maxU = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS);
      await bones(true); const B = shot(); res[name + ' pictures: twice the same way, and the new way'] = [apart(A, A2), apart(A, B)];
      for (let q = 0; q < 6; q++) add('uniform bones', time(30, none, overlay));
      off(); still(); for (let q = 0; q < 6; q++) add('still', time(30, none, overlay)); off();
      const ways: any = { now: [null, false], split: [{}, true], early: [{ X_EARLY: 1 }, false], 'split+early': [{ X_EARLY: 1 }, true], light: [{ LIGHT: 1 }, true], '-shadow': [{ X_NOSHADOW: 1 }, false], '-macro': [{ X_NOMACRO: 1 }, false], '-under': [{ X_NOUNDER: 1 }, false], '-grain': [{ X_NOGRAIN: 1 }, false], '-edge': [{ X_NOEDGE: 1 }, false], flat: [{ X_FLAT: 1 }, false] };
      for (let round = 0; round < 9; round++) for (const [k, [defs, split]] of Object.entries(ways) as any) { await a.world.tryPaint(defs, split, (m: any) => g.ready(m)); time(6, none, overlay); add('u ' + k, time(40, none, overlay)); }
      await a.world.tryPaint(null, false, (m: any) => g.ready(m));
      for (let round = 0; round < 7; round++) { add('real frames, uniform', (() => { put(); done(); const s = performance.now(); a.stepFrames(24); done(); return (performance.now() - s) / 24; })()); }
      await bones(false);
      for (let round = 0; round < 7; round++) { add('real frames, now', (() => { put(); done(); const s = performance.now(); a.stepFrames(24); done(); return (performance.now() - s) / 24; })()); }
      const S = (l: number[]) => [...l].sort((p, q) => p - q);
      res[name] = Object.fromEntries(Object.keys(t).map((k) => [k, `${S(t[k])[0].toFixed(2)} ${S(t[k])[3].toFixed(2)}`])); res[name].skins = all.length;
    }
    return res;
  }, [spots] as any);
  console.log('PAINT ' + map + ' ' + JSON.stringify(out, null, 1).replace(/\n */g, '\nPAINT  '));
});
