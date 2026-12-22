# Sparkle Snakes 3D on Playground Home

## Before Code

### Root Cause

At 7ee4ca9 the Home game row links to the original Sparkle Snakes only.
Vercel ships the output of npm run build, which skips the separately
built 3D page. Its pause and result controls return to the skin picker.
An iPad Home Screen launch can leave the player without browser navigation.

The reference is the Babylon.js and Blender game merged in #216. Keep its
Vite build, local model, license, fonts, skin key, game rules, session timer
and recovery behavior. The existing tests and prototype/check.mjs verify
the reference. The prior desktop browser checks did not measure a real iPad.

### Correct Fix Must Touch

- src/modules/home/HomeScreen.ts and home-snakes.css add one recognizable
  game link beside the classic version. Keep the links reachable in both
  tablet orientations and on narrow screens.
- package.json builds the same separate page and assets into the deployed
  dist tree. Keep the original standalone commands. Use the same origin so
  the existing parent settings and play clock work across navigation.
- prototype/index.html and style.css provide a child-sized Home exit in the
  picker and notices including loading, failure and break. Keep the existing
  pause and finish routes to the picker clearly labeled. Update main.ts and
  check.mjs for notice text and clock eligibility if needed. A picker is
  outside active play, like the original Sparkle Snakes menu. The active
  finale and result still count. Preserve the standalone picker path.
- Add a focused browser regression under tests/browser. Exercise the actual
  Home link, preserved classic route, skin selection, play and return,
  parent break and error exit. Verify both development and built navigation.
  Document launch and asset status in prototype/README.md and the existing
  docs/art/asset-provenance.md entry.

### Must Not Change

Keep the other choices, speech, parent gate, existing games, saves, gameplay,
shared session clock implementation and production configuration intact.
No new dependency or third-party game asset. No game downloads on Home.

## Contract Amendments

At 1024 × 768 the first four-link row left 5 px beside Parent and the
document reached 778 px. At 320 × 568 the last button overlapped Parent.
The 390 px layout also squeezed the dragon to zero width. Move only the
shared .home-games layout from src/modules/learning-runner/learning-runner.css
to src/styles/child-ui.css, where the Home grid and its viewport breakpoints
are defined. Allow card padding to yield enough room for the game links.
Preserve the four choices and all runner styles. Extend the Home viewport
test in tests/browser/mobile-viewport.spec.ts to cover the links.

The WebKit pause capture showed the player's level over the Paused title
on the new Home exit screen. The player's positive z-index escapes the
unisolated tag layer. Constrain its stacking to that layer in prototype/style.css
and check the actual pause overlap in the browser test. Keep head labels,
the joystick and the pause controls unchanged.

## Cold Diff Audit

### Gaps

No known implementation gaps in the menu path. A physical iPad, its
installed web app and the live production alias remain unverified.

### Change By Change Reconstruction

- src/modules/home/HomeScreen.ts:127–149 and src/modules/home/home-snakes.css:27–47
  add the teal dragon link beside the existing snake game. The link navigates
  on tap and does not import the engine.
- src/modules/learning-runner/learning-runner.css removes the shared game row
  after the former line 147. src/styles/child-ui.css:222–259 and :5478 own
  that layout, with responsive card padding and room for Parent.
- package.json:8 runs the standalone build into dist/prototype after the
  Playground build. prototype/README.md:1–6,21–24 documents entry and exit.
  docs/art/asset-provenance.md:616–636 records the original art and its use.
- prototype/index.html:65–80 separates Skins from the Playground exit.
  prototype/style.css:39–67,198–204,404 positions the exit and keeps labels
  under notices. prototype/main.ts:41,47,111–113 excludes the picker from
  timed play and keeps the exit visible outside active movement.
- prototype/check.mjs:84,86,126,158 checks exit availability during the
  game cycle. tests/browser/mobile-viewport.spec.ts:9,34–43 checks the
  game links and Parent. tests/browser/sparkle-3d-home.spec.ts:14–74 tests
  both routes, model loading, play, pause, return, saved skin, break and error.

### Contract Traceability

The original game remains reachable. The new page ships its own assets
on the Playground origin. The menu, parent break and missing-model notice
have a direct path Home. The shared clock and game simulation are unchanged.
The layout and level-tag amendments address observed screen collisions.

### Verification

The missing link, Parent overlap at 320 × 568 and pauseCoversLevel check
each failed before their fixes. The build, work-contract check, 35 unit
tests and 4 focused browser tests passed. The built game passed the Chrome
playthrough through the boss, replay and break. WebKit touch checks covered
1024 × 768 and 768 × 1024, launch, play, pause and return. All 10 menu
guard controls passed and all 10 neutralizing mutants were killed.
