import { bulwark } from './bulwark';
import { brawler, rattler } from './closeRange';
import { ember } from './ember';
import { hornet } from './hornet';
import { anvil, kestrel, quill, saber, verdict } from './longRange';
import { longshot } from './longshot';
import { flicker, needle, warden } from './sidearms';
import { tempest } from './tempest';
import type { GunModel } from './types';

/** Model builders by catalog key. */
export const MODELS: Record<string, () => GunModel> = {
  rifle: tempest, pistol: ember, smg: hornet, shotgun: bulwark, sniper: longshot,
  needle, flicker, warden, rattler, brawler, quill, verdict, saber, kestrel, anvil,
};
export type { GunModel } from './types';
