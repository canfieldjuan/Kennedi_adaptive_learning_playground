# Change Contract: the session limit stops every game

Issue #209. Owner decisions, 2026-12-19 (answers to four questions):
"Break screen now", "Games show the break screen", "Survive; reset after
1 h away", "Yes, stop it too" (Sparkle Snakes).

## Before Code

### Root Cause
`SessionTimer` (`src/app/session.ts`) calls its handler once when
`session_limit_minutes` (default 20) is reached and then stops. The only
handler (`src/app/main.ts`) says "Time for a break! You did great today."
Nothing ends the game on screen, and only the Learning Runner checks
`limitReached()`. The clock also lives only in memory, so a reload, or a
trip to Sparkle Snakes (a separate page) and back, starts it at zero again.

### What she sees after this change
- **At the limit, in any game:** the game ends right away and a calm break
  screen appears: "Time for a break!" with one big Home button (at least
  80 px). The voice says "Time for a break! You did great today." once.
  Any video or voice that was playing stops (the break screen replaces the
  game, whose views are destroyed). The Learning Runner keeps its own
  accepted behaviour (it slows to a quiet stop with only Home).
- **Home after the limit:** Home looks the same. Every game she taps opens
  the break screen instead (the Learning Runner opens its quiet stop).
  The parent area stays reachable.
- **Reloads and Sparkle Snakes:** session time counts across reloads and
  trips to Sparkle Snakes. Only time spent playing counts: a hidden tab,
  a closed app and time on the break screen do not.
- **A new session** starts when she has not played for an hour (the app
  closed, hidden, or sitting on the break screen). After that the games
  open normally again and the clock starts from zero.
- **Sparkle Snakes** reads the same clock and limit. At the limit it stops
  the round and shows the same break message with a Home link; opened
  after the limit, it shows the break message instead of starting.

### Design
- One owner for the session clock: a DOM-free `src/core/session-clock.ts`
  over a small storage port, holding `{ played_ms, last_played_at }` under
  one localStorage key, `lp_session_clock`. Rules, all in this module:
  - `tick(now, playing)`: while playing, add the time since the last tick
    (capped at 5 s, so a sleeping device does not jump the clock) and set
    `last_played_at`.
  - On every read (each tick, and each limit check): if
    `now - last_played_at` is an hour or more, start a new session
    (`played_ms = 0`). So a page left open on the break screen unlocks after
    an hour without a reload.
  - `limitReached(limitMinutes)`: `played_ms >= limit`.
  - A broken or missing stored value starts a new session, never an error.
- `SessionTimer` keeps its public shape (`start`, `stop`, `onLimitReached`,
  `limitReached`, `elapsedMs`) and is backed by the clock. It ticks once a
  second, counts only while the page is visible and a game (not Home, not
  the parent area, not the break screen) is on screen, and fires
  `onLimitReached` once per session.
- `main.ts` owns the response: on the limit it destroys the current game
  and renders the break screen (except the Learning Runner); on every game
  route after the limit it renders the break screen.
- Sparkle Snakes cannot import app code (a standalone file). It carries a
  small copy of the clock rules for the same key, and a browser test drives
  the shared key from both sides, so a drift between the two copies fails
  a test.

### Correct Fix Must Touch
- `src/core/session-clock.ts` (new) and its tests in `tests/core/`.
- `src/app/session.ts`: `SessionTimer` on the clock.
- `src/app/main.ts`: limit handler, route gate, which screens count as
  playing.
- A break screen module (new, `src/modules/break-screen/`) and its CSS.
- `public/sparkle-snakes/index.html` and its source copy
  `~/Desktop/kennedi-games/games/sparkle-snakes/index.html`, kept
  byte-identical.
- Browser tests: the limit mid-game (a tap-choice activity, Hungry Worm and
  the video vault) shows the break screen and stops the video; a game
  tapped from Home after the limit shows the break screen; a reload keeps
  the clock; an hour away starts a new session; Sparkle Snakes stops at the
  limit and refuses to start after it; the parent area stays reachable; the
  Learning Runner's quiet stop is unchanged.
- `CURRENT_STATUS_AND_ROADMAP.md` (the session-limit line).

### Must Not Change
- The parent setting (`session_limit_minutes`, default 20) and where it is
  edited.
- The Learning Runner's quiet stop and its tests.
- Every game's own rules, art, sounds and progress records.
- Safety rules: the break screen has no external link; Sparkle Snakes keeps
  no network access.

### Settling evidence
- Core tests for every clock rule, both sides: counts while playing and not
  while not; the 5 s cap; under an hour away keeps the time, an hour or
  more resets it (59 and 60 minutes); a broken stored value resets; the
  limit fires once at exactly the limit and not one tick before.
- The browser tests above, each run with the session limit set very low.
- Planted bugs, one per rule, each caught, with the unchanged code passing.

Accepted by the owner 2026-12-19: "Yes I accept".

## Contract Amendments

### 2026-12-19 (during the build): the break line is said each time the break screen opens
The voice says "Time for a break! You did great today." whenever the app's
break screen opens: at the limit, and again when she taps a game after it.
She is 4 and cannot read the screen, so the line is how she knows why the
game did not open. Sparkle Snakes shows its break message without a voice
(it has no voice pack).

## Cold Diff Audit

### Gaps
- change without contract trace: none.
- contract requirement not delivered: none. The status doc line lives under
  "What We Have Built" (the doc had no session-limit line to edit).
- protected surface touched: none. The limit setting, its default and where
  a parent edits it are unchanged; the app still reads the limit when it
  loads (a changed limit applies on the next load, as before).
