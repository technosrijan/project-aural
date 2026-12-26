import type { Material } from 'three';

/**
 * Makes a material ready for GameRenderer.inset(), which draws it antialiased and copies it to the screen as it is.
 *
 * It finishes its colours itself: three.js only does that step (the tone mapping) for what goes straight to the
 * canvas. And along an edge it is read inside the triangle (centroid): an antialiased edge is otherwise painted with
 * numbers from just past it, which on a gun's small bevels came out as bright specks.
 */
export function finished<T extends Material>(m: T): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  const inside = (s: string): string => s
    .replace(/#include <normal_pars_(vertex|fragment)>/, 'varying vec3 vNormal;')
    .replace(/^(\s*)varying /gm, '$1centroid varying ');
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.vertexShader = inside(sh.vertexShader);
    sh.fragmentShader = '#include <tonemapping_pars_fragment>\n' + inside(sh.fragmentShader)
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);');
  };
  m.customProgramCacheKey = () => key() + '-finished';
  return m;
}
