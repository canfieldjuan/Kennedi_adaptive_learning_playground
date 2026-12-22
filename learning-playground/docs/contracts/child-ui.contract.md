# Child UI Contract

## Navigation
- Child-facing navigation must be icon-first.
- Text labels are optional support, never required for navigation.
- Each main screen may show no more than 4 primary choices.
- Every primary action must be tappable.

## Touch targets
- Selectable play objects must be visually large (minimum 80px by 80px).
- Wide command buttons may be shorter than play objects, but must remain at
  least 56px tall and 96px wide.
- Compact Home and Repeat utility controls may be 44px minimum.
- Primary targets must include forgiving hit zones larger than the visible asset.
- Interactive objects must not be packed tightly together.
- An accidental tap or missed touch never changes progress or character state.

## Input priority
Preferred interaction order:
1. Tap
2. Tap-then-select
3. Tap-and-hold
4. Drag only when the activity requires it

## Feedback
Every interaction must produce feedback:
- Correct: snap/glow/sound/speech/animation
- Incorrect: bounce/gentle cue/retry
- Idle: subtle prompt after delay
- Completion: show the result, then let the child choose what happens next

## Failure behavior
Wrong answers must:
- Not remove progress
- Not shame the child
- Not display red X as primary feedback
- Offer one hint after repeated miss

By default, a clearly signaled obstacle may have a small, reversible consequence.
Show it on contact and let the player recover through ordinary play right away.
Use neutral or playful feedback. Earned stars, unlocks and collected items stay safe.

In an [arcade mode](arcade-play.contract.md), a signaled hazard can damage
the character or end an attempt. The child must be able to see what caused
the outcome, even with sound off. Touch errors alone never count as hits.

## Session rules
- Activities must be short (15-300 seconds). Exception (owner, 2026-12-19): a
  game whose own work contract says so may run until the child leaves, and it
  must stop when the parent session limit is reached.
- Parent may set session limits.
- No autoplay next activity.
- No infinite feed (scrolling content lists or autoplay chains).
