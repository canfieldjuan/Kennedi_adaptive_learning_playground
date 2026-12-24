# Sparkle Snakes graphics and performance prototype

## Before Code

### Root Cause
The standalone Canvas game cannot tell us whether the iPad can draw articulated
3D snakes, a crowded arena and a close-up boss with responsive touch input.
The next step in the arcade plan (e75af69) is a playable look and frame-time
study using Babylon.js and Blender. This is a draft proof, outside child launch.

### Correct Fix Must Touch
- Dedicated Vite entry, styling, TypeScript simulation, rendering and optional
  local frame statistics under prototype/. Include its own typecheck and build
  commands and pinned local dependencies in package.json and package-lock.json.
- Editable Blender generator under design-source/sparkle-3d, optimized local
  mesh export, draft provenance in docs/art/asset-provenance.md. Use original
  procedural geometry, no generated images or external game assets.
- Show selectable skins, nearby rivals, shiny scales, lights and soft contact
  shadows. Support steering by pointer and keyboard, camera follow, growth,
  representative bite and recovery, and a separate automatic 1,800-point boss.
  Use the shared session controls. Include an opt-in performance readout and
  an accelerated way for the operator to inspect the showdown.
- Add targeted model tests under tests, reusable browser smoke checks and
  instructions for trying the scene and recording performance on the iPad.

### Must Not Change
Do not replace either existing snake game, wire into Home, change parental
settings, emit learning attempts, deploy, or claim production readiness.
No finalized balance, full campaign, device performance guarantee or new
backend. Retain exact skin choice for the prototype and respect reduced motion.

## Contract Amendments
None.

## Cold Diff Audit

### Gaps

No unfulfilled prototype requirement found. The measurements are desktop
observations. iPad performance, production artwork approval and final balance
remain open. Vite flags the isolated engine entry at about 1 MB minified.
The visual study uses the same sculpt for each playable skin and a different
sculpt for the boss. A player head hit preserves a steerable head and the
remaining timer to exercise the full scene.

### Change By Change Reconstruction

Paths below are relative to learning-playground. Numbers identify source lines.

- Isolated toolchain — package.json 16–23 and package-lock.json 11–13,
  22–39, 74–83, 601–608 add prototype scripts, Babylon, the loader and
  the local font. prototype/tsconfig.json 1–4 and prototype/vite.config.ts
  1–5 scope type checking and emit licenses.
- Artwork — design-source/sparkle-3d/sculpt.py 15–133 builds seven original
  meshes and exports prototype/pond.glb. docs/art/asset-provenance.md 616–635
  records draft status. prototype/public/spark.svg 1 and
  prototype/public/Lilita-One-OFL.txt 1–93 supply the icon and font notice.
- Rendering — prototype/light.ts 3–140 defines skin paints, surface shading,
  water and contact cues. prototype/scene.ts 19–151 batches instances and
  loads the GLB. Lines 152–358 draw the picker, hunt and automatic clash.
- Gameplay — prototype/game.ts 15–78 separates score from damage and regrowth.
  Lines 79–209 own the population, feeding, contacts and frozen deadline.
  prototype/main.ts 13–143 handles the shared clock, controls, sound and saved
  appearance. Lines 144–290 handle steering, pause, frames and local timing.
- Presentation — prototype/index.html 10–75 and prototype/style.css 1–392
  provide the picker, progress, stick, versus scene, finish and optional stats.
- Checks — tests/sparkle-3d.test.ts 1–128 covers deterministic score, bite,
  recovery and deadline cases. prototype/check.mjs 1–117 drives the built
  game and measures frames. prototype/README.md 1–51 explains launch,
  reproduction, test controls and tablet measurements.

### Contract Traceability

The toolchain, artwork, interactive prototype and verification groups above
match the four scope items in lines 11–24. This work log records the cause,
scope and exclusions. The staged path list contains no shared gameplay,
activity data, parent settings, deployment configuration or Home edits.

### Verification

- Background Blender 5.2.2 export succeeded. The GLB is 472736 bytes.
- In the seeded straight run the first check failed at 3611 points. Food
  alone supplied 193 pickups worth 10 each. Adjusting food and bite values
  in the simulation put the straight reference run at 1610 and the hunter
  at 3809. The original check and all 11 targeted Vitest tests passed.
- npm run check:work-contract, npm run typecheck, npm run snakes:build
  and git diff --cached --check passed.
- Desktop Chrome with hardware GL, 1024 by 768, full timed round using
  prototype/check.mjs --round. Measured 4372 frames over 72.86 seconds
  after the early input check, about 60 fps with p95 frame interval 17 ms.
  Verified selected look on reload, touch, pause, automatic defeat, replay,
  portrait, reduced motion, parent interruption and same-origin resources.
- Playwright WebKit 26.5 on Linux ran the picker, touch, boss preview and
  replay. Five in-play samples varied from 37 to 62 fps. This does not
  establish Safari device performance. Reviewed the recorded preview and
  contact sheet for the load, hunt, showdown, finish and portrait scenes.
