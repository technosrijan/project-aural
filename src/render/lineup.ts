/**
 * How a squad stands in the lobby: one formation for every map, so only the street behind changes. The camera is
 * half a metre over the floor and looks ahead; you stand in front, two friends a step behind, two more behind those,
 * wider. As friends come in the whole squad stands further off, so nobody ends up behind the menu.
 */
/** the camera's height over the floor, how far ahead you stand alone (metres), how far up it looks (rad), and the lens, degrees across */
export const EYE = 0.5, AHEAD = 4.2, TILT = 0.13, STAGE_LENS = 62;
/** places: side (m, + right), behind you (m), turned in (rad); you first */
export const LINEUP: readonly (readonly [number, number, number])[] = [
  [0, 0, 0], [0.66, 0.6, -0.35], [-0.66, 0.6, 0.35], [1.2, 1.7, -0.5], [-1.18, 1.7, 0.42],
];
/** how much further off the squad stands, by how many friends are beside you */
const BACK = [0, 0.9, 1.4, 2, 2];
/** the same for part of a friend on the way in, as the squad eases back */
export const backFor = (friends: number): number => {
  const i = Math.max(0, Math.min(BACK.length - 1, Math.floor(friends))), j = Math.min(BACK.length - 1, i + 1);
  return BACK[i] + (BACK[j] - BACK[i]) * Math.min(1, Math.max(0, friends - i));
};
/** where the one in front stands across the screen (0 left, 1 right): between the daily list and the match card */
const AT = [0.487, 0.442, 0.487, 0.5, 0.515];
export const acrossFor = (friends: number): number => {
  const i = Math.max(0, Math.min(AT.length - 1, Math.floor(friends))), j = Math.min(AT.length - 1, i + 1);
  return AT[i] + (AT[j] - AT[i]) * Math.min(1, Math.max(0, friends - i));
};
