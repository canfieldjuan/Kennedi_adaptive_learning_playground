# Hungry Worm Gentle Pursuit

Revision 1 · [Blueprint revision 2](../hungry-worm-blueprint.md#playtest-follow-ups)

## Before Code

### Root Cause

The arena can seed Large and Giant rivals and classify them as hazards. Rival motion only samples the same patrol curve, so a larger rival never notices Pip, signals an approach, or follows her. There is no owner for the timing of an encounter that can let her escape and give her room afterward.

### Correct Fix Must Touch

- The arena owns one pursuit at a time and uses the existing active-play clock. A nearby, visible Large or Giant swimmer must be physically larger in tier and a hazard to Pip. It gives a visible warning before starting. Leave room in the starter route and start only when Pip is moving.
- A pursuer's head moves toward Pip more slowly than she can travel. Use the same motion in the rendered pose and collision model. Bound the excursion and let the rival glide back to its usual patrol. Stop when Pip gets clear, the timer expires, the rival leaves the active world or is no longer eligible, or Pip bonks. Follow each encounter with room to explore before another starts.
- Keep an authored Large rival accessible near the westward branch to make the behavior discoverable during normal play. Account for the bounded extra rival reach in meadow streaming. A distant tile cannot keep an active chase or skip its warning on return.
- Place a steady warning marker above the relevant head and face the rival toward Pip during the chase. Reuse the existing cue line and the recoverable bonk feedback. Pause holds the warning or chase alongside gameplay. Test actual portrait touch steering into the warning, through the chase, and away to safety.

### Must Not Change

Pip's pace and steering, tier rules, visible head and tail bites, progress storage, countdowns and bosses, production, and the main starter snack trail.

### Assumptions and Verification

Use a 0.65-second warning, a chase lasting up to 0.9 seconds, and at least 9 seconds before the next warning. Tune in the tablet preview. The speed and start and escape distances are initial playtest values. Verify larger, equal and smaller rivals, warning and travel order, one pursuer, travel speed, distance release, expiry, bonk and recovery, and dormant-area return. Run the focused model and viewport checks, typecheck and build.

## Cold Diff Audit

### Gaps

Kennedi’s tablet playtest is pending. The slice is available as a protected preview.

### Change By Change Reconstruction

- `worm-model.ts` adds one arena-owned encounter and moves the current pursuer toward Pip within an excursion limit. Its moving-head collision supplies the existing bonk and clears pursuit. The west rival's authored center stays clear of the opening fruit path.
- `worm-meadow.ts` includes the pursuit excursion when loading nearby tiles. The model cancels encounters when their rival unloads. A model test checks the revisit.
- `worm-art.ts` draws a steady marker and faces the active pursuer toward Pip. `HungryWorm.ts` supplies the warning and chase cues from the same arena state. The pause path freezes the existing clock.
- `hungry-worm-pursuit.test.ts` covers eligibility, warning order, one pursuer, relative motion, timeout, escape, recovery, and leaving a rival behind. `hungry-worm.spec.ts` reaches the warning through normal touch movement, pauses, resumes, and escapes diagonally.

### Verification

The fail-first check confirmed the patrol-only model never produced a warning. The focused model suite passed 65 tests. All eight Hungry Worm browser cases passed, and the southwest escape case passed three repeat runs after the capture exposed a separate Small worm south of the chase. The built portrait journey verified warning, pause, pursuit, and a clear escape with one snack and no browser errors. Typecheck, build, contract and whitespace checks passed. The hosted protected preview serves the exact built assets.

The pre-publication suite passed 76 focused tests. The bounded run killed 30 mutations spanning eligibility, identity, chase timing, relative collision, bonk recovery, and meadow reach. The last survivor exposed a test fixture whose passive head never crossed into contact range. The corrected fixture verifies the crossing and kills the mutant. A fresh build again matched the protected preview.
