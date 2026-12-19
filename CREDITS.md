# Credits

## Assets

Every visual and sound in Aural is original to this project:

- The map is built from boxes in code (`src/sim/map.ts`).
- The grid texture is drawn at startup on a canvas (`src/render/worldMesh.ts`).
- The app icons are drawn by `scripts/make-icons.mjs`.
- The placeholder shot sound is synthesised at startup (`src/audio/audio.ts`).

Third-party assets (all CC0 1.0, public domain):

| Asset | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) (free standard version) | Quaternius | CC0 1.0 | The agents' base bodies and hair. Colours, armour and gear are original (`src/render/agentDefs.ts`) |
| [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) (free standard version) | Quaternius | CC0 1.0 | The agents' animations |

The packs as downloaded are in `assets-src/`; `scripts/bakeAgents.ts` turns them into the files in `public/agents/`. Any other asset added later must be original or CC0 and will be listed here.

## Libraries

| Library | Licence | Why |
| --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) | MIT | Rendering |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | MIT | Collision queries for the player capsule and hitscan |
| [lil-gui](https://github.com/georgealways/lil-gui) | MIT | Live tuning panel (about 30 kB; writing an equivalent panel by hand is not worth it) |
| [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) / Workbox | MIT | Manifest and offline service worker |
| [Vite](https://vitejs.dev), [TypeScript](https://www.typescriptlang.org) | MIT, Apache-2.0 | Build |
| [Vitest](https://vitest.dev) | MIT | Unit tests for the movement code (dev only) |
| [Playwright](https://playwright.dev) | Apache-2.0 | WebKit smoke tests and the scripted perf run (dev only) |
| [glTF Transform](https://gltf-transform.dev), [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | Baking the agent files (dev only); meshopt decoding ships with three.js |

Aural is an original game. It is inspired by the tactical-shooter genre and uses no names, characters, maps, logos, sounds or UI from any existing game.

## Font
- Chakra Petch by Cadson Demak, SIL Open Font License 1.1 (public/fonts/OFL-ChakraPetch.txt). Latin 500, 600 and 700 weights, from the @fontsource/chakra-petch package.
