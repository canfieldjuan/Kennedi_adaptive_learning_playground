# Sparkle Snakes 3D

On Playground Home tap the blue **Sparkle Snakes 3D** button. The original
Sparkle Snakes remains beside it. The [arcade blueprint](../docs/sparkle-snakes-blueprint.md)
describes the game. The normal Playground build puts the separate Vite
page at `prototype/index.html` and loads its assets only on launch.

## Play

From `learning-playground` after `npm ci`, run `npm run snakes`. For a built
preview run `npm run snakes:build` and `npm run snakes:preview -- --port 4478`.
Open the printed URL. Append `?perf` to see timing and a Boss preview shortcut.

Choose a color, press Play, steer with the lower-left stick or touch a point
relative to the center. Desktop also accepts a mouse drag or the arrow keys.
The snake keeps moving after release. Collect glowing pearls and bite weaker
snakes. Compare the level above each head with your gold level. Green means
edible, an equals sign means a tie and a red exclamation mark warns of danger.
Follow a moving tail to eat successive portions before the rival escapes.
Take its head first to turn the rest into a still trail of glowing bites.
Pause to resume, choose Skins or tap the house to return to the Playground.
The house is also available on the picker, result and break screens.
Use the full Playground build to test that trip. The standalone server only
serves the game. Time in the picker does not count toward the play allowance. At zero, watch the dragon duel. A tie goes to the player.

This first study keeps the player moving after a head hit for a full round of
measurements. A mid-body bite closes the gap. Bite damage costs body length
and feeding speeds recovery. Skins share a model with different colors, horn
finishes and back markings. Only the selected look persists, separate from
the existing snake game. A last-result gallery and final game balance are
outside this proof. The shared Playground session clock applies on the same
origin. A standalone preview origin has separate browser storage.

## Measure

Use a built preview. On a trusted test network, a LAN preview can be served
with `npm run snakes:preview -- --host <computer-LAN-IP> --port 4478`. On the
iPad open the printed network URL in Safari. Test portrait and landscape.
Record the device model, iPadOS version, launch time and control response.
Compare a cold start and reload, a busy late round and a full dragon clash.
Check whether steering stutters or the device warms up over repeated rounds.

The optional overlay reports rendered frames per second, the 95th percentile
frame interval over each sample window, Babylon draw calls and milliseconds
from navigation to the first scene submission. It excludes warmup from
frame samples. The load number is a local indicator, not a screen-paint
measurement. Statistics stay in memory. Aim for 60 fps (about 17 ms per
frame). Compare on the target device before drawing conclusions.

## Reproduce the checks

- `npx vitest run tests/sparkle-3d.test.ts` checks scoring, bites and the timer.
- `node prototype/check.mjs http://localhost:4478/` uses Playwright Chromium
  against the built preview. It writes settings to a disposable context only.
  Add `--round` for a full round, or set `CAPTURES` to a screenshot directory.
  On Linux with local Chrome and desktop OpenGL, `SNAKES_GL=desktop` selects it.
- `blender --background --factory-startup --python-exit-code 1 --python design-source/sparkle-3d/sculpt.py`
  regenerates the GLB with Blender 5.2.2. Each mesh shares a palette index
  convention with light.ts. Change shapes in the source script and rebuild.
