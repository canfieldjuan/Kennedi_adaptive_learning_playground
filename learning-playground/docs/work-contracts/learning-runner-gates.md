# Learning Runner · run-through gates, jumps, no finish

## Before Code

### Root Cause

Kennedi played the merged Learning Runner (contract
`docs/work-contracts/learning-runner.md`) and told Juan two things
(2026-12-18):

1. She wants things she can actually jump over, or jump to get.
2. She does not like the stops that make her choose a wall, or the
   "Five stars! Wow!" ending.

Today the runner stops in front of three walls for every question, a run ends
after five right answers with a celebration and a finish screen, and blocks
(the only things to jump) appear only from the shapes step on. Juan chose
(2026-12-18): questions stay, but she answers by running through the right
gate without stopping; the run keeps going until Home.

### What she does after this change

- **Running never stops for a question.** The runner keeps auto-running down
  three lanes. She steers with the Left and Right buttons, a swipe, a tap on a
  lane, or the arrow keys/WASD, and jumps with the Jump button, a swipe up, a tap
  on the runner, or Space/Up.
- **Gates.** About every 15 s, a row of three gates appears far down the track,
  one per lane, each showing a choice (a cat, a dog, a fish). As the row appears,
  the card shows the target and the voice says the prompt ("Find the cat!").
  The row takes about 5 s to reach her. Tapping a gate steers her into that
  gate's lane.
- **Through the right gate:** sparkle burst, chime, spoken praise ("Yes! The
  cat!"), one star.
- **Through a wrong gate:** the gate pops softly, a gentle boing, and the voice
  says what it was ("That's the dog."). Nothing is taken away and she keeps
  running. The next gate row asks the same question again with the same three
  choices in a new order (keeping the rule that the right answer is never in
  the same lane three rows running), and its right gate glows gold.
- **Kinds and ladder** stay as they are (pictures, colors, shapes, dots 1-3,
  letters K E N D I, dots 1-5, numerals 1-5; earlier kinds stay mixed in; no
  look-alike pairs in one row). The ladder moves one kind after every five
  right gates and is remembered under the same key
  (`learning-runner.ladder-step`).
- **Stages she can see.** Each of the 7 ladder steps has its own scenery:
  meadow, beach, forest, snow, sunset desert, candy land, space. When she moves
  up a step, the new scenery fades in over about 2 s while she keeps running.
  No pause, no banner, no extra sound. A visit starts in the scenery of her
  stored step. Juan (2026-12-19): "let's see if she likes it."
- **Things to jump over, from the very first step:** soft low hurdles (a log, a
  hay bale) in one lane. Being in the air while a hurdle passes her clears it
  (a generous window); she can also steer around it. Running into one is a
  wobble, a boing and a 1 s slowdown; nothing is lost.
- **Things to jump to get:** stars and an occasional big sparkle star float at
  jump height. They are collected only while she is in the air in that lane.
  Ground stars stay too.
- **Fair spacing:** no hurdle reaches her within 1.5 s before or after a gate
  row, and a hurdle never sits in the lane of the right gate's approach. There
  is always a clear lane.
- **No finish.** No five-star progress row, no celebration banner, no finish
  screen, no Run again. The run goes on until she or a parent taps Home.
- **The parent session limit stops it.** When the session limit
  (`session_limit_minutes`, 20 by default) is reached, the app says "Time for a
  break!" as it does today, and the runner slows to a quiet stop: the steering
  and jump buttons go away and only Home is left. No stars, banner or sound.
  The limit stays reached for the rest of the app session, so going Home and
  back into the runner shows the same quiet stop. Today the timer fires once,
  only speaks, and stops itself (`src/app/session.ts`, `src/app/main.ts`), so
  this has to be built; it is not already there. The star count is a tally for this
  visit only; it is not stored and buys nothing.
- **Unchanged:** the Home link, hidden tab pauses, reduced motion, voice through
  the voice packs, sounds through `AudioService`, controls at least 80x80 px,
  everything on screen at phone (both ways round), tablet (both ways round) and
  desktop sizes.

### Rule amendment this needs (accepted with this contract)

`docs/contracts/child-ui.contract.md` says "Activities must be short (15-300
seconds)" and "No infinite feed". A run that keeps going until Home breaks the
first, and arguably the second. The amendment, scoped to games whose own work
contract says so: a game may run until the child leaves, provided the game
stops when the parent session limit is reached (above). The limit alone does
not stop play today, so this game builds that stop rather than relying on it. "No infinite feed" stays for content feeds (scrolling lists,
autoplay chains).

