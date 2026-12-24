# Learning Runner · port into the Playground

> The question stops, the five-star finish and the 15-300 s run length were
> replaced on 2026-12-19 by run-through gates and a run that goes on until Home:
> see `learning-runner-gates.md`. The rest of this contract still applies.

## Before Code

### Root Cause

Learning Runner exists only as a standalone single-file game (local
`kennedi-games` workspace, branch `learning-runner`, commit `ce29e09`; its own
behavioral contract was accepted 2026-12-08). Kennedi plays the Playground, so
the game has to live in the app like Hungry Worm: a module, a route, a home link,
the app's voice packs and sound service, and this repo's tests. A plain copy
would also break three app rules the standalone game never had to meet: it plays
forever (child-ui "15-300 seconds", "no infinite feed"), it carries its own
embedded voice instead of the voice packs, and it bypasses the parent sound and
voice settings.

### What she does (carried over from the accepted standalone contract)

- A runner auto-runs down three lanes seen from behind. She steers to collect
  stars (tap left or right of the runner, swipe, arrow keys/WASD, or three
  on-screen buttons: Left, Right, Jump/Go, each at least 80x80 CSS px). Some
  stars float and need a jump.
- About every 15 s the runner stops in front of three big walls (each at least
  28% of the screen width and 30% of its height, all on screen at phone, tablet
  portrait, tablet landscape and desktop sizes). The voice says the prompt
  ("Find the cat!") and a card shows the target. Nothing moves and there is no
  timer while she thinks.
- She taps a wall (the whole wall is the target) or moves and presses Go.
  Right: burst, cheer, spoken praise ("Yes! The cat!"), one star. Wrong: soft
  boing, bounce back, that wall dims and can't be picked again, the voice says
  "That's the dog. Find the cat!". Nothing is taken away.
- Help: the prompt repeats at 8 s, the right wall glows gold at 16 s, repeats
  every 12 s after.
