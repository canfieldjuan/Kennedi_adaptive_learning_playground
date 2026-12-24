# Give Bear a different pile on replay — revision 1

## Before Code

### Root Cause

The linked adventure starts the same garden setup on every replay. Its tabletop also reads Bear’s original pile from a fixed list, so changing only the garden would leave the equations and answer validation out of sync.

### Correct Fix Must Touch

- Keep two linked plans in the garden model. A fresh entry begins with three of Bear’s apples. Replay alternates to two and then back to three. The four orchard apples and Bear’s exact request for any two apply to both plans.
- The adventure carries the selected starting pile through walking and delivery. Feed Bear’s original identities and the two delivered orchard IDs to the existing tabletop model. Use the pile to calculate visible fruit, the two equations, their choices and validation. With two original apples, the equations are 2 + 2 = 4 and 4 − 2 = 2.
- Advance on the completed tabletop’s Play again action. Replay creates a fresh walk, empty basket and orchard. Old tabletop controls cannot advance again from the new scene, and a new visit via Math starts with the first plan.

### Must Not Change

Standalone Apple Garden and standalone subtraction behavior, movement, four-apple orchard geometry, picking and delivery gates, action labels, route URLs, assets, dependencies, and saved progress.

### Assumptions and verification plan

Alternate the two starting piles deterministically so there is a change on each replay. Verify the missing two-apple starting pile fail-first in Playwright. Verify all orchard pairs on both plans, membership and answer rejection, and both full equations in a browser round that replays, checks stale or early actions, cycles back, and re-enters from Math. Run adjacent garden tests, typecheck via production build, change contract check and bounded mutations of affected membership, answer, and replay conditions.

## Cold Diff Audit

### Gaps

The playable slice is implemented and verified locally. Hosted CI and independent review are pending. The production deployment and installed desktop app have not been verified for this revision.

### Change By Change Reconstruction

- `src/modules/addition-garden/garden-model.ts:19` defines the two starting piles with one shared orchard and request. At `:38`, the next mode follows the current plan; `:104` derives the walking table count from that plan’s identities.
- `src/modules/addition-garden/GardenScene.ts:39` starts the original plan on entry and advances on the tabletop replay callback. At `:246`, the garden passes the plan’s originals and the actual delivered pair together. The standalone garden still uses its own setup.
- `src/modules/addition-garden/linked-picnic-model.ts:14` stores the delivery. At `:22` and `:34`, the model derives table membership and count from that delivery. Transitions carry it through adding, packing and both answers.
- `src/modules/addition-garden/LinkedPicnic.ts:28` derives labels, visible slots and choices from the same delivery. At `:182`, only a completed round can advance, and teardown stops the old replay handler.
- `tests/modules/garden-linked-picnic.test.ts:14` verifies cycle and fresh inventory. At `:28`, all six delivered pairs run on both piles and exercise rejection for absent fruit and wrong answers.
- `tests/browser/garden-linked-picnic.spec.ts:261` verifies 3 → 2 → 3 in play. It checks a different pair in the portrait replay, early replay refusal, an old handler after the new basket has fruit, both equations, and a new visit from the smaller pile through Math.

### Verification

The fail-first browser test reached replay and found three apples where two were expected. The final focused replay test completed the exact same path and verified the new pile and equations. The source diff was checked against the written boundaries.

- The targeted addition, linked picnic and take-away unit suites passed 61 tests.
- Six linked and adjacent browser scenarios passed. The focused replay ran again with strengthened stale-action and fresh-visit assertions. The completed smaller round was visually inspected at the portrait viewport.
- The change workflow contract check and the TypeScript production build passed.

Effect trace — on replay the garden picks the next plan. Its actual original fruit cross the delivery boundary with Kennedi’s picked apple IDs. The tabletop uses those IDs for the starting display, placements, answer choices and verified totals, which the browser observes in both rounds.

Mutation — 6 unmodified controls passed and the targeted tests killed 11 mutants. The sweep used 2 GiB process tree, swap off, 38 seconds per case and 215 seconds total. The early-replay and stale-replay mutants both failed in the full browser scenario.
