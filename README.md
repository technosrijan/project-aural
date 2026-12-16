# Aural

An original tactical FPS built as an iPhone Home Screen web app. Milestone 1: grey-box map, movement, touch controls, debug tools.

Live build: https://technosrijan.github.io/project-aural/

## Play on iPhone

1. Open the link in Safari.
2. Share, then Add to Home Screen. Open Aural from the Home Screen icon (full screen, no browser bars).
3. Hold the phone sideways and tap Start.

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

## Layout

- `src/sim` fixed 60 Hz simulation driven by input commands, map, capsule collision
- `src/render` WebGL2 renderer, dynamic resolution, map mesh, dummies
- `src/input` touch, gyro, keyboard and mouse
- `src/hud` on-screen buttons and the layout editor
- `src/debug` overlay, frame stats, tuning panel
- `src/game` hitscan, aim slowdown, benchmark

See CREDITS.md for libraries and assets.