- Kinds, in ladder order: pictures, colors (no look-alike pairs on one stop),
  shapes, dots 1-3 in dice patterns, letters K E N D I ("Find the letter K! K,
  like Kennedi!"), dots 1-5, numerals 1-5. Earlier kinds stay mixed in.
- From the shapes step on, soft one-lane blocks she can dodge or hop. A bump is a
  wobble, a boing and a 1 s slowdown; nothing is lost. No block during a stop or
  passing her within about 1 s before one. This is the "clearly signaled
  in-game obstacle" the child-ui contract already allows (Hungry Worm precedent).

### Changes from the standalone game (to meet app rules)

1. **A run is finite.** One run is five question stops (the five progress stars).
   After the fifth right answer: a celebration ("Five stars! Wow!"), then a
   finish screen with two big choices, Run again and Home. No automatic next run.
   A run takes roughly 90-180 s (inside "15-300 seconds"). Closing mid-run loses
   nothing that matters; the next run starts fresh.
2. **Ladder across runs.** Each finished run moves the ladder one kind (five
   right answers = one kind, as before). The reached step is stored locally
   under one key. Decision D2 below.
3. **Voice through the voice packs.** All 126 game lines are spoken through the
   app's `VoicePackSpeech`, so the parent voice setting applies. Decision D1:
   a new **Mia** pack (Orpheus `mia`) covering every line in the app becomes the
   default; Learning Runner's lines are also rendered for Tara, Emma and Dad.
4. **Sounds through `AudioService`**, so the parent sound switch applies. The
   game's own mute button is dropped (the parent setting replaces it).
5. **Stars stay inside the run.** The star count is a per-run tally shown in the
   game only; it is not a currency, unlocks nothing and is not stored.

### Decisions recorded

- **D1 (Juan, 2026-12-09):** "Mia pack, made default". Mia is rendered for every
  line in the app and becomes the default voice; Tara, Emma and Dad stay choices.
- **D2 (Juan, 2026-12-09):** the ladder advances automatically (one kind per
  finished run) and is remembered locally; no parent approval. Juan amended the
  repo rule the same day: "I'll be building the game and games as she grows
  anyway, no need to approve it". This PR carries that amendment in `CLAUDE.md`
  and `CURRENT_STATUS_AND_ROADMAP.md`.

### Correct Fix Must Touch

Delivered as stacked PRs (about 1,000 lines each, tests included):

- **PR 1, this contract.**
- **PR 2, model.** `src/modules/learning-runner/` DOM-free, seeded, deterministic
  model: question generator, stop state machine (approach, ready, going, bounce,
  done), help timers, run/finish, ladder step, running stars, blocks and the
  no-block-near-a-stop rules, and the line-key table (text of all 126 lines).
  `tests/modules/learning-runner*.test.ts`: 500 questions per step (one right
  answer, three distinct and not look-alike choices, right wall never in the same
  lane 3 times running), 60 s wait with repeats at 8/20/32/44/56 s and the glow at
  16 s, wrong-pick flow (stars unchanged with stars > 0, dimmed wall can't be
  re-picked, pick ignored during bounce), run finishes after five right answers,
  blocks one lane and never near a stop, bump costs nothing. Each rule gets a
  neutralizing mutant that must fail a test, with a passing control.
- **PR 3, screen and wiring.** Canvas renderer, input and scoped CSS in the same
  module; `src/app/router.ts` (`#learning-runner`), `src/app/main.ts`
  (render/destroy, tears down its frame loop, listeners and resize observer on
  route change), `src/modules/home/HomeScreen.ts` (a link next to Hungry Worm),
  honoring reduced motion. `tests/browser/learning-runner.spec.ts`: real taps on
  each wall at the four sizes, wall size, rotation mid-question, finish screen
  choices, home entry and exit, hidden tab pauses, no page errors.
- **PR 4, voice.** `scripts/voice/generate_voice_pack.py` gains `--pack mia`
  (same Orpheus-FastAPI path as Tara, voice `mia`); `collect-voice-lines.ts`
  collects the 126 game lines; manifests for all four packs; clips under
  `public/assets/audio/voice/<pack>/`; Mia is listed first so it is the default;
  `src/types/storage.ts` comment and the parent voice choice list name Mia. A
  contract test proves every Learning Runner line has a clip in every pack.

### Must Not Change

Apart from the D2 rule amendment above: other games and modules, curriculum, activity schema and catalog, mastery,
transfer, progress events and storage (beyond the one ladder key), parent gate,
parent settings other than adding Mia to the voice list, dependencies, existing
clips of other lines in Tara/Emma/Dad, `storybook/`, `workbook/`, `.github/`,
deployment and release.

### Assumptions and verification

Like Hungry Worm, the game emits no `ActivityAttemptEvent` in this port; logging
answers to progress is a later slice if wanted. The voice clips are local TTS
renders: Juan listens to the full Mia set before the voice PR merges (the
safety contract's parent approval for generated content). Orpheus-FastAPI and
LM Studio must be running to render; nothing in the app depends on them.

## Contract Amendments

- 2026-12-09: D2 decided by Juan; repo difficulty rule amended (see Decisions recorded). Touches
  `CLAUDE.md` and `learning-playground/CURRENT_STATUS_AND_ROADMAP.md` only; the Art Studio
  contract's own rule and the historical baseline/roadmap records stay as written.
- 2026-12-09: Juan amended the repo's "no new game types" rule in `CLAUDE.md`: a new game
  may bring its own runtime when its own work contract defines it, and still meets every
  safety rule. Lane-scoped non-goals in other contracts (transfer launch, transfer variant
  pack, activity variant brief, first curriculum graph) cover only their own lanes and stay.

## Cold Diff Audit

### Gaps

PR 2 (model):
- The model is not reachable in the app yet: the screen, input, route and home link
  are PR 3, and the voice packs are PR 4.
- `runner-model.ts:119` carries its own `mulberry32`; Number Train keeps a private
  copy (`round-plan.ts:156`). Moving both to one shared helper would touch Number
  Train, which this contract keeps out of scope.
- About 1,150 lines including tests, of which 140 are the line table (data);
  slightly over the ~1,000-line target per PR.

PR 3 (screen and wiring):
- Sounds: the app's audio service has two child-safe cues. A right answer and the
  finish play `soft_chime`, and a wrong pick or bump plays `soft_boing`
  (`LearningRunner.ts:24`). Lane, jump, landing, star, hop and start sounds stay
  silent. Giving the runner its own cues means adding them to
  `src/core/audio.ts`, which needs its own amendment and a small PR.
- Voice timing: the speech service reports no clip length, so help timers start
  after an estimate from the text length (`LearningRunner.ts:31`). The estimate
  is used only for when help starts; the voice itself is never cut by it.
- The standalone title screen is gone: tapping the home link is the gesture, and
  the run starts on entry. The game's own mute button is gone too; the parent
  sound and speech settings apply instead.
- The Hungry Worm home link now sits in a `.home-games` row with the new link.
  Its markup and styles are unchanged.
- About 1,200 lines, of which 578 are the drawing code ported from the standalone
  game; over the ~1,000-line target per PR.

PR 3 review fixes (Codex, two P2 findings on the first push):
- Enter on a focused Home link jumped instead of going home: the keyboard
  handler exempted only buttons. Now any focused link or button keeps Enter
  and Space (`LearningRunner.ts:240`).
- On a landscape phone (844x390) the stacked Go button covered the lower right
  corner of the right wall, so a tap there answered with the middle wall. The
  old control cap (`h - 3R - 30`) was smaller than the space the stacked Go
  button takes, and the minimum wall height then pushed the walls further
  down. The fix is in the layout (`runner-art.ts:74`, `:77`): walls always end
  10px above the highest control. Go moves beside Right when stacking it would
  leave the walls under 30% of the height. The Find card shrinks to fit
  between the star panel and Home (`:58`, `:60`, down to 240px) before
  dropping below them; without that, a 568x320 screen left no room for walls.
- The four tested sizes keep the same wall positions as before the fix.
- The layout is checked for every size from 320px up, with the long side at
  least 568px and up to a 2.4:1 aspect ratio. Below that (e.g. a 320x480 phone),
  the walls can become too small.

### Change By Change Reconstruction

PR 2 (model), all under `learning-playground/`:
- `src/modules/learning-runner/runner-lines.ts`: the 126 lines, copied by script
  from the standalone game's table (commit `ce29e09`), plus a key guard.
- `src/modules/learning-runner/runner-questions.ts:110` `generateQuestion`: step 0
  asks pictures only; otherwise 60% the newest kind and the rest earlier kinds
  (`:118`); no repeat of the previous question (`:122`); wrong choices skip the
  look-alike colour pairs (`:27`); the right wall never sits in one lane three
  stops running (`:136`). `:78` lists every line the game can say.
- `src/modules/learning-runner/runner-ladder.ts`: one stored key (`:8`); reads
  only a whole decimal step, capped at the last kind, else 0 (`:13`); one kind
  per finished run (`:26`); saves clamped (`:30`).
- `src/modules/learning-runner/runner-model.ts`: help timers (`:32`) count only
  after the prompt ends (`:320`); `choose` (`:202`) works only on a ready, idle
  wall; a wrong pick dims that wall, takes nothing, and restarts help (`:365`);
  the fifth right answer starts the celebration and the run finishes after it
  (`:336`, `:230`); `nextStep` (`:171`) gives the step to store. Running:
  blocks only from the shapes step and only if they pass her at least 1.5 s
  before the next stop (`:401`); a stop waits for any block ahead (`:387`); a
  bump is a 1 s slowdown (`:441`) that takes nothing; stars only in her lane
  (`:447`).
- `tests/modules/learning-runner.test.ts`: the tests below.

PR 3 (screen and wiring), all under `learning-playground/`:
- `src/modules/learning-runner/runner-art.ts`: one layout (`:47`) places the
  canvas walls and the HTML controls alike. `RunnerView` (`:144`) draws the
  track, runner, stars, blocks, walls (`:417`, gold hint `:446`), card, star panel
  and banner. Reduced motion turns off particle bursts (`:255`), wobble and spin.
- `src/modules/learning-runner/LearningRunner.ts`: the screen. Voice goes through
  the speech service, one line after another, cut off by a newer line (`:119`).
  Walls are real buttons, disabled unless the wall is in play (`:173`). The
  fixed 60 Hz loop is paused while the tab is hidden (`:206`, `:270`). A finished
  run stores the next ladder step once (`:201`), and Run again starts a new run
  from the stored step (`:230`). A dev-only `window.__learningRunner` hook lets
  browser tests skip time (`:276`); the production build does not contain it.
  `dispose` stops the loop, the listeners, the observer and the voice (`:284`).
- `src/modules/learning-runner/learning-runner.css`: full-screen game, controls,
  finish screen, home link.
- `src/app/router.ts:13`, `:32`, `:59` and `src/app/main.ts:12`, `:142`: the
  `#learning-runner` route; the route change tears the game down.
- `src/modules/home/HomeScreen.ts:119`: the Learning Runner link beside Hungry Worm.
- `tests/browser/learning-runner.spec.ts`: the browser tests below.

### Contract Traceability

PR 2 covers the model items of "Correct Fix Must Touch": generator, stop state
machine, help timers, finite run, ladder step, running stars, blocks and the
no-block-near-a-stop rules, and the line table. Must Not Change holds: the
diff touches only the new module folder, its test file and this contract.

PR 3 covers the screen and wiring items: renderer, input, scoped CSS, route,
app entry and teardown, home link, reduced motion, and the browser tests the
contract lists. Must Not Change holds: besides the new module files, the diff
touches only the router, the app entry, the home screen and this contract.

### Verification

PR 2 (model), run from `learning-playground/`:
- `npx vitest run tests/modules/learning-runner.test.ts`: 23 passed. Covers 500
  questions per step, the 60 s wait (repeats at 8, 20, 32, 44, 56 s, hint at
  16 s), the wrong-pick flow with stars above 0, the five-stop finish and ladder,
  the intro once per run, determinism for a seed, no blocks before shapes, no
  block during or within 1 s before a stop, a stop waiting on a block, bump
  cost, and stars only in her lane.
- Planted bugs: 31 single-rule mutants, each must fail a test, with an
  unmodified control that passes. First round: 28 caught. The survivors showed
  test gaps (wrong pick before the prompt ended, so the wait reset was invisible;
  nothing reached the stop's block guard; no star in another lane), and each got
  a test. Second round: 31 of 31 caught, control passed.
- `npm test`: 68 files, 981 tests passed. `npm run typecheck`: clean.
  `npm run build`: passed; it prints the existing chunk-size warning.

PR 3 (screen and wiring), run from `learning-playground/`:
- `npx playwright test tests/browser/learning-runner.spec.ts`: 9 passed. Home
  entry and exit; real taps on a wrong wall, then the right one, at 390x844,
  768x1024, 1024x768 and 1280x720, with every wall at least 28% of the width and
  30% of the height and on screen, and Left/Right/Go at least 80x80; rotation
  mid-question; arrow keys and Enter; five right answers finish the run, store
  step 1, and Run again starts at step 1; a hidden tab stops the clock; no page
  errors.
- Planted bugs in the screen: a hidden tab keeps running, the finish is not
  saved, walls not placed, a dimmed wall still enabled. The last one survived
  the first round because the model already refuses a dimmed wall; the test now
  asserts the wall button is disabled. Second round: 4 of 4 caught, control
  passed.
- `npx playwright test` (whole browser suite): 51 passed, including the home
  viewport checks with the new link row.
- `npm test`: 1,001 tests passed. `npm run typecheck`: clean. `npm run build`:
  passed with the existing chunk-size warning; `__learningRunner` appears in 0
  built files.
- Screenshots checked by eye: phone and desktop stops, the tablet hint glow, the
  finish screen, and the phone home screen.

PR 3 review fixes, run from `learning-playground/`:
- `npx vitest run tests/modules/learning-runner-layout.test.ts`: 3 passed. The
  sweep covers more than 2,000 screen sizes: no wall is covered by a control, Home or the
  card, walls and controls stay on screen, walls are at least 72px tall and
  controls at least 80px. Landscape phones put Go beside Right; portrait phones,
  tablets and desktops keep it above Right.
- `npx playwright test tests/browser/learning-runner.spec.ts`: 11 passed. Adds
  the 844x390 landscape phone to the sizes, checks that each wall's middle and
  four corners take the tap at every size (`:94`), and presses Enter on the
  in-game and finish-screen Home links (`:188`).
- Planted bugs, one at a time: Enter exempt only on buttons, Go always stacked,
  no control cap, the old wall formula, a card that never shrinks. All 5 were
  caught; the control passed both suites.
