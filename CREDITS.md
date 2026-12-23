# Credits

## Assets

Apart from the packs listed below, every visual and sound in Aural is original to this project:

- The towns are built in code (`src/world`), from textures painted by `scripts/bakeTextures.ts` and skies painted by `scripts/sky`.
- The guns, gloves and sights are modelled by the Blender scripts in `scripts/guns`.
- The agents are original: their bodies, helmets, armour and lobby manners are made in code (`scripts/agents`).
- The app icon and the loading screen come from two pictures the owner generated, cut and framed by `scripts/make-brand.py`; the interface and its icons by hand (`src/hud/icons.ts`, `src/ui`).
- Every sound is synthesised (`src/audio`).

Third-party assets (all CC0 1.0, public domain):

| Asset | Author | Licence | Used for |
| --- | --- | --- | --- |
| [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) (free standard version) | Quaternius | CC0 1.0 | How a body bends: the joints' weights and the skeleton our own agents are fitted to. None of its shapes are shown |
| [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) (free standard version) | Quaternius | CC0 1.0 | The agents' animations |

The packs as downloaded are in `assets-src/`; the figures you play as are our own, sculpted in code by `scripts/agents` (it takes only the skeleton, the way skin follows bones, and the animation clips from the packs) into `public/agents/`. Any other asset added later must be original or CC0 and will be listed here.

## Libraries

| Library | Licence | Why |
| --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) | MIT | Rendering |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | MIT | Collision queries for the player capsule and hitscan |
| [lil-gui](https://github.com/georgealways/lil-gui) | MIT | Live tuning panel (about 30 kB; writing an equivalent panel by hand is not worth it) |
| [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) / Workbox | MIT | Manifest and offline service worker |
| [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1) | MIT | Signing the messages that let two phones find each other |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | MIT | The join code as a QR picture |
| [Vite](https://vitejs.dev), [TypeScript](https://www.typescriptlang.org) | MIT, Apache-2.0 | Build |
| [Vitest](https://vitest.dev) | MIT | Unit tests (dev only) |
| [Playwright](https://playwright.dev) | Apache-2.0 | WebKit smoke tests and the scripted perf run (dev only) |
| [glTF Transform](https://gltf-transform.dev), [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | Baking the agent files (dev only); meshopt decoding ships with three.js |

Aural is an original game. It is inspired by the tactical-shooter genre and uses no names, characters, maps, logos, sounds or UI from any existing game.

## Font
- Chakra Petch by Cadson Demak, SIL Open Font License 1.1 (public/fonts/OFL-ChakraPetch.txt). Latin 500, 600 and 700 weights, from the @fontsource/chakra-petch package.
