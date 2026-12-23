# Hungry Worm: The Bite Test Steps the Clock

Test-only repair, 2026-12-23. No game behaviour changes. It clears the way for
PR 219, whose required check this test has failed twice.

## Before Code

### Root Cause

- `tests/browser/hungry-worm.spec.ts:100` plays in real time and looks for
  things that are only true for a moment. The game shows a bite for 0.18
  seconds (`biteSeconds`, `worm-model.ts:50`), and the test must look inside
  that window.
- On a slow machine it looks too late. Actions runs 50545107831 (main),
  50586130377, 51401005685 and 51412761757 (attempt 3) each failed on this test
  alone. The two on PR 219 read `piece:4`, then nothing.
- The bite isn't the only race. With the browser slowed four times, the old
  test fails 4 of 4, earlier: Pip is steered down too late and misses the bug.

### Correct Fix Must Touch

- `tests/browser/hungry-worm.spec.ts`: this test only. It holds the page's
  clock still and steps it, as the boss round test in the same file does. Steps
  are shorter than a bite, so nothing is skipped.
- This contract.

### Must Not Change

- The game, its timing and every other test.
- **What this test proves:** fruit first; bugs unlock at Small and the bug at
  919:568 is then eaten; the view zooms out as Pip grows; tiny worms unlock at
  Medium, and one is then bitten at the head or tail and is still in the arena;
  the arena and joystick fit after the screen is turned.
- No retries, no longer timeouts, and `piece` is still not accepted as the
  first bite.

## Evidence

- Old and new test at normal speed and slowed 4 and 8 times.
- Both tests fail when the game doesn't bite, when a bite removes the whole
  worm, when the first bite is a `piece`, and when bugs can never be eaten.
- The rest of the file, `npm test` and `npm run typecheck`.

## Cold Diff Audit

Read against `origin/main` (27888a8) on 2026-12-23.

### Gaps

- change without contract trace: none.
- contract requirement not delivered: none.
- protected surface touched: none. No file under `src/` changes.
- Noted, not changed: neither the old nor the new test notices bugs being
  edible while Pip is Tiny. Two unit tests in `hungry-worm.test.ts` do.

### Change By Change Reconstruction

`tests/browser/hungry-worm.spec.ts`, in the bite test only:

- `:104` and `:106` install the page's clock and hold it still.
- `:109` `playUntil` steps 40 ms at a time until a moment is reached, for at
  most four seconds of play, then fails by naming the moment.
- The waits for Pip's place, the eaten bug and the zoom now use it. Medium and
  the first bite get a wait of their own before the checks that were there.
- Every other check in the test is as it was.

### Contract Traceability

- `hungry-worm.spec.ts`: the one test named under Correct Fix Must Touch.

### Verification

- Old test: 4 of 4 pass at normal speed, 0 of 4 when slowed 4 times, 0 of 4
  when slowed 8 times. New test: 5 of 5, 4 of 4 and 4 of 4.
- Five deliberate breaks of the game are caught by both tests.
- `npm test`: 1127 of 1127. `npm run typecheck` is clean. All 9 Hungry Worm
  browser tests pass.
