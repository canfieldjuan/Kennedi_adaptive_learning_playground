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
  - On load: if `now - last_played_at` is an hour or more, start a new
    session (`played_ms = 0`).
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
