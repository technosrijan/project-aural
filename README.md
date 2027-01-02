# Aural

An original tactical FPS that runs as an iPhone Home Screen web app: no app store, no download screen, playable with no internet once it has been opened and saved.

- **Seven modes:** Strike (plant or stop the charge), Retake, Duel, Team deathmatch, Deathmatch, Gun ladder and Practice, against bots or with friends.
- **Bots that play the mode:** they go with you to the site you pick, defuse and cover each other, guard a plant and clear out before it goes off. Easy, Normal and Hard aim, react and team up differently; they hear and see only what a person there could.
- **Eight maps:** Piazza, Bazaar, Relay, Kora, Cayo, Hanabi, Jantar (Jaipur: the Jantar Mantar and the Hawa Mahal) and Taj (Agra: the forecourt of the Taj Mahal).
- **Fifteen guns**, each with its own sight, sound, recoil and three finishes.
- **Eight agents**, all in full armour, no faces: Riff (guitar gear), Tiffin (delivery rider), Drizzle (raincoat), Nilnil (goalkeeper), Hustle (mirror ball), Floatie (lifeguard), Shutter (photographer) and B4 (snack machine). They move the same and are hit the same; each has a look and a lobby animation of their own.
- **Friends:** a four-letter code or a QR picture, phone to phone, with no account and no server of ours. Someone who drops out mid-match can come straight back: a bot plays for them meanwhile.
- **Touch and gyro**, with every button's place, size and opacity yours to set.

Live build: https://technosrijan.github.io/project-aural/

## Play on iPhone

1. Open the link in Safari.
2. Share, then Add to Home Screen. Open Aural from the Home Screen icon (full screen, no browser bars).
3. The first time, leave it open in the lobby with internet for a minute: the whole game (about 15 MB, every map) is saved on the phone, and from then on it opens and plays against bots with no internet. Settings, Performance says when it is ready. iPhones keep a Home Screen app's storage apart from Safari's, so open it from the icon.
4. Hold the phone sideways and tap Play.

Each time the game opens it asks whether there is a newer version, and if there is, it asks you to update before you play. With no internet, or no answer within three seconds, you play the version you have. An app you come back to asks again in the lobby, never under a match or in a friend's room.

## Controls

| Input | Touch | Desktop |
| --- | --- | --- |
| Move | Left thumb anywhere on the left side (floating joystick) | WASD |
| Sprint | Push the joystick past its edge | F |
| Look | Drag anywhere else, or tilt with gyro on | Click to lock the mouse, then move it |
| Fire | Right fire button (keep dragging it to aim), or the left one | Left mouse |
| Aim | AIM (keep swiping on it to look) | Right mouse or Z |
| Jump, crouch | Their buttons | Space, left Ctrl |
| Peek left, right | Their buttons | Q, E |
| Walk quietly | WALK | C, or hold left Shift |
| Reload, swap gun | Their buttons | R, X (or 1 and 2) |
| Smoke | Its button | G |
| Plant, defuse | The button that appears | Hold V |
| Shop | Its button, in the buy phase | B |
| Settings | ⚙ | P |

Settings, Controls, "Fire button aims" makes the right, the left or both fire buttons aim down sights as they fire
(`src/input/fireAim.ts`): off by default. Snipers have their own, "Fire button scopes in", on for both as the game comes: hold to
scope in, let go to shoot. "Swipe on the aim button", on too, turns the view while a finger is down on AIM.

Settings, Graphics is four choices: quality, frame rate, anti-aliasing and auto-adjust (`src/game/graphics.ts` says what each stands for).
Anti-aliasing comes with High and Ultra where WebGPU draws. With WebGL it costs an iPhone many frames, so there it is off until the player
switches it on (`drawnAs`, `tuning.render.msaaGl`).

A pick stays as it is through a match. Auto-adjust, off as the game comes, lets a phone that can't keep up lower the picture first and the
frame rate after, and come back (`src/game/autoTune.ts`). A new phone gets its first pick by timing a few pictures in the lobby, once.

Below them, "Drawn with" shows which engine draws. Aural asks the phone as it opens (`src/gpu/engine.ts`) and loads only that one: WebGPU wherever it runs, WebGL everywhere else, or where the player picked it (`tuning.render.webgl`; `?webgpu=0` or `1` for one visit, `late` to start on WebGL and change over). The loading screen stays until it has drawn the lobby.

