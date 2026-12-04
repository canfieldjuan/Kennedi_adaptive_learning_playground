# Play another take-away problem — revision 1

## Root Cause
Bear’s take-away picnic recreates the same five-apple, pack-two round on every replay. Table slots, basket capacity, answer choices, and spoken equation are pinned to that one configuration in the scene.

## Correct Fix Must Touch
- `takeaway-model.ts` owns a small, closed sequence of authored problems. Opening the game uses the familiar five minus two. Play again advances to six minus two, four minus one, then six minus three before returning to the first problem. Adjacent problems differ even at the wrap. Use one immutable plan for the prompt, initial slots, packing target, and answer options, and derive progress from the chosen fruit identities.
- `BearTakeaway.ts` rebuilds a fresh board on replay, preserving stable apple positions within a round. The remaining fruit, basket status, answer options, equation and speech must reflect the problem actually played. Count marks and motion reset with the board. Retire previous board listeners before showing the next game. Continue offering optional counting, incorrect-answer recovery, and the same route entry points.
- `garden.css` fits the six-apple board on narrow screens without reducing the existing touch target. Other existing picnic art and interactions stay in place.
- The model and browser tests cover first play, every replay boundary including wrap, distinct in-board apples, packing targets of one through three, result/choice consistency, resets, focus and reduced motion. The browser verifies the spoken values use the same plan and that an obsolete detached control cannot affect the next board.

## Must Not Change
Addition, other games, game routes, scoring, stored progress, production and assets. Authored examples define the playable deck. Replay is not a difficulty gate, and the child can answer without tapping every remaining apple. The requested basket size is the subtrahend, so packing stops at that number before the question appears. An apple outside the current table or already in the basket cannot remove another apple because only present fruit can be taken away.

## Verification
Fail first with the existing completed picnic followed by Play again, which should still show five rather than six. Run the targeted model, Playwright and build checks after repair. Test every authored equation and both standard and portrait reduced-motion paths. Use bounded clause neutralizations on the new or moved boundaries, including board transition and stale listener cleanup.

## Implementation summary
Play again advances the authored plan. The active plan supplies the number of slots, packing target, order of nearby answer choices, and equation. The packing phase is derived from distinct fruit actually moved. The board uses the same remainder for visual, input and spoken feedback. Each replay binds a fresh board and clears basket and count marks. Each six-apple layout fits portrait without shrinking targets below 44 CSS pixels.

## Cold diff audit
Pending.

## Gap audit
Varied take-away rounds are implemented and locally verified. Hosted CI and independent review are pending for this slice. It is not merged or installed. No successor ordered.
