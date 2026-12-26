import type { Material } from 'three';

/**
 * Makes a material finish its colours itself. three.js only does that step (the tone mapping) for what goes straight
 * to the canvas and leaves it out for a picture that is copied there later; a thing drawn with GameRenderer.inset()
 * is copied as it is, so it has to look right already.
 */
export function finished<T extends Material>(m: T): T {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.fragmentShader = '#include <tonemapping_pars_fragment>\n' + sh.fragmentShader
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);');
  };
  m.customProgramCacheKey = () => key() + '-finished';
  return m;
}
