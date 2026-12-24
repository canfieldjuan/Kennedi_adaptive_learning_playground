# Hungry Worm Boss Rounds

Revision 1 · [Blueprint revision 2](../hungry-worm-blueprint.md#round-countdown-and-bosses)

## Before Code

### Root Cause

The arena clock advances during play and freezes on Pause. The arena has no round state, so elapsed play cannot introduce a boss, preserve it through exploration, or start another countdown when Pip wins.

### Correct Fix Must Touch

- Add one in-run round state driven by the existing simulation clock. At zero, place one boss at a safe flank in Pip’s current world coordinates. Preserve Pip's growth, pose, heading, camera, meadow, and all resources. Carry the same boss state through a tile exit and return. Leave it available until Pip decides to engage.
- Use one boss geometry for drawing and swept contacts. A gold-marked segment at the tail is the next bite at any player size. Each bite earns one snack and uncovers the next segment. The guarded body uses the existing recoverable bonk. The final bite starts a fresh countdown in the same meadow. Keep the existing swept hit order, single reward per step and bite interval.
- Draw a crowned berry-purple boss with a clear amber bite marker and a small directional cue when the target leaves view. Show one quiet, tabular countdown at the top left of the arena, opposite Pause. Reuse the existing cue line for encounter instructions and a brief win. Keep the meadow teal, existing warm text and Nunito type, and use amber to mark the target.
- Prove unchanged growth and coordinates at expiry on both sides of a tile seam, safe arrival, guarded contact, single-piece bites, restoration on revisit, and transition back to the next countdown. Verify the countdown and encounter through portrait play with Pause and regular steering, then verify the protected tablet preview.

### Must Not Change

The existing arena entry point, speed, normal prey rules, pursuit, camera behavior, math activities, progress storage, and production. The timer advances only while the game simulation runs.

### Assumptions and Verification

Start with 45 seconds of active play and a gentle boss with seven bites including its head. Tune the timing with the tablet preview. The boss uses readable low-stakes contact and a mild idle sway. Pip can leave and find it again. This slice introduces a playable round loop with the same boss each round.

## Cold Diff Audit

### Gaps

Kennedi’s playtest and source publication are pending.

### Change By Change Reconstruction

- `worm-round.ts` owns the countdown deadline, the boss’s absolute formation, the target’s lightweight sway, and the transition to the next round after the final bite. The round survives tile switching through the existing arena state.
- `worm-model.ts` starts the boss from Pip’s current landing position, adds the guarded and edible segments to the shared swept-contact order, and keeps one reward per step. The existing bonk and bite cooldown apply.
- `worm-art.ts` shows a berry-purple boss and its crown, the amber target, and a directional cue when the target is outside the view. The countdown and accessible encounter cues in `HungryWorm.ts` and `hungry-worm.css` use the same round state and the existing active-play clock.
- `hungry-worm-round.test.ts` covers timing, seam crossing, opted-out exploration and return, normal bonk, every boss bite, competing contacts, and a succeeding round. `hungry-worm.spec.ts` exercises the complete portrait touch journey using the normal controls.

### Verification

The fail-first test proved the previous arena had no countdown or boss state. The focused model suite passed 83 tests. All nine Hungry Worm browser cases passed against the compiled build. The portrait touch capture paused the timer, reached the boss with 14 snacks, and restarted the countdown in the same meadow with 21 snacks. TypeScript, build, change-contract, and whitespace checks passed.

The protected preview dpl_HrjKKTuNzDCwvAhVcCjADZxrm1uD is ready. Its page, JavaScript, and CSS returned HTTP 200 and the assets match the tested build.

Pre-review verification passed 86 focused tests and type checking. Eleven bounded neutralizing mutations triggered focused assertions, covering the round deadline, repeat arrival, the gold target, guarded contact, cooldown, hit order, and the single-piece and final-bite transitions. The production bundle still matches the protected preview.