- Notes:
  - Surviving planted bug, explained: removing `destroyBreakScreen()` from
    `destroyViews` (`main.ts:148`) is not observable, because the same
    function empties the app container, which removes the break screen too.
    The call stays so the module's reference is cleared.
  - Storage that cannot be written (private mode, full storage, at start or
    mid-session): both the app clock and Sparkle Snakes keep counting in
    memory from the latest state, so the limit still arrives on that page;
    it does not survive a reload in that state.
  - Sparkle Snakes has no voice, so its break message is silent (amendment).

### Change By Change Reconstruction
- `src/core/session-clock.ts` (new): `:19-20` the one-hour and 5 s rules;
  `:32` `parse` refuses a broken value; `:60` `read` starts a new session
  when the stored one is missing, broken or an hour stale, and `:69` pulls a
  future `last_played_at` back to now; `:77-85` `tick` counts only while
  playing, capped at 5 s; `:98` `limitReached`; `:120` an in-memory store.
- `src/app/session.ts`: `SessionTimer` keeps its public shape on the clock;
  `:46-57` ticks once a second, fires once per session (`:53`) and re-arms
  when a new session starts (`:57`); `:48` a session already past the limit
  at load does not fire again; `:88` localStorage, or memory if unusable.
- `src/app/main.ts`: `:98-101` time counts only on a game screen with the
  page visible; `:112` every screen but Home and the parent area is a game;
  `:117` the Learning Runner keeps its own stop; `:121` `showBreakScreen`
  destroys the game and says the break line; `:128` the limit handler;
  `:137` the gate on game routes after the limit; `:147` `destroyViews`;
  `:169` `renderRoute` (the old switch, unchanged).
- `src/modules/break-screen/` (new): the break screen (title, one line, a
  Home link at least 96 px tall) and its styles.
- `public/sparkle-snakes/index.html` (and its kennedi-games source,
  byte-identical): `:108` the break panel; `:892` its screen state; `:940`
  only on the Playground site; `:950-972` the clock rules for the same key;
  `:974-978` the break, and Play/Again refuse to start past the limit;
  `:980` the 1 s tick, counting only during a round, not paused, page
  visible; `:990` Home goes to the Playground's Home; `:1081` opened past
  the limit, it shows the break at once.
- `CURRENT_STATUS_AND_ROADMAP.md`: one line under "What We Have Built".

### Contract Traceability
| Contract item | Evidence |
| --- | --- |
| At the limit, a game ends and the break screen appears | browser "at the limit, … ends" ×3 (tap-choice, Hungry Worm, video vault: no `<video>` left) |
| Home works; Home button large | browser "break screen Home button is big" |
| After the limit, games from Home open the break screen | browser "a game tapped from Home" |
| Parent area reachable | browser "the parent area stays reachable" |
| Survives reloads | browser "a reload keeps the session"; core "survives a reload" |
| Only play counts; Home does not | core "counts … while playing"; browser "Home does not use up" |
| 5 s cap | core "caps one tick at 5 s" |
| New session after an hour (59 vs 61 min) | core "under an hour … at an hour"; browser "an hour without play" |
| Broken value starts fresh | core "a missing or broken stored value" (and a valid one kept) |
| Fires once, at exactly the limit; re-arms per session | core SessionTimer tests |
| Learning Runner unchanged | browser "keeps its own quiet stop"; its own browser file passes |
| Sparkle Snakes stops and shares the clock | browser Sparkle Snakes ×3 |

### Review fixes (Codex, head 2b22d82)
- A break screen left open for an hour: the code already re-read the clock
  on every tick and limit check (`session-clock.ts` `read`); the contract
  said "on load", now corrected. New browser test "a break screen left open
  unlocks after an hour" (fake clock, no reload).
- The resting Learning Runner kept counting as play, so the hour without
  play never started: `main.ts` `isPlaying` now excludes the runner once the
  limit is reached (it rests exactly then). New browser test.
- Sparkle Snakes kept simulating behind the break message, so a collision
  could replace it with the end screen: the frame loop now skips updates in
  the `break` phase. The Sparkle Snakes test now checks the round is frozen.
- Codex round 2 (head 5bee46b): basing the runner exclusion on the limit
  failed once the hour reset the session, because the runner stays resting
  but play counted again. The runner now owns its resting state
  (`LearningRunner.ts` `isLearningRunnerResting`) and `main.ts` `isPlaying`
  asks it. New browser test "still does not count after the hour resets"
  (fake clock, 61 min); the old predicate fails it (3000 ms counted).
- Codex round 3 (head e2d205a): a storage write failing mid-session threw
  away each tick, so the limit never arrived. `session-clock.ts` `save` now
  switches to an in-memory store seeded with the latest state; Sparkle
  Snakes does the same (`sessionSave` / `SESSION.memory`). New core test
  "keeps counting when storage stops accepting writes mid-session" and
  browser test "still stops at the limit when storage refuses the clock".
- Each fix has a planted bug that its test catches.
- The CI failure on 2b22d82 was `hungry-worm.spec.ts` "touch play unlocks
  bugs", which also failed on main at b9f6a68: an existing flaky test, not
  this change. It passed locally here.

### Verification
- `npm test`: 77 files / 1109 tests passed; typecheck; build.
- Whole browser suite: 79 passed (the new file: 17).
- Planted bugs, one per rule, 16 in all: 15 caught, with the unchanged code
  passing (unit 13/13, browser 13/13); the survivor is explained above.
- Screenshots of the app's break screen (phone, desktop) and Sparkle Snakes'
  (phone, desktop), checked by eye.
- `cmp` of the two Sparkle Snakes copies: identical.
