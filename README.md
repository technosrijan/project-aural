# Aural

An original tactical FPS that runs as an iPhone Home Screen web app: no app store, no download screen, playable offline once loaded.

- **Seven modes:** Strike (plant or stop the charge), Retake, Duel, Team deathmatch, Deathmatch, Gun ladder and Practice, against bots or with friends.
- **Six maps:** Piazza, Bazaar, Relay, Kora, Cayo and Hanabi.
- **Fifteen guns**, each with its own sight, sound, recoil and three finishes, and four agents.
- **Touch and gyro**, with every button's place, size and opacity yours to set.

Live build: https://technosrijan.github.io/project-aural/

## Play on iPhone

1. Open the link in Safari.
2. Share, then Add to Home Screen. Open Aural from the Home Screen icon (full screen, no browser bars).
3. Hold the phone sideways and tap Play.

## Controls

| Input | Touch | Desktop |
| --- | --- | --- |
| Move | Left thumb anywhere on the left side (floating joystick) | WASD |
| Look | Drag anywhere else | Click to lock the mouse, then move it |
| Fire | FIRE button (keep dragging it to aim) | Left mouse |
| Jump | JUMP | Space |
| Aim (zoom) | AIM toggles | Right mouse, Q or E |
| Walk | WALK toggles | C toggles, or hold Shift |
| Settings and tuning | ⚙ | P |
| Debug overlay | ƒ | ` |

## Develop

```sh
npm install
npm run dev          # http://localhost:5173/project-aural/ (also on your LAN)
npm test             # movement unit tests
npm run build
npx playwright install webkit && npm run test:e2e   # WebKit smoke tests + scripted perf run
```

`?autostart` skips the start screen. `?bench=auto&seconds=60` runs the benchmark on load and leaves the result in `window.__aural.bench`.

## How it is put together

- `src/sim` the game itself: a fixed 60 Hz simulation driven by input commands (maps, collision, guns, bots, modes, economy). It never touches the screen, so tests and friends' matches run the same code
- `src/render` the WebGL2 picture: one world shader, texture arrays, light baked per vertex, agents, first-person guns, effects
- `src/world` how a town is built: facades, shopfronts, signs, cover, planting, and the baked light files
- `src/ui`, `src/hud` lobby, settings, and everything on screen in a match (`src/ui/play.css`)
- `src/input` touch, gyro, keyboard and mouse
- `src/audio` every sound, made in code
- `src/net` matches with friends, phone to phone
- `src/arsenal` the guns' numbers and looks
- `src/platform`, `src/debug` iPhone specifics, benchmark, performance check, tuning panel
- `scripts` what is made ahead of time: guns (Blender), agents, textures, skies, light

After changing a map or anything that builds one, bake its light again: `node scripts/bakeLight.ts <map> 96`. A test fails if you forget.

See CREDITS.md for libraries and assets.
