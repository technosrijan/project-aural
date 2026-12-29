import { expect, test } from 'vitest';
import { CONTROL_ICONS } from '../../src/hud/icons';
import { CONTROL_IDS } from '../../src/hud/presets';

test('every button has its icon, drawn on one grid in the button\'s own colour', () => {
  for (const id of CONTROL_IDS) {
    if (id === 'joystick') continue;
    const svg = CONTROL_ICONS[id];
    expect(svg, id).toContain('viewBox="0 0 48 48"');
    expect(svg, id).not.toMatch(/#[0-9a-f]{3}|rgba?\(|undefined|NaN/i);
    expect(svg.match(/<g/g)?.length ?? 0, id).toBe(svg.match(/<\/g>/g)?.length ?? 0);
  }
  // the gun on swap makes way for the one it would bring up (play.css)
  expect(CONTROL_ICONS.swap).toContain('class="own"');
});
