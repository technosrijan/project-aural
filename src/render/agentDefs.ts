/**
 * The eight agents. Each is a figure of our own, sculpted in code in full armour, with its own body, helmet
 * and lobby manner (scripts/agents), and packed into public/agents/<file>.agent. What is here is what the rest of
 * the game needs to know about them: the name, and the colours of the hands you see in first person.
 */
export interface AgentPalette {
  /** your own arms, in first person */
  glove: number; guard: number; sleeve: number; cuff: number;
  /** the agent's own light: on the sleeve, on cards and name plates */
  glow: number;
}
/** turn: how far round from the camera it stands on a stage (radians, + to its left); its face comes back to you */
export interface AgentDef { name: string; file: string; turn: number; hands: 'slim' | 'broad'; pal: AgentPalette }

export const AGENTS: AgentDef[] = [
  // Duelist: an amp on her back and a lead that goes to eleven
  { name: 'Riff', file: 'riff', turn: 0.36, hands: 'slim', pal: { glove: 0x1a1826, guard: 0xf0edf4, sleeve: 0x4a49d8, cuff: 0xff3f9f, glow: 0xff55ad } },
  // Sentinel: a delivery rider in full riding armour
  { name: 'Tiffin', file: 'tiffin', turn: 0.36, hands: 'broad', pal: { glove: 0x262a34, guard: 0x646c7e, sleeve: 0x3f4553, cuff: 0xf29c08, glow: 0xffb431 } },
  // Controller: a raincoat with a wiper on the visor
  { name: 'Drizzle', file: 'drizzle', turn: 0.36, hands: 'slim', pal: { glove: 0x0f3f45, guard: 0xf3f2e6, sleeve: 0x129b91, cuff: 0xffd21f, glow: 0x45e0d0 } },
  // Initiator: a goalkeeper with the score on his face
  { name: 'Nilnil', file: 'nilnil', turn: 0.36, hands: 'broad', pal: { glove: 0x10162c, guard: 0xf3f2ee, sleeve: 0x1e2a52, cuff: 0x9fe01c, glow: 0xb4f03c } },
  // Duelist: a mirror ball in sunglasses
  { name: 'Hustle', file: 'hustle', turn: 0.36, hands: 'slim', pal: { glove: 0x20163a, guard: 0xc9cede, sleeve: 0x8a45f5, cuff: 0xf0b840, glow: 0xb07bff } },
  // Sentinel: a lifeguard, and a duck
  { name: 'Floatie', file: 'floatie', turn: 0.36, hands: 'broad', pal: { glove: 0x101e33, guard: 0xf6f2ea, sleeve: 0x1d3350, cuff: 0x12b3d6, glow: 0x4fd8f5 } },
  // Initiator: a photographer with a lens for a face
  { name: 'Shutter', file: 'shutter', turn: 0.36, hands: 'slim', pal: { glove: 0x1c1a20, guard: 0xfaf7f0, sleeve: 0xf0e4cb, cuff: 0xa8643a, glow: 0xffb27a } },
  // Controller: a snack machine
  { name: 'B4', file: 'b4', turn: 0.36, hands: 'broad', pal: { glove: 0x21161a, guard: 0xf7f3ea, sleeve: 0x3a2629, cuff: 0x86dcbc, glow: 0x9cf0cf } },
];
