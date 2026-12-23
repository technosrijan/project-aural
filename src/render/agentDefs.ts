/**
 * The four agents. Each is a figure of our own, sculpted in code with its own body, face, clothes and
 * movement (scripts/agents), and packed into public/agents/<file>.agent. What is here is what the rest of
 * the game needs to know about them: the name, and the colours of the hands you see in first person.
 */
export interface AgentPalette {
  /** your own arms, in first person */
  glove: number; guard: number; sleeve: number; cuff: number;
  /** the agent's own light: on the sleeve, on cards and name plates */
  glow: number;
}
/** turn: how far round from the camera it stands on a stage (radians, + to its left); its face comes back to you */
export interface AgentDef { name: string; file: string; turn: number; pal: AgentPalette }

export const AGENTS: AgentDef[] = [
  // Entry: a teal field jacket with its collar up, a plate on one shoulder, undercut hair with a streak of light
  { name: 'Vesper', file: 'vesper', turn: 0.42, pal: { glove: 0x23252d, guard: 0x5a5f69, sleeve: 0x2a4f57, cuff: 0x1f3a42, glow: 0x46e0d2 } },
  // Scout: a rooftop courier with goggles, a wind scarf and a folded glider
  { name: 'Kite', file: 'kite', turn: 0.34, pal: { glove: 0x30333b, guard: 0xb85424, sleeve: 0x3c414d, cuff: 0xe2662a, glow: 0xffab3d } },
  // Anchor: a siege gardener in plate, with seed canisters on his back
  { name: 'Bramble', file: 'bramble', turn: 0.3, pal: { glove: 0x4a372a, guard: 0x5f665f, sleeve: 0x666848, cuff: 0x9a6236, glow: 0xb6f04a } },
  // Support: a lamplighter in white and plum, a broken ring of light behind her shoulders
  { name: 'Lumen', file: 'lumen', turn: 0.4, pal: { glove: 0x55425f, guard: 0xa88848, sleeve: 0x55425f, cuff: 0xc9a159, glow: 0xffd980 } },
];
