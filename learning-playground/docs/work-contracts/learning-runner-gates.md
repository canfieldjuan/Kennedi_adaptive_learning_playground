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
  the runner's final lines render in all four packs. The generator checks each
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