On a WebGPU phone three.js still writes the shaders, so it keeps a 16 pixel WebGL canvas that makes a few small pictures while the game loads and never draws a frame; the map's paint, its shadows and the shaders themselves go to WebGPU alone (`src/gpu/listen.ts`, `rawLevels`, `GpuDrawer.sun`). If WebGPU fails as it starts, WebGL is loaded behind the same loading screen. If it stops later, `changeEngine` in `src/main.ts` covers the game with a plain screen, a match alone stands still, WebGL gets everything it needs, and both go on. With friends the match runs on underneath. What went wrong is remembered per version: a start that took the page down begins on WebGL once, and a second failure keeps the phone on WebGL until the next version or until WebGPU is picked again. `tests/e2e/webgpu.spec.ts` checks all of that with a pretend chip; whether both pictures match can only be seen on a real one, which is what the `gpu/` branches are for.

Settings, Interface, Customize moves and resizes every button and styles the crosshair.

## Develop

```sh
npm install
npm run dev          # http://localhost:5173/project-aural/ (also on your LAN)
npm test             # the rules, movement, guns, bots, maps and netcode, without a browser
npm run build
npx playwright install webkit && AURAL_TEST_PAGE=1 npm run build && npm run test:e2e   # the game in WebKit at iPhone size, with pictures
```

Add to the address: `?autostart` skips the lobby, `?autostart=match&mode=tdm` goes straight into a match, `?map=kora` picks a map, `?bench=auto&seconds=60` runs the benchmark on load.

The browser tests reach into the game through `window.__aural`. Only `npm run dev` and a build with `AURAL_TEST_PAGE=1` have it; what goes live doesn't, and the build stops if it does.

`net-test.html` links two browsers and nothing else. Only the browser tests open it, so only their build has it (`AURAL_TEST_PAGE=1 npm run build`).

Every push to `main` runs the unit tests and the build and then goes live; the WebKit tests run beside it. A push to `ci/quick-<words>` runs only the browser tests whose names match (dashes read as spaces) and leaves their pictures in the branch `ci-shots-<words>`; any other `ci/` branch runs them all. Neither goes live. A short name and a `|` in front of the words (`ci/quick-ab|glass.spec`) keeps runs apart, and the pictures of the same words still replace each other. Delete a test branch when you are done with it.

A failing test on a `ci/` branch doesn't fail its run, because every failed run mails the owner. So **read the jobs, not the run**, which says success either way: `gh api repos/technosrijan/project-aural/actions/runs/<id>/jobs -q '.jobs[]|[.name,.conclusion]|@tsv'`. On `main` a failure still fails the run, blocks going live and mails. Type check, unit tests and build are quicker on your own machine: run them before pushing a test branch.

## How it is put together

- `src/sim` the game itself: a fixed 60 Hz simulation driven by input commands (maps, collision, guns, bots, modes, economy). It never touches the screen, so tests and friends' matches run the same code
- `src/render` the WebGL2 picture: one world shader, texture arrays, light baked per vertex, agents, first-person guns, effects
- `src/gpu` the same picture through WebGPU, on every phone that has it: it draws three.js's scenes itself, with the game's own shaders turned from GLSL into WGSL (`glsl2wgsl.ts`)
- `src/world` how a town is built: facades, shopfronts, signs, cover, planting, and the baked light files
- `src/ui`, `src/hud` lobby, settings, and everything on screen in a match (`src/ui/play.css`)
- `src/input` touch, gyro, keyboard and mouse
- `src/audio` every sound, made in code; `keeper.ts` starts it again when a call, another app or the phone has cut it off
- `src/net` matches with friends: the host's phone runs the match, the others predict their own moves. Whatever another phone sends goes through `clean.ts` before the game believes it
- `src/arsenal` the guns' numbers and looks
- `src/platform/update.ts` the copy of the game a phone keeps, and the question before a newer one (see below); `public/sw.js` hands that copy out. `tests/e2e/offline.spec.ts` starts every map with the server gone, and fails if a file of the build isn't saved; `tests/e2e/update.spec.ts` updates from one version to the next, on good lines and bad ones
- `src/game` graphics and frame rate for the phone, even frame pacing, camera feel, aim help, the benchmark and the performance check
- `src/platform`, `src/debug` iPhone specifics, frame timing, performance overlay. `src/platform/trouble.ts` is what a player sees when something goes wrong: nothing for one error, a card with "Start again" when the game can't go on
- `scripts` what is made ahead of time: guns (Blender), agents, textures, skies, light; and `licences.ts`, the text behind Settings, Interface, "Credits and licences"

