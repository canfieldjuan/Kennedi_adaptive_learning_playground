# Bear’s picnic order — revision 1

## Before Code

### Root Cause

One picnic, two stories gives the child the number to pick, and its tabletop transitions after exactly two transfers. There is no activity that starts from a pictured pile and a desired total and lets the child work out the missing quantity by collecting real fruit.

### Correct Fix Must Touch

- Add a Bear’s picnic order tile and route using the existing garden and linked tabletop. The garden shows two of Bear’s apples and asks for five altogether. The child can pick any of four apples, revisit the tree, and return extras. The order plan derives the delivery requirement from target minus the original pile. Bear gives the existing shortage and surplus feedback on arrival.
- Pass the real original pile and chosen three orchard IDs to the existing tabletop. The tabletop tracks distinct moved IDs until every delivered fruit has moved in each direction. It shows 2 + 3 = 5 after addition and 5 − 3 = 2 after packing. Tabletop copy and controls must accommodate both the two- and three-apple transfers. Correct answers, wrong answers and replay retain their current stage behavior.
- Replay the order from a fresh walk. Keep the linked adventure’s existing two starting piles and orchard choice. Verify through the normal Math entry, direct route, keyboard and portrait.

### Must Not Change

Original Apple Garden handoff and standalone subtraction, the linked adventure’s two-apple request and replay sequence, art assets, inputs and movement, routes other than adding the order, storage, dependencies, and production.

### Assumptions and verification plan

One separate Math entry gives direct access to the new question. The shared orchard retains four choices. Run a fail-first browser test before source changes. Test all three-of-four combinations, no early transition or double counting, wrong or incomplete answers, the short/oversized recoveries and the full browser order. Run adjacent garden slices, contract check, TypeScript/build and bounded mutations for changed guards and stage transitions.

## Contract Amendment

The portrait capture shows that the camera crops Bear’s table when the explorer reaches the tree. Keep a compact visual reference to Bear’s original fruit and target in the existing dialogue while the child walks or picks. Project the same plan identities and target, and scope the styles to this reference. Verify it at the portrait tree, with no effects on other game views.

## Cold Diff Audit

### Gaps

The order is implemented and staged locally. Hosted CI, independent review, production and installed desktop verification remain pending.

### Change By Change Reconstruction

- `src/app/router.ts:15`, `:28`, and `:58` register the new hash route, and `src/app/main.ts:147` starts the adventure in order mode. The browser uses both the Math entry and direct route.
- `src/modules/addition-garden/garden-model.ts:19` and `:31` define the pictured starting pile and target. The same model subtracts two from five to make the delivery request and retains the existing exact-delivery and return handling.
- `src/modules/addition-garden/GardenScene.ts:34` exposes the order in Math and starts its plan at `:40`. At `:84` and `:102`, Bear states the goal and shows his original apples even while the camera follows the child. Short and oversized baskets get the existing delivery feedback. `garden.css:47` styles the order’s picture.
- `src/modules/addition-garden/linked-picnic-model.ts:22` and `:38` project each fruit’s location from the set of distinct moved identities. The transfer stays open until the full delivered set moves. `LinkedPicnic.ts:32` and `:67` use the actual quantity in the packing prompt and control.
- `tests/modules/garden-linked-picnic.test.ts:67` and `:111` exercise every three-of-four choice, remaining inventory, shortage, surplus, duplicate and unpicked fruit, wrong answers and early transitions. `tests/browser/garden-linked-picnic.spec.ts:355` verifies keyboard selection, correction in both directions, the same chosen fruit and both equations on the portrait run, replay, direct entry, and the persistent pictured goal. The earlier linked browser case checks that the picture is scoped to the order.

### Verification

The merged base failed on the missing Math entry. The first portrait iteration reached the tree, but the camera left Bear’s original pile off-screen and the new in-viewport visual reference check failed. The final order displays the actual starting identities beside the target while leaving the garden camera and pickup behavior intact.

- 66 targeted model tests passed. Five order, linked adventure, original handoff, and standalone replay browser scenarios passed in the first sweep.
- The final change workflow contract and TypeScript production build passed.

Effect trace — Bear’s actual original fruit and target supply both the picture and the exact delivery rule. After a short or oversized visit, the chosen IDs are still in the orchard or basket. On exact delivery, those IDs populate the tabletop; the browser checks that the equations wait for all three and that Bear’s basket receives that same set.

The final order and existing linked adventure browser checks also passed with the portrait reference in place. Mutation — 6 unmodified control executions passed and 14 mutants were killed. Both runs used a 2 GiB process-tree cap with swap off and 38 seconds per case. The main run was bounded at 150 seconds and the portrait projection run at 105 seconds.
