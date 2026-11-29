# Bear’s take-away picnic — revision 1

## Root Cause
The garden currently ends with addition. Kennedi has no playable way to move apples off the table and count what remains. The operator approved the first take-away round, starting with five visible apples and packing two for Bear before answering how many are left.

## Correct Fix Must Touch
- Add one route and a Math chooser card for a standalone round. Link to it from the completed addition picnic without making addition a prerequisite. Repeat play starts a fresh round and Back to Math uses the existing chooser.
- A typed take-away model owns the packed apple identities, the packing/counting/complete phases, and the correct-answer predicate. Picking the same apple twice cannot pack a second one. On the second distinct pick the round opens counting. The table filters the same five apple ids against the basket state. The requested two apples is the subtrahend. Accepting more would change the question to a different equation. Answering before packing would skip the visible subtraction, so the model admits answers after the two apples move.
- A tabletop scene reuses the existing garden art, buttons and speech. Each packed apple moves visibly from its table slot to Bear’s basket. Commit each tap once, with no motion callback or timer controlling the inventory. Keep stable target slots and accept another legitimate apple tap while the first animates, including in reduced motion. After packing, optional taps light and number the three remaining apples. A correct choice reveals 5 − 2 = 3 and Bear celebrates. An incorrect choice preserves all fruit and prompts a recount.
- Share the existing ordinal assignment between the two picnics so retapping an apple repeats its assigned number. Keep the addition board and all other game paths unchanged.

## Must Not Change
Movement, addition lesson expectations, Number Train, parent settings, stored progress and deployment. The first round uses fixed quantities and the existing art. No custom speech service, new art or dependency.

## Verification
Vitest verifies the two distinct choices, duplicate rejection, post-packing immutability, answer phase, wrong answer, completion and replay. Playwright uses Math, the addition exit, keyboard/pointer, normal and reduced motion, rapid input, optional counting, wrong and correct answers, replay, and route exit. Capture desktop/portrait evidence and run typecheck and build. Neutralize changed model and UI conditions with bounded test runs before publication.

## Implementation summary
Kennedi can open the round from Math or from a completed addition picnic. Five indexed slots stay in view. Tapping a distinct apple commits its identity to Bear’s basket and animates the image there. A second distinct tap opens counting. The three remaining apples keep the numbers she gives them. Incorrect answers encourage recounting. The correct answer reveals the equation. Play again resets the table and leaving releases the scene.

## Cold Diff Audit
- `src/app/router.ts:13,26,54` adds the route to the existing parse/navigation union. `src/app/main.ts:9,114,139` connects the view and teardown to the route lifecycle.
- `src/modules/addition-garden/GardenScene.ts:30,359,365` adds the Math chooser and completed-picnic links and delegates stable numbering. `garden-model.ts:151` extracts the existing ordinal assignment without changing its semantics.
- `takeaway-model.ts:5,19,27` owns the bounded packing states, distinct picks and phase/answer checks. The table and basket are two views of the same apple identities.
- `BearTakeaway.ts:72,96,116,142` projects the round onto stable table/basket slots, animates committed picks from their measured origin, switches input to counting, and resets or releases state on replay/exit. No animation callback controls inventory or answer admission.
- `garden.css:112` adds the third chooser card, responsive table close-up, and packing motion. Existing reduced-motion treatment applies. No asset files changed.
- `tests/modules/garden-takeaway.test.ts:5`, `tests/browser/garden-takeaway.spec.ts:3,75`, and `tests/browser/addition-garden.spec.ts:307` verify distinct packing and conservation, answer/replay, native pointer and keyboard behavior, route exit, the completed addition link, and narrow/reduced-motion rendering. All changes trace to the approved slice.

Sixty-nine targeted unit tests passed. The five-case browser run covered addition, both chooser destinations, and take-away. The final take-away rerun passed both cases and the updated addition-link browser control passed. Typecheck, contract check and build passed with the existing chunk-size warning. Desktop and 320-pixel portrait screenshots were inspected. One early mutation control incorrectly expected keyboard focus to persist after a double-click on an empty patch. The same probe now checks focus after an actual keyboard activation, and the revised control passed.

Mutation: seventeen neutralizing tests and one transition replacement were killed by assertions. The first pack opening counting was the transition replacement, not a neutralizing kill. Both model/browser controls passed. Run limits were 2 GiB for each process tree with swap off, 25 seconds per invocation and 200 seconds total for the main sweep. The supplemental sweep was bounded by 105 seconds overall. Durable logs identify targets and failing assertions.

## Gap audit
First playable take-away round implemented and verified locally. Hosted CI and independent review remain pending for this slice. Not merged or installed. No successor authorized.
