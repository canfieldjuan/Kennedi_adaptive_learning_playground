# Learning Runner Intake Readiness

Status: `hold_for_redesign` (for wiring into the app). The standalone game stays
playable on its own from `standalone-games/learning-runner/`.

Date: 2026-12-09

Current app baseline: `main` at `17c6785`

Source branch: `learning-runner` in the local `kennedi-games` workspace (not a
branch of this repo; unrelated history)

Source path: `games/learning-runner/` there; copied byte for byte to
`standalone-games/learning-runner/` here

Source commit: `ce29e09` (`Learning Runner v2: a runner for a 4-year-old, with
Mia's voice built in`); its own behavioral contract was accepted by Juan on
2026-12-08 and amended in `3386a77` (wording only)

## Contract

Root cause, correct fix and non-scope: see
`docs/work-contracts/learning-runner-intake.md`. This slice records the game and
decides its intake outcome. It wires nothing.

## What The Source Game Actually Does

Exact game scope considered: the one file `index.html` (canvas game, about 1,100
lines of script plus two embedded JSON blocks), nothing else.

- A runner auto-runs down three lanes; she steers (tap left/right of the runner,
  swipe, arrow keys, or three on-screen buttons) to collect stars; some stars
  float and need a jump.
- About every 15 s of running the runner stops in front of three large walls
  (each at least 28% of the screen width and 30% of its height). A voice line
  says the prompt ("Find the cat!") and a card shows the target. She taps a wall
  or moves and presses Go.
- Right wall: burst, cheer, spoken praise, +1 star, running resumes.
- Wrong wall: boing, bounce back, the wall dims and can't be re-picked, the voice
  names what she picked and repeats the prompt. Nothing is taken away.
- Waiting: prompt repeats at 8 s, the right wall glows at 16 s, repeats every
  12 s after. No timer.
- Ladder by right-answer count (every 5): pictures, colors, shapes, dots 1-3,
  letters K E N D I, dots 1-5, numerals 1-5. Earlier kinds stay mixed in. A
  celebration plays at each 5.
- From the shapes step on, soft one-lane blocks appear; a bump is a wobble and a
  1 s slowdown, nothing lost. Blocks never sit near a question stop.
- Voice: 126 lines, pre-rendered TTS clips (Orpheus "Mia"), embedded as base64
  mp3 and played with WebAudio; device speech only as a fallback. Mute button.
- Storage: one localStorage key, `lr-voice` (mute preference). Nothing else is
  stored. No network requests, no external links, no `http://`/`https://` in
  the file.

Modules, activities, styles, tests and app wiring found: none in this repo's
sense. No `LearningActivity` JSON, no module under `src/modules/`, no route, no
`ActivityAttemptEvent` emission. Tests are the game's own Playwright probe
(`probe.js`, 17 checks).

Explicit non-scope: wiring, home-screen exposure, activity registration, schema
changes, parent panel, storage, event logging, and any change to the game.

## Compatibility Findings

| Current contract | Finding |
| --- | --- |
| Activity schema (`src/contracts/`) | Not compatible. The game is not a `LearningActivity`; questions are generated at runtime from a seeded generator, not authored JSON. |
| "No new game types" (`CLAUDE.md`, product contract) | Not compatible. It is a new runtime (canvas runner), not tap-choice, coloring or video. |
| Safety (`safety.contract.md`) | Mostly compatible: no links, ads, chat, uploads, sharing, web content, leaderboards or streaks. Gaps: it is not behind `requires_parent_approval`; the endless run is close to "autoplay chain / infinite" territory. |
| Rewards (`reward.contract.md`) | Not compatible as built: an always-growing star counter is a points tally, and play is endless, which the contract lists as "Infinite levels". Praise, sound and animation are allowed kinds. No punitive loss: compatible. |
| Ownership completion (`ownership-completion.contract.md`) | Not compatible: there is no completion and nothing she made or placed remains at the end. Primary action is answer selection, not an embodied action. |
| Event logging | Not compatible: emits no `ActivityAttemptEvent`, so nothing reaches progress, mastery or the parent panel. |
| Transfer truth | Not applicable until it emits events; prompts are truth-checked by the game's own generator probe (500 questions per step), not by this repo's guards. |
| Adaptive difficulty ("parent-approved only") | Not compatible: the ladder advances automatically every 5 right answers. |
| AI content ("no child-facing AI output without parent approval") | Gap: the voice clips are TTS output. Juan approved the voice from samples; the full 126-line set is pending his listen-through. |

## Current Blockers

1. New runtime type versus "no new game types".
2. Automatic ladder versus parent-approved difficulty.
3. No ownership completion; endless play; points-style star counter.
4. No event logging or parent approval gate.

Blockers 1-3 are product decisions for Juan, not adapter work: the standalone
game's accepted contract chose an endless runner with automatic steps on
purpose.

## Recommended Integration Strategy

Keep Learning Runner standalone. Revisit wiring only if Juan decides one of:

- re-express its question content (pictures/colors/shapes/dots/letters/numbers
  for age 4) as tap-choice activities, leaving the runner standalone; or
- amend the product contract to admit a second runtime type, after which an
  adapter slice would add a finite round with an owned result, parent-chosen
  step instead of automatic laddering, event emission, and parent approval.

## Decision

`hold_for_redesign`. The game is recorded and reviewable here, outside the app,
and is not exposed in child mode.