### Correct Fix Must Touch

Stacked PRs, about 1,000 lines each, tests included:

- **PR 1, this contract** and the child-ui amendment text.
- **PR 2, model** (`src/modules/learning-runner/runner-model.ts`,
  `runner-questions.ts` for the repeat row's choice order, model tests). The screen cannot build against the new model, so the current model
  moves unchanged to `runner-stops-model.ts` and the screen keeps using it until
  PR 3; main stays green and playable between the PRs. Gate rows replace
  stops; lane at gate crossing decides right or wrong; the repeat-with-glow
  after a wrong gate; hurdles from step 0 with the airborne clear window and
  the spacing rule; floating stars collected only in the air; the ladder per
  five right gates; no finish phase. Each rule gets a planted bug that a test must catch, with a
  passing control.
- **PR 3, screen** (`runner-art.ts`, `LearningRunner.ts`, CSS, browser tests):
  draw gates, hurdles and floating stars; the seven stage sceneries and the
  fade between them; tapping a gate steers to its lane;
  remove the wall buttons, the progress stars, the banner and the finish
  screen; the quiet stop at the session limit (`SessionTimer` keeps a
  reached-state that stays set, `main.ts` passes it to the runner, and a test
  shows the runner stopping at the limit and on re-entry); delete `runner-stops-model.ts`, its tests, and the lines only the
  stops and the finish used (`five`). Browser tests at the five sizes: steering through the right gate
  counts, a wrong gate does not end anything, a jump clears a hurdle, Home
  exits, hidden tab pauses, no page errors.
- **PR 4, voice**: replaces the held voice branch. Mia renders every app line;
  the runner's final lines render in every pack (three since the Dad pack was
  retired, amendment 2026-12-19 below). The generator checks each
  clip's length and retries, so a dropped model server cannot save silent
  clips. Juan listens to the Mia set before it merges.

### Must Not Change

Other games and modules, curriculum, activity schema, progress events and
storage beyond the one ladder key, parent gate, parent settings, dependencies,
existing clips of other lines, `storybook/`, `workbook/`, `.github/`,
deployment.

### Assumptions and verification

Like the first port, the game records no `ActivityAttemptEvent`. The 15 s
gate spacing, 5 s approach, hurdle sizes and the airborne window are starting
values for Kennedi to try; changing them later is tuning, not a contract change.

## Acceptance

Juan accepted this contract, including the child-ui amendment, on 2026-12-19
("Ok let's see if she likes it. Let's do it"), after the stage scenery was
added.

## Contract Amendments

### 2026-12-19: spell her name (letter rows)

**Why.** Juan, after hearing the Mia lines: "Find the letter D! D, like
Kennedi!" makes no sense, because Kennedi only starts with K. "Let's spell
your name ... and since it's a part of the game, we can just have her run and
jump and move to the left and the right and find those letters herself." She
can already spell her name quickly. Accepted: "yes, write the amendment and
build it".

**What she does.** This replaces the single letter rows ("letters K E N D I"
above); every other kind is unchanged.

- When the game picks a letter row, a **spelling turn** starts. The voice
  says "Let's spell your name!" and the next 7 gate rows are her name in
  order: K, E, N, N, E, D, I. Each prompt is "Find the K!", "Find the E!",
  and so on.
- The card shows her name with the letters she has found filled in, the
  letter to find highlighted, and the rest as blanks.
- A wrong gate works as for every question: it pops softly, the voice says
  what it was ("That's the letter D."), and the next row asks the same letter
  again in a new order with the right gate glowing gold. The turn does not
  restart.
- Hurdles, stars and steering carry on between rows as usual, and the row
  spacing is the same.
