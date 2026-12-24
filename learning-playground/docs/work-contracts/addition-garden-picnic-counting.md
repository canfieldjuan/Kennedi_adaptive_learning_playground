# Count together at Bear's picnic — revision 1

## Root Cause
The merged garden moves individual apples into the picnic, then renders a generic row with an unlabeled split. Counting highlights apples, but a `Set<number>` only remembers membership. Retapping an earlier apple speaks the running total instead of its number. There is no visible link between the two groups of apples and the equation.

## Correct Fix Must Touch
- `GardenScene.ts` presents a tabletop close-up when the last apple lands. The two named groups use the existing Bear and delivered apple counts. First touch assigns the next ordinal, updates the badge and speaks the number. Retouch repeats the same ordinal. A map is the sole owner of each spot's assigned number. Closing/reopening retains the marks; replay clears them. Existing speech, modal, optional count, answer and cloth actions stay available.
- `garden.css` gives the apples room on the same gingham table, visibly splits the groups by ownership, then brings them closer on the correct answer beside the completed equation. Use the existing garden palette and sprites. Keep touch targets and focus visible in portrait. Existing reduced-motion CSS disables the brief celebration movement.
- `addition-garden.spec.ts` extend existing desktop/portrait playthroughs to verify group sizes, out-of-order touch, stable visible/spoken count for retouch, close/reopen, correct answer, replay reset, and portrait fit. Use existing browser entry points and speech seam. No new dependencies.

## Must Not Change
Garden movement, apple handoff timing, answer validation, app routes, Number Train, stored progress, shared assets and production deployment. Counting is optional and the child can touch the apples in any order. Each distinct apple adds exactly one to the tap count. No timing requirement.

## Design
Keep the original pink gingham, cream panel, warm brown tabletop edge and green celebration. Use the existing rounded garden type and apple illustration. The counting layout reads Bear's apples + Your apples across the table, followed by the equation and answer. The apple badges respond to touch and the only celebration motion is the two groups joining.

## Verification
Target the live browser counting, portrait and modal cases, typecheck and work-contract check. Capture desktop and portrait evidence. Exercise repeated-first and later taps, unfinished and solved visits, and replay reset. Neutralize the ordinal fallback and celebration routing in isolated copies under bounded resources where the change controls behavior.

## Implementation summary
After final delivery, Bear invites the child to count. The tabletop shows Bear's two apples and the three delivered apples in labeled groups. The first touch lights and numbers an apple. Later touches say the original number. The apple marks survive closing and reopening the picnic and reset on replay. A correct answer brings the groups together and focuses Bear's celebration heading, with the equation resolved and cloth selection available.

## Cold Diff Audit
- `src/modules/addition-garden/GardenScene.ts:53,297,337,368,383,415` replaces membership with an ordinal map, invites counting after delivery, renders counted spots and named ownership groups, joins groups when the existing answer is accepted, and clears the map on replay. The model remains the owner of inventory and answer validation.
- `src/modules/addition-garden/garden.css:66` styles the tabletop, badges and group movement from the existing garden palette. The narrow layout stacks the groups so they remain in view. The existing media rule switches the animation off in reduced motion.
- `tests/browser/addition-garden.spec.ts:38,141` extends the real playthroughs with stable ordinals, speech requests at the browser speech boundary, keyboard activation, incorrect-answer recovery, reopening, replay reset, reduced motion and a 320-pixel fit check.
- This contract records the agreed playable step and its evidence. No unrelated source, assets, settings, or game paths changed.

Four targeted Playwright scenarios passed, plus the final enhanced portrait test. Typecheck, contract check and production build passed. The production build reports the existing large-chunk warning. Visually inspected the desktop completion and portrait counting screenshots. The test observes speech requests to the browser rather than depending on the machine's installed voice.

Mutation: passing unmodified control. The `walk, carry, combine` regression killed neutralizing the retained ordinal (retap changed the badge), the correct-answer animation trigger (expected join animation absent) and the replay reset (old counted spots remained). Whole process tree 2 GiB with swap off, 50 seconds per run and 210 seconds total. Results and screenshots are preserved outside the worktree.

## Gap audit
Implementation is staged and locally verified. Independent review and GitHub CI are pending for the successor. The predecessor is merged to main. No installed verification of this successor.
