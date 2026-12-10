# Learning Runner · port into the Playground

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
Filled in per PR.

### Change By Change Reconstruction
Filled in per PR.

### Contract Traceability
Filled in per PR.

### Verification
Filled in per PR.
