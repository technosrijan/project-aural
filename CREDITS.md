# Credits

## Assets

Every visual and sound in Aural is original to this project:

- The map is built from boxes in code (`src/sim/map.ts`).
- The grid texture is drawn at startup on a canvas (`src/render/worldMesh.ts`).
- The app icons are drawn by `scripts/make-icons.mjs`.
- The placeholder shot sound is synthesised at startup (`src/audio/audio.ts`).

No third-party images, models, fonts or sounds are used yet. Any added later must be original or CC0 and will be listed here with their source.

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

Aural is an original game. It is inspired by the tactical-shooter genre and uses no names, characters, maps, logos, sounds or UI from any existing game.
