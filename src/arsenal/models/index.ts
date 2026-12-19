import { bulwark } from './bulwark';
import { ember } from './ember';
import { hornet } from './hornet';
import { longshot } from './longshot';
import { tempest } from './tempest';
import type { GunModel } from './types';

/** Model builders by catalog key. */
export const MODELS: Record<string, () => GunModel> = {
  rifle: tempest, pistol: ember, smg: hornet, shotgun: bulwark, sniper: longshot,
};
export type { GunModel } from './types';
