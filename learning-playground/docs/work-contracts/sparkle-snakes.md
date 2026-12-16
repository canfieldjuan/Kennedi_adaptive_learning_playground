# Sparkle Snakes · snake arena game

## Before Code

### Root Cause

Kennedi plays an ad-heavy multiplayer snake .io game on her tablet. The ads and
pop-ups keep interrupting her, and she does not want to play ours because it is
nothing like that game. What she likes there (Juan, 2026-12-08): steering the
snake, eating other snakes, and the colorful pop when one bursts.

Hungry Worm (origin/main `1de6d8e`) cannot get there by tuning, because its rules
are the opposite of the genre's. In Hungry Worm, Pip starts tiny in a meadow with
few snacks. Prey unlocks over five tiers, big grumpy red rivals bonk her, a boss
countdown runs, and hints are written in words ("Red glow means a bonk", "Fruit
first"). The .io genre she knows is built on one different rule: whichever
snake's head runs into another snake's body pops into a pile of glowing dots,
and anyone can eat them. Around that rule, the snake always moves, the arena is
full of dots, she grows fast, and she can speed up.

The fix is a new game built on the genre's mechanics, with our own name, art and
snakes. It is not a copy. It takes no name, art, skins, characters, sounds,
screen layout or text from the tablet game or any other existing game. Only the
genre mechanics carry over: an always-moving snake, glowing dots, a speed-up,
and crash-and-pop.

### What she does

- She taps **Sparkle Snakes** on Home. A pick screen shows six big snakes, each a
  different pattern, with no words. She taps one, and the round starts with that
  snake in the middle of the arena.
- Her snake always moves forward and turns smoothly toward her finger. She can
  touch and hold, or drag, anywhere on the play area. With a mouse it turns
  toward the cursor, and the arrow keys and WASD also steer. Letting go keeps
  the current heading.
- **Zoom:** while she holds the big button in the bottom corner, her snake goes
  faster and leaves a trail of tiny sparkles. Zoom costs nothing. Steering keeps
  working with one finger while another holds Zoom.
- The arena is full of small glowing sparkles in many colors. She grows a little
  with each one she eats, getting longer first and then thicker. There are
  always sparkles close to her.
- Computer snakes of all sizes wander the arena and eat sparkles too. Some are
  smaller than her and some are bigger. They never chase her.
- **The pop:** when a computer snake's head runs into her body, that snake pops.
  She sees a burst ring and confetti, and its whole body turns into big
  sparkles in its own colors, lying where it was. She eats them and grows a lot.
  A computer snake that runs into another computer snake's body pops the same
  way.
- **Her bump:** when her head runs into another snake's body, she bonks. A soft
  boing plays and she bounces off, turning away from that body. She loses a
  small amount of size, which spills out as sparkles right beside her to eat back.
  For 2 seconds she twinkles and can pass through bodies without another bonk.
  She never pops, there is no game over, and she never shrinks below her starting
  size. When two heads meet, both snakes bounce apart and nothing is lost.
- **The arena edge** is a soft glowing fence. She slides along it at no cost.
- As she grows, the camera eases out, so a big snake still has room around it.
- **A round lasts 3 minutes of play.** Time paused, or in a hidden tab, doesn't
  count. During the last 15 seconds the sparkles turn golden and a soft chime
  plays once. At the end the other snakes stop, her snake does a happy wiggle
  with confetti, and the finish screen shows her snake beside its starting size,
  plus one small icon for each snake that popped on her. The screen has two big
  choices, Play again (same snake) and Home. The next round never starts by
  itself.
- Home and Pause are always on screen as large icon buttons. A hidden tab pauses
  the game, and it waits for her tap to carry on.

### Changes from the genre, for the app's rules and her age

1. **She never pops.** The genre ends a run when your head hits a body. Here that
   is a small setback she recovers from, under the standing rule *small
   setbacks, quick recovery*. This is the child-ui contract's "clearly signaled
   in-game obstacle" with a small, reversible consequence.
2. **No names, scores, leaderboards, online players, ads, shop or unlocks.** All
   six snakes are available from the start, and nothing is stored between
   rounds. The pop icons are a tally for this round only. They are not a
   currency.
3. **The round has an end** (child-ui: activities 15-300 s, no infinite feed).
4. **Zoom costs nothing.** In the genre, speeding up shrinks you.
5. **Computer snakes are a little clumsy on purpose**, so that pops happen near
   her without her having to plan a cut-off. The pop-pacing rule (R7) makes this
   observable.
6. **Computer snakes never chase her**, and none spawns on screen or near her.

### Rules the tests prove

Each rule gets a model test and a neutralizing mutant that must make that test
fail, with a passing control run.

- **R1 Steering:** her heading turns toward the target at a limited turn rate,
  never jumps, and keeps its last value when input stops. Speed is constant
  except during Zoom.
- **R2 Growth:** every eaten sparkle adds its value once and is removed once.
  Length and thickness come from one size value, and the renderer, eating range
  and contacts all use it. Size is always finite.
- **R3 Pop:** a computer snake whose head enters any body pops exactly once, in
  the step of contact. It turns into big sparkles worth half its size, spread
  along its body and colored from its pattern. It is then removed from contact
  checks.
- **R4 Bonk:** when her head enters another snake's body, she turns away from it
  and loses `bonkCost` of her size, but never drops below her starting size.
  The exact amount lost spills as sparkles within 3 head-widths of her. A 2 s
  shield follows, during which no bonk can happen. Overlap that continues does
  not count as a new bonk. The other snake is unchanged.
- **R5 Head to head:** both snakes bounce apart. No size is lost and nobody pops.
- **R6 Edge:** at the fence, she and the computer snakes slide along it, and
  nothing is lost. Every sparkle, including burst and spill sparkles, lies at
  least one of her head-widths inside the fence, so she can always reach it.
- **R7 Pop pacing:** in a seeded 3-minute simulation where her snake only circles
  slowly, at least `minPopsPerRound` computer snakes pop on her body. A pop
  never comes sooner than `popGap` after the previous one. The model does this
  by letting a computer snake that has come near her body skip its turn-away
  once the gap has passed.
- **R8 Nobody chases:** a computer snake's steering target is never her head.
- **R9 Population:** popped computer snakes come back after `respawnDelay`,
  small, off screen and at least `safeSpawn` away from her head. A computer
  snake stops growing at `rivalCap`.
- **R10 Sparkle supply:** at least `nearSparkles` sparkles are within the visible
  area around her at all times. The total stays at `sparkleCount`. Burst and
  spill sparkles count toward it, and the oldest plain sparkles far away are
  trimmed first.
- **R11 Round:** the round ends after exactly `roundSeconds` of active play.
  Paused time, hidden-tab time and pick-screen time don't count. The end cue
  starts `endCueSeconds` before the end, and the finish screen never starts the
  next round on its own.
- **R12 Pause:** while paused nothing moves, eats, pops or bonks, and the round
  clock stops.

### Failure cases

- **Frame stalls:** a frame advances the model by at most 50 ms (the Hungry Worm
  precedent). Longer gaps are dropped, not replayed, so a stall cannot skip
  through a body or spend the shield.
- **Tab hidden:** the game pauses and waits for a tap. The round clock doesn't
  run while hidden.
- **Rotation or resize mid-round:** the world stays as it is and only the camera
  refits. The Zoom button and the icon buttons stay on screen at phone, tablet
  portrait, tablet landscape and desktop sizes.
- **Multi-touch:** each pointer is tracked by id. The finger on Zoom never
  steers, and lifting one finger never cancels the other's action. A cancelled
  touch keeps the current heading.
- **Sound off or reduced motion:** every cue is also visual. Under reduced
  motion the burst is a ring that fades with no flying confetti, and the camera
  changes zoom in small eased steps.
- **Non-finite numbers:** one function owns every size change. It rejects
  non-finite input and leaves the size unchanged. Every sparkle is created
  through one function that requires a finite value. This guards against the
  Worm Buddies bug where spilled dots without a value made size NaN.
- **Leaving the route:** the frame loop, listeners and resize observer are torn
  down.

### Concurrency model

The game is single threaded: one `requestAnimationFrame` loop runs fixed
1/60 s model steps, capped as above. Each step runs in this order:

1. Read input.
2. Steer all snakes.
3. Move all heads.
4. Resolve contacts in snake id order. Her snake is id 0, so she goes first.
5. Eat sparkles.
6. Apply pops, bonks and spills.
7. Run respawn and trimming.
8. Advance the clock.

Tie rules:

- If her head and a computer snake's head each hit the other's body in the
  same step, the computer snake pops and she does not bonk.
- If two contacts would pop the same computer snake, it pops once.
- Sparkles from a pop or spill become edible at the start of the next step, so
  they are never eaten in the step that made them.

Rendering only reads model state. The model is DOM free and deterministic for a
seed.

### Starting values (one tuning table in the model; playtest values)

| Name | Start | Meaning |
| --- | --- | --- |
| `roundSeconds` | 180 | Active play per round |
| `endCueSeconds` | 15 | Golden sparkles and chime before the end |
| `rivalCount` | 12 | Computer snakes in the arena |
| `sparkleCount` | 700 | Sparkles in the arena |
| `nearSparkles` | 25 | Minimum sparkles in view around her |
| `bonkCost` | 8% of size above start, at least 1 | What a bonk costs |
| `shieldSeconds` | 2 | Bonk protection |
| `minPopsPerRound` | 6 | R7 floor in the idle simulation |
| `popGap` | 12 s | Shortest time between paced pops |
| `respawnDelay` | 4 s | Before a popped snake returns |
| `safeSpawn` | 1.5 screen widths | Spawn distance from her head |
| `rivalCap` | 1.6 × her size, at most 3 × her start | Computer snake growth cap |
| `zoomSpeed` | 1.8 × normal | Speed while holding Zoom |

### Decisions recorded

- **D1, new game beside Hungry Worm.** Hungry Worm, its route and its link stay
  as they are. Whether to retire it is a separate decision for Juan once she has
  played this.
- **D2, name "Sparkle Snakes".** Our own name, which Juan can change.
- **D3, look:** a night garden with a deep plum floor, so the glowing sparkles
  read. It keeps the game-environment contract's purple-ink outlines, rounded
  friendly shapes, big eyes and icon-only controls. Her snake has a soft white
  glow so she can always find it. The six patterns are our own: rainbow, candy
  stripe, bee, mint, grape and sunset. A concept frame was shown to Juan with
  this contract.
- **D4, no voice lines in this game.** The pick screen and controls are
  pictures, so no new voice-pack lines are needed.

### Correct Fix Must Touch

Delivered as stacked PRs, each about 1,000 lines or less including tests:

- **PR 1, this contract.**
- **PR 2, model.** DOM free, seeded and deterministic. It goes in
  `src/modules/sparkle-snakes/` (`snake-model.ts`, `snake-ai.ts`,
  `snake-tuning.ts`) with tests in `tests/modules/sparkle-snakes*.test.ts`. The
  tests cover R1-R12, the failure cases that live in the model (step cap, finite
  guard, tie rules) and one mutant per rule.
- **PR 3, screen and wiring.** A canvas renderer and art
  (`snake-art.ts`, drawn in code, no image files), the pick and finish screens,
  input and scoped CSS in the same module. Wiring goes in `src/app/router.ts`
  (`#sparkle-snakes`), `src/app/main.ts` (render and destroy, with teardown) and
  `src/modules/home/HomeScreen.ts` (a link beside Hungry Worm). The browser
  test `tests/browser/sparkle-snakes.spec.ts` covers:
  - picking a snake by real tap;
  - touch steering, plus Zoom held by a second finger;
  - the four screen sizes, and rotation mid-round;
  - pause and a hidden tab;
  - the finish screen choices;
  - home entry and exit;
  - no page errors;
  - frame rate on a headless run with all snakes at their cap.
- **PR 4, sounds.** Two new cues in `src/core/audio.ts` and its tests: `soft_pop`
  for the burst and `munch`, a quiet tick throttled to 8 per second, for
  eating. Both are synthesized locally like the existing cues, so the parent
  sound switch applies. Until PR 4, the game uses `soft_chime` for a pop and
  `soft_boing` for a bonk.

### Must Not Change

Hungry Worm, Learning Runner and every other game and module; curriculum;
activity schema and catalog; mastery, transfer, progress events and storage
(this game stores nothing); the parent gate and parent settings; dependencies;
existing audio cues; voice packs; `storybook/`, `workbook/`, `.github/`,
deployment and release.

### Assumptions and verification

- Like Hungry Worm and Learning Runner, the game emits no
  `ActivityAttemptEvent`.
- The settling evidence, in order:
  1. Model tests for R1-R12, each with its mutant failing and a passing control.
  2. The R7 idle simulation, across 20 seeds.
  3. The browser spec at the four sizes.
  4. `npm test` and `npm run build`.
  5. Kennedi playing it on her tablet, which is the check that matters. Pace,
     pop rate, bonk cost and round length are tuned from what Juan sees there,
     through amendments to this contract.

## Contract Amendments

None yet.

## Cold Diff Audit

### Gaps

PR 1 (this contract):

- Contract only. Nothing is playable until PR 3.
- The starting values are guesses, until Kennedi plays it on her tablet.

### Change By Change Reconstruction

- `docs/work-contracts/sparkle-snakes.md` is new. It defines the game, its
  rules R1-R12, failure cases, concurrency model, starting values, decisions
  D1-D4 and the PR plan.

### Contract Traceability

- `docs/work-contracts/sparkle-snakes.md`: the work contract required by
  `docs/contracts/change-workflow.contract.md`, and by the `CLAUDE.md` new-games
  rule ("when its own work contract defines it").

### Verification

- `npm test` (work-contract check + full suite) on this branch.
