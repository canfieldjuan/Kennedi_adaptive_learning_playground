# Sparkle Snakes · play time during pause and graphics recovery

## Before Code

### Root Cause

PR #216, Codex thread PRRT_kwDOTPmar87Hvzbv. The standalone entry introduced
in 6d284b7 supplies only the break and page visibility to SessionTimer
(prototype/main.ts:38). The render loop also checks game.paused. Graphics
loss pauses a hunt or clash, but a result can be covered by the recovery
notice without changing the pause state. The shared clock samples the
entry's predicate independently of rendering.

### Correct Fix Must Touch

- prototype/main.ts owns session eligibility and the two Babylon context
  callbacks. Exclude manual pause and graphics recovery from elapsed play.
  Continue checking for a parent break while suspended. When graphics return
  leave an interrupted round paused until Resume. A restored result can count
  immediately. Keep existing screen visibility and blocking rules.
- prototype/check.mjs checks the actual stored play time in a built browser
  run. Exercise pause in a hunt and clash, resume, context loss while active,
  recovery before resume, result loss without pause, and counting after
  restoration. An already reached limit must win even if restoration arrives
  later. Verify active play, finale and result continue to count.

### Must Not Change

Leave the shared timer and storage, picker policy, game balance, original
games, production routing and parent settings intact. The test page uses
temporary browser storage only.

## Contract Amendments

None.

## Cold Diff Audit

### Gaps

No outstanding issue in the local reproduction. The graphics test uses
desktop Chrome WebGL context loss. Physical iPad behavior remains unverified.

### Change By Change Reconstruction

- prototype/main.ts:36–42 supplies the session clock with the same suspension
  test used by the render loop at line 236. The Babylon callbacks at lines
  206–217 set and clear recovery independently from the manual pause state.
- prototype/check.mjs:141–144,165–236 reads the saved time before and after
  each suspension, drives real WebGL loss and restoration, checks counting
  during resumed play, clash and result, then exhausts the shared clock
  during recovery and verifies that the break remains visible.
- docs/work-contracts/sparkle-3d-session.md:3–28 records the defect and scope.

### Contract Traceability

The entry owns the wrong eligibility decision. The browser checks exercise
that decision via the stored session clock. The shared timer, settings,
gameplay, picker and launcher remain untouched.

### Verification

- At be90adf the new prototype/check.mjs assertion failed on all five
  suspended states. The paused hunt went from 8000 to 9000 ms and the lost
  result from 18000 to 19000 ms.
- After npm run snakes:build, the same Chrome run held the paused hunt at
  6000 ms, the lost hunt, restored pause and paused clash at 7000 ms and
  the lost result at 10000 ms. Resumed hunt, active clash, visible result
  and restored result all advanced. Parent break survived restoration.
- Focused Vitest passed 32 tests across sparkle-3d, session-clock and
  session-timer. Typecheck, work contract and diff checks passed.
- All 12 suspension controls passed. Neutralizing each corresponding guard
  or transition tripped its assertion under the same resource limits.
