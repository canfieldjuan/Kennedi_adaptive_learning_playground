# Choose any two apples for Bear — revision 1

## Before Code

### Root Cause

The linked walk initializes exactly two tree apples and derives Bear’s request from that list. The garden’s action also picks the first available fruit by default. The tabletop already accepts the actual delivered identities, but the walking scene offers only one possible pair.

### Correct Fix Must Touch

- Expand the linked orchard to four distinct apples with IDs disjoint from Bear’s originals. Store the requested quantity independently of the orchard size in the garden model and reuse its exact-delivery and return rules. An empty or short basket keeps the walk active. An oversized basket keeps all its fruit and lets Kennedi put some back. Two fruit at Bear open the tabletop with the actual pair.
- In the linked garden, spread the four fruit across the tree and give Kennedi a shortcut that walks to the tree without picking on her behalf. Focus an available orchard apple on arrival and put focus on the next available apple when the chosen one disappears. Direct fruit clicks still walk and pick, and the existing geometry and movement controls still operate. Bear’s prompt tells her to pick any two.
- Adapt the linked model and browser tests. Verify all pairs through the garden and tabletop models, surplus recovery and absent IDs, and a desktop and portrait playthrough involving different delivered pairs. Verify that movement interruption, route exit, and replay keep the orchard consistent.

### Must Not Change

Standalone Apple Garden fruit positions, identities and three-apple request, standalone subtraction slots, routes, both linked equations, linked tabletop transfer behavior, art assets, dependencies, storage, and production.

### Assumptions and verification plan

Four apples give a useful choice and fit the existing tree at desktop and portrait sizes. The current return control can return an apple, and the child can repick fruit as needed. Run the browser test fail-first at the orchard boundary. Verify all pairs and delivery boundaries in unit tests, test adjacent routing and garden behavior in Playwright, inspect desktop and portrait captures, and run typecheck, contract check, production build, and bounded mutations on the affected guards and state transitions.

## Contract Amendment

Add assertions to the existing standalone orchard browser case to verify the old pick shortcut and focus behavior. The shared controller now renders linked-specific controls, so this adjacent test guards the protected standalone path.

The enlarged orchard makes unpicked IDs real inputs to the existing tabletop membership query. The previous model’s fallback treated every non-delivered ID as Bear’s because only the delivered pair and Bear’s originals were possible. Constrain that fallback to Bear’s original identities. Cover membership for unpicked fruit across all pair cases without changing the tabletop view.

## Cold Diff Audit

### Gaps

The local slice is implemented and verified. Hosted CI and independent review are pending. The proposed revision has not been installed or verified in the desktop web app.

### Change By Change Reconstruction

- `src/modules/addition-garden/garden-model.ts:4` adds the two linked orchard identities and keeps them separate from Bear’s originals. At `:19`, the linked setup admits any two of its four fruit. The existing delivery model at `:60` owns the shortage and surplus decisions. The original orchard and subtraction slot source still use the original five IDs.
- `src/modules/addition-garden/GardenScene.ts:72` tells Kennedi to choose any two. At `:125`, the linked orchard uses four spaced placements. At `:189` and `:207`, “To the tree” moves and sets focus without picking. Explicit fruit interaction updates the basket and moves focus to an available apple, or back to the movement controls when the tree is empty.
- `src/modules/addition-garden/linked-picnic-model.ts:17` reserves table membership for Bear’s originals and admitted transfers. The incoming pair is already supplied by the successful delivery branch, and there is no additional filtering on the view side.
- `tests/modules/addition-garden.test.ts:12` and `:35` cover excluded, duplicate, remote, short, exact and oversized delivery paths. `tests/modules/garden-linked-picnic.test.ts:15` enumerates each pair and checks both equations, pack admission and absence of unpicked fruit.
- `tests/browser/garden-linked-picnic.spec.ts:23`, `:162`, and `:226` exercise two different chosen pairs, a rejected surplus and recovery, keyboard and real touch-target geometry in portrait, empty-tree focus, replay, and route interruption. `tests/browser/addition-garden.spec.ts:209` checks the standalone shortcut and its focus behavior.

### Verification

The browser test failed first on two rendered fruits where four were expected. The final implementation exposes four and preserves the delivered identities. A second fail-first probe showed the existing table query returned true for unpicked fruit in every pair case. The same cases pass when the model checks identity against Bear’s originals.

- `npm exec -- vitest run tests/modules/addition-garden.test.ts tests/modules/garden-linked-picnic.test.ts tests/modules/garden-takeaway.test.ts` passed 54 tests after the membership repair.
- Playwright passed the linked and adjacent orchard, handoff and subtraction replay scenarios. The final linked runs cover the desktop surplus recovery, portrait keyboard selection and both picnic stages. The captures show a portrait tree with four usable controls and the two-apple basket beside Bear’s table on desktop.
- Change workflow contract and production build, including TypeScript, passed.

Effect trace — fruit identity starts at the selected orchard button. Its ID moves into the basket. The existing delivery model verifies exactly two, and the successful delivery branch takes its IDs from that basket. The browser identifies those same buttons in the tabletop, sees both move onto and off the same table, and verifies that both equations render.

Mutation — 8 controls and 12 kills across the main and membership runs. Main cap 2 GiB, swap off, 32 seconds per case and 205 seconds total. Membership cap 1 GiB, swap off, 15 seconds per case and 35 seconds total. The main run predates the table membership correction. The supplementary run exercises the correction and the linked browser scenarios were rerun on the final code.