- After the I, the voice says "You spelled Kennedi!" (instead of "Yes! The
  letter I!") while she keeps running. There is no pause, banner or extra
  screen.
- After a spelling turn, rows go back to the usual mix. The next row is not
  another spelling turn.
- Each letter's choices are the right letter plus two other letters of her
  name (K, E, N, D, I). The lane rule (the right gate is never in the same
  lane three rows running) still applies.
- Right gates in a spelling turn count toward the ladder like any other. A
  step up during a turn changes the scenery, and the turn carries on.
- Turns are not saved: a new visit starts with no turn in progress.

**Lines.** `intro.letter` becomes "Let's spell your name!" and is said at the
start of every spelling turn, not only once per visit. `find.letter.<L>`
becomes "Find the <L>!". The new line `spelled` is "You spelled Kennedi!".
The `yes.letter.<L>` and `that.letter.<L>` lines are unchanged.

**Must touch.** `runner-questions.ts` (the spelling question for a position;
an optional kind to avoid), `runner-model.ts` (the turn's position, the
intro at each turn's start, the closing line, no spelling turn twice in a
row), `runner-lines.ts`, `runner-art.ts` (the name on the card),
`LearningRunner.ts` (status text names the letter), model tests, a browser
test, and the voice manifests. Clips for the changed and new lines follow in
the voice PR.

**Must not change.** Everything in the Must Not Change list above, the other
kinds, gate timing, hurdles, stars, the ladder key, the session-limit stop.

### 2026-12-19: a pause button

**Why.** Juan: "she wants a pause button too". The only pause today is
automatic, when the tab is hidden.

**What she does.**

- A round **Pause** button (at least 80x80 px, a ⏸ icon, labelled "Pause")
  sits in the top row just left of Home.
- Tapping it freezes the run where it is. Running, gate rows, hurdles, stars
  and the scenery fade all stop, and the voice stops mid-line. The screen
  dims, and a big **Play** button (▶, at least 120 px) appears in the middle.
  Left, Right and Jump are hidden while paused, and steering or jumping does
  nothing.
- Tapping Play, or the Pause button again, carries on from exactly where she
  was. If a gate row is on the track, the voice says its prompt again
  ("Find the cat!"), so she knows what to look for.
- Keyboard: P or Escape pauses and resumes. Space and W still jump; on a
  focused button (Play is focused while paused) Space and Enter press that
  button, as they already do for every button and link in the game.
- Accepted 2026-12-19: "yes, accept it and build the pause button". The
  keyboard line above was corrected during the build: Space on the focused
  Play button resumes, which is standard button behaviour.
- Hiding the tab still pauses on its own. Coming back to the tab after she
  paused leaves the game paused until she taps Play.
- Home still works while paused.
- The parent session timer keeps counting while paused, since it measures
  time on the device. If the limit passes during a pause, Play leads straight
  to the quiet stop. The Pause button is hidden in the quiet stop.

**Must touch.** `LearningRunner.ts` (the button, the overlay, input while
paused, the prompt on resume), `learning-runner.css`, `runner-art.ts` (the
top-row slot for Pause in the layout), `runner-model.ts` (repeat the current
prompt), the layout test (Pause covers nothing in play and stays clear of
Home and the card), the browser tests (pause stops time and input, resume
carries on and repeats the prompt, Home works while paused, the quiet stop
hides Pause), and the model test for the repeated prompt.

**Must not change.** Everything in the Must Not Change list above, the
gate, hurdle, star and spelling rules, the session timer, the hidden-tab
pause.

### 2026-12-19: retire the Dad voice; runner lines must not depend on device speech

Juan: "she doesnt like my voice in the games she plays. doesnt sound exactly
like me." Approved: "yes, remove the Dad voice and its clips". Also: "i cant
hear anything comming from the game".

Why the game was silent: the recorded packs on main do not have the runner's
lines, so every runner line goes to the device voice, and a device with no
speech voices (a Linux desktop browser, for one) says nothing. PR 4 fixes
that by shipping the runner lines recorded in every pack.

What changes:
- The Dad pack leaves the app: no Dad choice in the parent panel; its
  manifest, its clips and the generator's `--pack dad` recipe are removed
  (still in git history). The owner's reference recording stays outside the
  repository.
- A device still set to Dad (or to any pack the app no longer ships) plays
  the default pack, Mia. It must not drop to device speech, which can be
  silent.
- Mia, Tara and Emma ship every runner line, including the spelling lines.
- The Dad asset record is kept and marked retired.

Must touch: `voice-packs.ts`, `ParentPanel.ts`, `voice-pack.ts` (unknown pack
falls back to the default pack), `storage.ts` comment, the manifest builder,
the generator, the voice tests, the Dad contract and asset record.

Settling evidence: a core test that a saved retired pack plays the default
pack (and fails without the fallback); the contract test that every runner
line is packed and every clip exists; a real browser run that records each
line played as a Mia clip, with the default setting and with a saved Dad
setting.

## Cold Diff Audit

### Gaps

PR 2 (model, #208):
- Not reachable in the app on its own; the screen kept the old model until PR 3.
- About 1,150 counted lines, because the old model was kept as a byte-identical
  copy (`runner-stops-model.ts`, 457 lines) so main stayed green between PRs.

PR 3 (screen):
- Sounds are still the app's two child-safe cues: a right gate plays
  `soft_chime`; a wrong gate or bump plays `soft_boing`. Jump, hop, star and
  lane sounds stay silent until `src/core/audio.ts` gets more cues (follow-up,
  unchanged from the first port).
- Voice for the runner lines is still device speech until PR 4 renders the
  voice packs; the `five` line is gone from the table.
- Gates are drawn on the canvas, so they are not separate accessible buttons.
  Left, Right and Jump stay real buttons, and the status region announces each
  prompt ("Find cat"), a right gate ("Yes!") and a wrong gate or bump ("Boing!").
- The dev-only debug hook gained `gateRects()` and `freeze()` so browser tests
  can tap a drawn gate and move time without races; both are stripped from
  production builds (`import.meta.env.DEV`).
- The session-limit stop is only built for this game; the other games still
  only hear "Time for a break!" (issue #209).

Spelling amendment (2026-12-19):
- The voice manifests on main do not list the runner lines yet; they arrive
  with the voice PR, which rebuilds them from this table. So this change
  touches no manifest, although the amendment's Must Touch names them.
- "You spelled Kennedi!" is spoken; the screen shows the full name filled in
  with the usual right-gate check, and adds no new animation.
- A step up during a spelling turn moves the ladder as before; the turn's
  letters keep coming, as the amendment says.

Pause amendment (2026-12-19):
- **Card position:** to make room for Pause, the card now sits centred in the
  space between the star count and Pause, not centred on the screen: 11 px further left on wide
  screens and 31 px on phones. Without this, short landscape phones
  (576x320) dropped the card below the top row, over the track; the layout
  test caught it.
- **Space while paused:** Space on the focused Play button resumes
  (standard button behaviour); the amendment's keyboard line was corrected to
  say so.
- **Prompt on resume:** the screen announces the repeated prompt ("Find cat")
  in the status region on resume, as it does when a row first shows.

### Change By Change Reconstruction

- `src/app/session.ts`: `limitReached()` is true once elapsed time reaches the
  limit and stays true after the timer stops.
- `src/app/main.ts`: passes `() => sessionTimer.limitReached()` to the runner.
- `runner-model.ts`: `rest()` and `resting` (speed eases to 0; no rows,
  prompts, stars, hurdles or input after); exports `JUMP_TOP` from its own jump
  constants.
- `runner-art.ts`: seven stage sceneries (`RUNNER_SCENES`) with a 2 s fade
  (track colours switch halfway); gate rows on posts with a dashed outline on her
  lane and a gold glow on a repeat row; logs and hay bales; big sparkle stars; a
  star count without the five-star row; no walls or banner. `project`,
  `gateRect`, `runnerBox` and `coversPlay` are pure geometry shared by the
  drawing, the tap handling and the layout test; Jump stacks above Right only
  when that spot covers neither the runner nor an incoming gate, and the track
  rises a little when needed so no control covers play.
- `LearningRunner.ts`: no walls, finish or Run again; a tap on a gate or a lane
  steers there and a tap on the runner (or her own lane) jumps; the ladder is
  saved on each `stage` event; the quiet stop at the session limit hides
  Left/Right/Jump.
- `learning-runner.css`: wall, finish and Go-highlight rules removed;
  `.runner-btn[hidden]` hides a control.
- `runner-lines.ts`, `runner-questions.ts`: the `five` line removed.
- `runner-stops-model.ts` and its tests deleted.

Spelling amendment (2026-12-19):

- `runner-questions.ts:25-26` `RUNNER_NAME`, her name letter by letter.
  `:97-98` a question can carry `spell`, the letter's position.
  `:129` `repeatQuestion` keeps every field, so a repeat keeps its `spell`.
  `:141-150` `generateQuestion` takes an optional kind to avoid.
  `:165-185` `spellingQuestion` (the name letter plus two other letters of her
  name) and `placeChoices`, now the one place that applies the lane rule for
  both kinds of question.
- `runner-model.ts:147-150` the turn's position and the no-repeat flag.
  `:252-262` a letter row from `generateQuestion` becomes the first spelling
  row; later rows come from `spellingQuestion`; a wrong gate still uses
  `repeatQuestion` first. `:275-278` the intro at every turn's first row (not
  on its repeat). `:299-304` the last letter says `spelled` and ends the turn.
- `runner-lines.ts:9` new `spelled`; `:14` the new intro; `:119-131` "Find
  the <L>!".
- `runner-art.ts:747-751, 762-782` the name on the card.
- `LearningRunner.ts:176` `data-spell` for tests.

Pause amendment (2026-12-19):

- `runner-model.ts:177-186` `repeatPrompt()` says the find line of the row
  on the track, or nothing when no row shows or in the quiet stop.
- `runner-art.ts:76-77` `pause` in the layout; `:96-109` the card fits
  between the star count and Pause/Home; `:120` Pause just left of Home.
- `LearningRunner.ts:84-88` the paused layer with Play, and the Pause button;
  `:154` placed from the layout; `:163` hidden in the quiet stop; `:173`
  `data-paused`; `:202-206` the tab's pause and her own pause are separate;
  `:227-250` `setPaused`: stop the voice, dim, hide Left/Right/Jump, focus
  Play; on resume say the prompt again; `:256-260` P and Escape; `:302-304`
  the hidden tab no longer clears her pause.
- `learning-runner.css:57-112` the Pause button, the dim layer and the Play
  button (140 px).

### Contract Traceability

| Contract rule | Test |
| --- | --- |
| Never stops; gates about every 15 s, 5-6 s to steer | `learning-runner-gates.test.ts` "never stops", "shows a row GATE_AHEAD before it"; browser "never stops" at five sizes |
| Right gate: star + praise | gates test "right gate"; browser five sizes |
| Wrong gate: nothing lost, same question, new order, gold glow | gates tests "wrong gate", "repeat rows"; browser five sizes (`data-hint`) |
| Tapping a gate steers there | browser "tapping a gate" |
| Hurdles from stage 1, fair spacing, jump clears, bump slows | gates hurdle tests; browser "Space jumps, and a jump in time clears a hurdle" |
| Floating stars only in the air; big star 3 | gates "floating stars" |
| Stage per five right gates, scenery changes, remembered | gates "every five right gates"; browser "five right gates move her up a stage" |
| No finish | gates "has no finish"; browser stage test (no Run again) |
| Session limit stops quietly, also on re-entry | gates "session-limit stop"; `tests/core/session-timer.test.ts`; browser "parent session limit" |
| Nothing covers the runner or an incoming gate, controls at least 80 px | `learning-runner-layout.test.ts` (2,000+ sizes); browser five sizes |
| Spelling turn: name in order, intro each turn, closing line, no back-to-back turn | gates "spelling turn" tests (5 seeds + 25 seeds); browser "a letter row spells her name" |
| Wrong letter repeats the same letter in a new order with the glow; no restart | gates "a wrong letter 0/2" |
| Choices are letters of her name; lane rule holds | gates spelling tests; `learning-runner.test.ts` "a spelling question" |
| Pause freezes the run, hides the controls, blocks input; Play resumes and says the prompt again | browser "Pause stops everything until Play"; gates "pause" tests |
| P / Escape / Pause again resume; her pause holds when the tab comes back; Home works while paused | browser "P and Escape", "her own pause holds" |
| Limit during a pause leads to the quiet stop; Pause hidden there | browser "session limit passes during a pause", "parent session limit" |
| Pause at least 80 px, on screen, clear of Home, the card, the star count and the play | `learning-runner-layout.test.ts` |

### Verification

- `npm run typecheck`, `npm test`, `npm run build`, and `npx playwright test`
  (whole browser suite) on the PR 3 head; the Learning Runner browser file was
  also run three times in a row, and the gate-tap test 20 times.
- Planted bugs: 17 model rules plus the two repeat-row rules, each caught, with
  passing controls (PR 2 and its Codex fix).
- Looked at in a real browser: all seven sceneries, a gate row far and near, the
  gold-glow repeat row, a portrait phone, and the session-limit stop.
- Spelling amendment: `npm test` (76 files / 1087 tests), typecheck, build,
  the Learning Runner browser file (13 passed). Planted bugs, one per rule,
  each caught with the unchanged code passing: no intro, no closing line,
  back-to-back turns, wrong gate skips to the next letter, intro on a repeat,
  letters out of name order, avoid ignored, turn never ends. Card checked in
  a real browser on a desktop size and a portrait phone.
- Pause amendment: `npm test` (76 files / 1089 tests), typecheck, build, the
  Learning Runner browser file 3 times (17 passed each). Planted bugs, one per
  rule, each caught with the unchanged code passing: Play does not repeat the
  prompt, coming back to the tab undoes her pause, the pause does not stop
  the clock, steering works while paused, Pause stays in the quiet stop,
  Escape ignored, controls stay while paused, Pause overlaps Home,
  repeatPrompt in the quiet stop, repeatPrompt with no row. Paused screen
  checked in a real browser.

### PR 4 (voice) audit

Gaps:
- **Tara has 16 bad old clips** (15 empty and one 44 s runaway, all from
  before this PR; none are runner lines). `--check` lists them. They still
  fall back to device speech; a separate repair PR re-renders them. The new
  length test covers Mia and the runner lines only, so it does not fail on
  them.
- **First line before any tap:** browsers block sound until the page is
  tapped. A game opened straight from a link says its first line ("Let's go,
  Kennedi!") through the device voice. From Home (a tap) it plays the clip.
- **Mia listen:** Juan heard the Mia listen page (all 612 lines then); the 7
  spelling lines were rendered after it and are not on that page.
- Six clips per pack rendered on this branch for the old "Find the letter D!
  D, like Kennedi!" wording are left out (no line uses them).

Change by change:
- `src/content/voice/voice-packs.ts:12` `VOICE_PACKS`: Mia, Tara, Emma; the
  first is the default. `src/app/main.ts:32,90` and
  `ParentPanel.ts:37,866` read it; `ParentPanel.ts:786` Mia is the default
  choice; the Dad choice is gone.
- `src/core/voice-pack.ts:76-85` a pack the app no longer ships plays the
  default pack instead of device speech.
- `scripts/voice/collect-voice-lines.ts:41,214` the runner lines are voice
  lines; `build-voice-manifest.ts:35` the Mia pack; the Dad entry is gone.
  Manifests: 613 lines each (447 prompt, 142 story, 24 phonics).
- `scripts/voice/generate_voice_pack.py:84` `clip_problem` (length bounds,
  silence); `:110-131` `render_lines` writes a candidate, checks it, retries,
  and only then replaces the clip; `:193` `--check`; `:211-213` `--check`
  and `--ids`. The Dad recipe is removed.
- `scripts/voice/clip-bounds.json` + `clip-bounds.ts:7,19` one owner for the
  length rule, read by the generator and the repo test; `mp3Seconds` reads an
  MP3's length from its frames.
- Clips: Mia 613; Tara and Emma gain the 125 runner lines plus the 7 spelling
  lines; Dad's 487 clips and manifest are deleted.
- Tests: `tests/contract/voice-pack.test.ts:60` sane clip length for Mia and
  the runner lines in every pack; `:89` every runner line is packed;
  `tests/core/voice-pack.test.ts:183` a saved retired pack plays the default.

Traceability:

| Amendment rule | Evidence |
| --- | --- |
| Dad gone from the app and repo | `voice-packs.ts:12`; `voice-pack.test.ts` "ships every pack" (mia, tara, emma) |
| Saved Dad setting plays Mia, not device speech | core test `:183` (fails with the fallback removed); browser run with `voice-pack:dad` saved |
| Runner lines recorded in every pack | contract test `:89`; `--check`: Mia 613/613, Emma 613/613 |
| No silent or runaway clip saved | `render_lines` check-before-replace; length test `:60` |

Verification:
- `npm test` (76 files / 1097 tests), typecheck, build.
- `--check`: Mia 613/613, Emma 613/613, Tara 597/613 (the 16 old clips).
- Real browser (Chromium, no device voices installed, which is the setup that
  was silent): every runner line after the first played as a Mia clip, and no
  clip failed to load, both with the default setting and with
  `voice-pack:dad` saved.
- Planted bug: the retired-pack fallback removed; the core test failed.

