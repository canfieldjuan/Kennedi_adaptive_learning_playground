# Hungry Worm Visible Bites

Revision 1 · [Blueprint revision 2](../hungry-worm-blueprint.md#playtest-follow-ups)

## Before Code

### Root Cause

`advanceArena` reduces every eligible contact to a rival ID and filters that whole rival out. `rivalPose` always reconstructs an intact moving worm. The model cannot tell which part was eaten, preserve a shorter moving tail, or leave a stopped body in its original position.

### Correct Fix Must Touch

- The model owns a rival's missing tail pieces or remaining stopped pose. Use the swept first contact with an eligible live rival's head or tail. A tail bite removes the last body piece and the rival keeps moving. A head bite removes the head and holds the remaining pieces in place. After a swim-down to just the head, that last piece can also be eaten.
- Each accepted bite grants one snack and removes one piece. Use a brief interval between bites so successive bites are visible and a passing contact cannot swallow a worm in a few frames. Keep steering active. Replenish a rival only after the last piece. Stopped pieces cannot patrol or eat food. Preserve their state through meadow unload and return.
- Draw shorter rivals and stationary edible pieces directly from the model's pose. Show a brief playful bite sparkle at the removed piece, with a stationary reduced-motion version. Use the existing arena diagnostics for browser verification.
- Prove the old whole-rival removal with a fail-first head-contact test. Cover successful tail and head bites, a live middle-only contact, repeat bites at either side of the cooldown, the last piece, larger rivals, and sector persistence. Run the adjacent Hungry Worm model and browser tests, including a portrait touch playthrough from snacks to a visible worm bite.

### Must Not Change

World streaming geometry, tier eligibility, bonk recovery, camera, input, chase and boss behavior, progress storage, accessibility labels, dependencies, and production publishing.

### Assumptions

Bite pieces stay out once eaten. A moving rival can still gain growth by eating meadow food between bites. A stopped body is edible at any of its remaining pieces. Bite effects use sparkles without a new sound.

## Cold Diff Audit

No gaps in the local implementation. The published preview is available for ongoing tablet playtesting.

### Change By Change Reconstruction and Traceability

- `worm-model.ts` (`Rival`, `rivalPose`, `rivalBite`, `bittenRival`, `advanceArena`) keeps the shorter tail on a swimming rival, freezes the body at a head bite, and grants a snack for each accepted piece. Only the final piece triggers replenishment. Focused model tests cover entry points, timing, movement and removal.
- `worm-art.ts` (`drawArena`) renders the model's surviving pieces and a sparkle at the accepted contact. `HungryWorm.ts` exposes the current bite beside existing diagnostics. The portrait touch capture from the built app shows the sparkle and the rival's remaining pieces at the first bite.
- `hungry-worm.test.ts` exercises the full moving-tail removal, the stopped-body sequence, and the shared cooldown. `hungry-worm-meadow.test.ts` proves that a stopped body survives a tile revisit. `hungry-worm.spec.ts` proves normal touch play reaches a bite while the prey is still in the arena and still reaches Giant and open meadow.

### Verification

- Fail-first model test reported the original missing rival after a head bite. Passed after the model retained the remaining pose.
- Focused model, camera, and meadow suite: 38 passed.
- Playwright Hungry Worm suite: 7 passed.
- Contract check, typecheck, build, and whitespace check passed. Build reported the existing Vite bundle size warning.
- Built portrait touch capture: Medium, first head bite, 8 snacks, rival body still present, no browser exceptions.

- Protected preview dpl_76MU1wTwqk9yZMFpanndbojKUPGy is ready. Its HTML, JavaScript, and CSS returned HTTP 200, with both assets matching the local build.

## Review Amendment

Both findings trace to commit `6371c1e` in `worm-model.ts`. The accepted bite returns before the single contact collection branch sees the surviving pose. The winner of the swept contacts comparison can keep moving after a worm bite, but the code discards other swept hits before deciding where Pip may land.

- In `advanceArena`, collect continued contact against the surviving swimming pose and keep the original relation only while it overlaps. A removed tail must not hold a relation by itself. Keep one shared overlapping-contact decision for bitten and unbitten swimmers.
- Keep one reward per step and one ordered list of swept contacts. If the first hit is a worm bite, the next blocking contact still applies in that step. Preserve hazard tie priority, the existing bonk and nudge responses, and the safe full step when nothing blocks it. Food still stops movement at its contact. Resolve a later peer bounce on both sides.
- Add fail-first regressions for a held edible relation across a growth milestone and subsequent tail bite, and for a normal-size step where a bite precedes a hazard, peer or neutral nudge. Include true separation and an exact tie. Core rules live in the [blueprint](../hungry-worm-blueprint.md#encounters-and-consequences).
- Keep controls, art, snack totals and cooldown, spawn policy, and boss or pursuit behavior within the existing contract.

### Review Amendment Verification

The fail-first cases reproduced the edible relation dropping to neutral and all three blocker types losing to an earlier bite. The shared contact update now uses the actual surviving pose, and the ordered sweep selects the first blocker after the accepted worm bite while keeping the single reward. Focused model checks passed, including removed-tail-only contact, a peer ahead of a farther hazard, and an exact tie. Eight bounded mutation cases were killed. Checking the identity of every recoiling rival closed the gap found in the first mutation pass.