What a player keeps is in the browser's storage under `aural.`: progress (`src/ui/profile.ts`) and settings (`src/config/tuning.ts`). Guns and movement are the same for everyone: their numbers are in the code (`src/arsenal/catalog.ts`, `defaultTuning()`), no page changes them, and none is read from a phone or a save file (`sameForAll()`). Progress and settings are read with care: a damaged part starts again and the rest stays.

Where the lobby stands on a map is one line in its look, `lobby: [x, floor height, z, yaw]`: a spot in its streets with the best sight behind, the camera half a metre up and your agent 4.2 m ahead (`tests/unit/lobby.test.ts` says if anything is in the way).

After changing a map or anything that builds one, bake its light again: `node scripts/bakeLight.ts <map> 96`. A test fails if you forget.

How each gun reloads is told in `src/arsenal/reloads.ts`: where the gun, both hands and each moving part are at each moment, and which sound belongs to which movement. `src/render/reloadPlay.ts` plays it, with a glove whose fingers close on whatever they hold (`src/render/handPose.ts`) and a forearm that follows the hand, so no wrist bends further than one can (`src/render/forearm.ts`); `tests/unit/reloadArms.test.ts` measures that in every frame of every reload, and `tests/unit/reloadTouch.test.ts` that nothing opens, drops or slams shut without a cause and that no arm runs through a magazine or the other arm. Its pieces come from `scripts/guns/reload.py`. A reload always takes as long as the gun's numbers say. The Bulwark takes its shells one at a time (`src/arsenal/shells.ts`): each counts as it goes in, and the trigger ends the reload with what is loaded.

An agent is sculpted in code (`scripts/agents/<name>.cpp`, from the shared kit in `street.hpp` and `hard.hpp`): `suit.sh <name>` builds it at three levels of detail, `suitview.py` shows it holding any gun, and `ship.py <name>` puts it in the game. The lobby's full figure is a file of its own, fetched only for whoever stands there. Arms and head are bent round whatever gun an agent holds while the game runs (`hold` in `src/render/agents.ts`); the hands are closed on each gun ahead of time (`grasps.sh`, then `grips.py`), once per build, slim and broad, so a new gun needs that run and no new animation. The four agents before these (Vesper, Kite, Bramble and Lumen) are in the history up to commit 9b09ce4.

## A new version

Every build writes `version.json` (`scripts/version.ts`): when it was built, and a fingerprint of each file. The page carries its own time and the code that compares the two, `src/platform/update.ts`, which `vite.config.ts` puts straight into `index.html`. So it runs before the game's own code arrives, and a release whose code is broken can still be replaced. The later build is the newer one: to go back, push the older code again and every phone updates to it.

The files that changed come down six at a time, each checked against its fingerprint, and only when the last one is in does the phone switch over. `public/sw.js` has no list of its own and should hardly ever change. Every push to `main` is a new version that players are asked to take, whatever it changes, so put small things together.

## The icon and the loading screen

`python3 scripts/make-brand.py <folder>` makes the icons, the loading screen's picture and the launch pictures iOS shows before the page has painted, from the owner's two source pictures. iOS keeps an icon until the app is added to the Home Screen again, and a newly added app starts with empty storage: Settings, Save data backs a player's progress up to one file (through the share sheet, since a plain download traps a Home Screen app) and restores it; a new install offers the same on its first screen.

`src/ui/screen.ts` is the one place that decides which screen is up. Whoever opens or closes a screen says so there; the page's look and the frame loop follow it.

## How fast it runs

The target is 60 frames a second on an iPhone 15. Settings, Performance has a 60-second benchmark and a check that times each part of the picture; both give figures to copy. In a shader, a `flat` value has to be the same at all three corners of its triangle (`tests/unit/corners.test.ts`): the browser is told to read it off the first one, which spares Apple's chips a rewritten list of triangles. When adding to the picture, look at pixel cost first: on that phone shading pixels costs more than triangles do. What nobody can see isn't drawn: with Settings over it the lobby or the match stands still on the screen, a lobby nobody touches runs at half speed, and its sound sleeps.

A web app on iPhone can't go past 60 frames a second, use Metal directly, or use the Taptic Engine freely, and friends' phones connect directly, so two strict mobile networks can refuse the connection. The game says so on both phones, and a relay gets round it: `src/net/relay.txt` holds one address that answers with a relay's servers (empty: none).

See CREDITS.md for libraries and assets.
