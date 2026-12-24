# One picnic, two stories — revision 1

## Root Cause
Addition and subtraction are separate routes with independent tables. Kennedi has no round where she can see the same apples go from three to five and back to three.

## Correct Fix Must Touch
- Add one Math chooser entry and route for the linked story. Reuse the existing garden, Bear, basket and apple art and tabletop styling. The current addition, subtraction and train activities keep their own routes and behavior.
- A closed story model owns the three original apples, two brought apples and sequence of bringing, answering the sum, packing, and answering the remainder. The same five identities determine visible fruit and both answers. During packing Bear asks for the two apples Kennedi brought. This excludes packing Bear's originals because that would demonstrate an equal-sized subtraction without showing what happens when she removes the very apples she added. Original apples remain available to count when the question is open. Packing follows a correct sum so the child first sees the five-apple total she is about to undo.
- One tabletop view shows the existing three apples and two in the child's basket on entry. Keep the same DOM apple controls and slots across the round. Tapping the two from the basket moves them to the table, then optional count taps and answer choices show 3 + 2 = 5. An explicit Pack your two apples action changes the prompt while retaining all five. Move those two marked apples to Bear's basket, count what is left, then reveal 5 − 2 = 3. Wrong answers offer a gentle recount. Replay resets the room and counts. Back to Math remains available throughout.
- Preserve keyboard focus, native controls, touch size and reduced motion. Verify actual identities and the same mounted table in the browser. Verify model phase, distinct transfer and answer boundaries, normal/reduced motion, input, replay and route exit.

## Must Not Change
Existing addition and subtraction games, progression or storage, artwork files and production. Counting the visible fruit is optional once the operation is performed. No timing locks or unrelated prerequisites.

## Verification
Target the linked model and Playwright scenarios, adjacent garden tests, typecheck and build. Inspect a portrait capture. Run bounded neutralizing mutations on the new admission and state guards before publication.

## Implementation and cold diff
- `src/app/router.ts:14` and `src/app/main.ts:9` register and tear down the dedicated linked picnic route. `src/modules/addition-garden/GardenScene.ts:31` adds its Math card.
- `linked-picnic-model.ts:10,19,36,43,48` owns the phase union, stable fruit identities, table membership, transfers, answers and bridge. The UI projects the model's transfer result to enable controls. It keeps the same DOM nodes across both operations at `LinkedPicnic.ts:82,101,119`, presents both equations after the correct answers, and resets or aborts its listeners on replay or exit.
- `garden.css` adds only linked tile and screen presentation, including spacing for shorter viewports. No artwork changes.
- `tests/modules/garden-linked-picnic.test.ts` exercises both apple orders, duplicates, original apple rejection, wrong phase and wrong answers. `tests/browser/garden-linked-picnic.spec.ts` verifies the same table and apple nodes, optional counts, rejected instructions, normal motion, portrait/reduced motion, focus, replay and route exit.

45 targeted units passed. Three adjacent browser scenarios passed. The final two linked browser cases, typecheck, work-contract check and build passed. The initial build rejected `includes` on an empty-or-one-apple tuple; a direct read of its only possible slot preserves the type. The initial browser control mistakenly addressed a deliberately hidden button with a visible-only locator; the corrected test targets that DOM element explicitly and the clean control passes. The completed 720-pixel capture and 320-pixel bridge capture were inspected.

Mutation: 24 neutralizations and 2 transition replacements were killed. Controls passed. The UI transfer projection now uses the model decision and has separate neutralizations for transfer and count eligibility; it supersedes the older combined UI probe. Whole process tree cap 2 GiB, swap off, 25 seconds per run under bounded main and projection sweeps. Raw assertion logs and reports are durable.

## Gap audit
Linked story implemented and locally verified. Hosted CI and independent review pending. Not merged or installed. No successor ordered.

Layout observation: the initial desktop completion capture included both equations and replay but clipped the card’s bottom edge at a 720-pixel viewport. Compact only the linked panel’s spacing and equation line height on shorter screens so the completed story can be seen together.
