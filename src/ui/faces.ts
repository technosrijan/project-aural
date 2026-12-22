import { AGENTS } from '../render/agentDefs';

/** An agent's picture (public/agents/face-*.webp, made by the "portraits" test and scripts/faces.py). */
export const faceOf = (agent: number): string => `${import.meta.env.BASE_URL}agents/face-${agent}.webp`;
/** the same, by the name a scoreboard row carries ('' for a name that isn't an agent's) */
export const faceNamed = (name: string): string => { const i = AGENTS.findIndex((a) => a.name === name); return i < 0 ? '' : faceOf(i); };
