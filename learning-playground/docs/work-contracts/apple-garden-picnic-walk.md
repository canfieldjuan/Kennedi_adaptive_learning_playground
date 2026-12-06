# Walk to Bear’s linked picnic — revision 1

## Before Code

### Root Cause

The linked-picnic route opens a tabletop whose basket is populated from a fixed list. Even though the original Apple Garden already handles walking, picking, and approaching Bear, the linked activity has no spatial entry and its fruit cannot originate from the garden inventory.

### Correct Fix Must Touch

- Open the existing garden scene from the linked-picnic route using the linked round’s two pickable apples and three original apples on Bear’s table. Reuse arrow/tap movement, orchard picking, basket previews, the return action, Bear’s destination, and narration. The shared garden model owns proximity, fruit locations and exact delivery. Two pickable fruit provide a short first walk with a visible choice of pick order and a way to put fruit back.
- On the first successful interaction at Bear, pass the actual basket fruit IDs into the tabletop. End the walking scene’s input, animation and speech lifetime before opening the tabletop. The linked model uses those delivered IDs for table membership and packing, and the scene shows the same marks in the garden basket and tabletop. Keep the two existing arithmetic prompts and send replay back to a fresh garden walk. Exiting either stage leaves a clean state on reentry.
- Update the normal route, garden scene/model and linked tabletop scene/model. Scope any CSS to the marks for the brought apples. Verify the model and browser tests for the normal Math entry, direct entry, early delivery, fruit identity, input cancellation, replay, wrong answers, portrait/reduced motion and the original garden behavior.

### Must Not Change

Original garden’s two-plus-three walking and animated handoff, standalone subtraction and the Math chooser’s routes, arithmetic or progression outside this round, storage, dependencies, and art assets.

### Assumptions and verification plan

The user approved the full walk as the entry to the existing linked activity. Keep its equations at three plus two and five minus two. The tabletop transfer remains the apple handoff after arrival. Test the missing walking entry before implementation, then use targeted garden model/Playwright suites, typecheck, contract check, build, and visual inspection of the walk and tabletop. Test movement interrupting a queued delivery, and route exit during movement. Probe changed admission and transition guards with bounded neutralizing mutations before requesting review.

## Cold Diff Audit

### Gaps

The playable slice is implemented and locally verified. Hosted checks and independent review are pending publication. Production and the installed desktop app have not been exercised for this revision.

### Change By Change Reconstruction

- `src/app/main.ts:144` changes the linked route entry to the walking adventure. The Math entry and direct route both exercise it.
- `src/modules/addition-garden/garden-model.ts:17`, `:33`, `:44`, and `:60` initialize the linked orchard and apply the existing proximity and delivery rules to the active setup. The model test checks no fruit, one fruit, both fruit, return and re-pick, duplicate pick, excluded fruit, and remote delivery.
- `src/modules/addition-garden/GardenScene.ts:38`, `:124`, `:176`, and `:216` open the existing walk, render the two orchard controls and carried identities, and transfer the actual basket on successful arrival. The route clears the walk before opening the table, and replay clears the table before starting the walk. Browser cases exercise both orders of teardown.
- `src/modules/addition-garden/LinkedPicnic.ts:19`, `:49`, and `:181` build one table and basket from the delivered IDs, reuse the existing transfers and answers, and route replay through the walking entry.
- `src/modules/addition-garden/linked-picnic-model.ts:9`, `:13`, and `:33` carry the delivery as round data and use membership to admit transfers. The arithmetic tests cover add and pack orders, duplicate and original apple rejection, and wrong or early answers.
- `src/modules/addition-garden/garden.css:175` marks the two pickable and carried apples in this walking mode. The desktop capture shows the marked pair beside Bear’s three. The existing tabletop style marks the pair in their basket and on the table.
- `tests/modules/addition-garden.test.ts:12` probes the linked delivery at its owner. `tests/modules/garden-linked-picnic.test.ts:12` drives the tabletop from a supplied delivery.
- `tests/browser/garden-linked-picnic.spec.ts:25`, `:153`, and `:196` verify the Math entry, direct entry, empty and partial delivery, the same fruit from orchard to basket to table and back, replay, reduced motion and portrait controls, arrow interruption, and exiting during a walk.

### Verification

Against the merged base, the linked browser test failed on the absent walking region. The same test now traverses both stages and verifies the original fruit IDs. These local checks passed.

- `npm exec -- vitest run tests/modules/addition-garden.test.ts tests/modules/garden-linked-picnic.test.ts tests/modules/garden-takeaway.test.ts` passed 46 tests.
- The linked Playwright scenarios and the adjacent orchard click passed together in the final run. The original handoff, original counting, Math chooser, standalone subtraction, and subtraction replay also passed in the adjacent browser run.
- Typecheck, change workflow contract, and the final production build passed. The desktop garden and completed table plus the portrait transition were visually inspected.

Effect trace — the route now opens the garden. The model controls both pickup and successful arrival at Bear, and the successful-arrival branch passes the model’s basket IDs to the tabletop constructor. The end-to-end assertion traces those same IDs through both equations and back into Bear’s basket.

Mutation — five unmodified controls passed. Ten probes caught missing admission checks, lost basket identities, or skipped scene cleanup. The model and browser children stayed under a 2 GiB process-tree cap with swap off, 25 seconds per run and 155 seconds total. The final browser and build runs also include the subsequent accessible renumbering of the two orchard buttons. The renumbering leaves the mutated code paths untouched.
