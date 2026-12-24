# Sparkle Snakes · readable levels and continuous eating

## Before Code

### Root Cause

The graphics study at 6d284b7 handles a bite as a single collision.
In prototype/game.ts the attacker lock requires separation even when the
player is following a shrinking tail. The first overlapping array entry
wins over the closest piece. A headless chain still has a timer that can
make it impossible to take every piece in a pass. The scene draws neither
the actual score at each head nor a distinct edible state for the remains.

### Correct Fix Must Touch

- Update prototype/game.ts so relative score is authoritative. Test following
  a tail to the head, escape, a head-first bite and collecting stationary
  pieces. Keep the survivor's level and recovery. Use real contact for each
  bite. A new piece entering reach is a new attack.
- In prototype/scene.ts, index.html and style.css, draw the same levels at
  moving heads and visibly edible parts without a head or level. Keep
  steering unobstructed. Use prototype/main.ts for round UI if needed.
- Align docs/sparkle-snakes-blueprint.md and prototype/README.md with
  this revision. Add model cases in tests/sparkle-3d.test.ts and exercise
  the display in prototype/check.mjs. Verify a fresh isolated preview.

### Must Not Change

Keep this in the standalone prototype. Preserve the timed 1,800-point
showdown, chosen skins, learning records, parent controls and production.
No changes to the original games or active production URL.

## Contract Amendments

A continuous chase awards more bites. At 29 points per moving body bite
the straight-line reference run scored 2,372 against a target of 1,800.
Award 10 per moving portion, keeping the head and loose piece values and
the showdown target intact. Hide pooled labels between arenas, since a
replay showed level 103 against a fresh score of 100 before the first draw.

## Cold Diff Audit

### Gaps

No untraced changes found. Hardware testing on Kennedi's iPad remains open.

### Change By Change Reconstruction

- docs/work-contracts/sparkle-3d-bites.md:5 records the original contact
  and display gaps and the checks required by this slice.
- prototype/game.ts:45 compares scores and selects the nearest piece.
  Lines 79 and 155 allow successive bites on rivals while preserving
  the player's hit protection. Line 175 awards points per consumption.
  Lines 149, 198, 206 and 223 keep nearby trails in play and apply the
  same comparison to pursuit and replenishment.
- prototype/index.html:24 hosts the labels. prototype/style.css:393 keeps
  them transparent to touch and styles each score comparison.
- prototype/scene.ts:248 projects live heads and positions pooled tags.
  Lines 307, 357 and 421 render stationary pieces, share threat logic
  and update labels after drawing. prototype/main.ts:103 hides the
  previous round's labels on exit.
- tests/sparkle-3d.test.ts:129 covers ties and score changes, both eating
  directions, trail retention and escape. prototype/check.mjs:39 checks
  tag bounds, touch, level and color role. Lines 115, 126, 130 and 137
  check visibility across the showdown, replay, home and portrait play.
- docs/sparkle-snakes-blueprint.md:37 and prototype/README.md:15 describe
  the level cues, escape and head-first collection.

### Contract Traceability

The work contract captures Root Cause. The game, scene, page, styles,
round UI, both test files and both gameplay guides map to Correct Fix
Must Touch. The payout and label reset also map to Contract Amendments.
Must Not Change is preserved by the standalone prototype boundary.

### Verification

The directional tests first caught a wrong tail segment and three missed
pieces. The scoring control and browser replay then exposed the issues
above. Ran the focused Vitest file, npm run typecheck, npm run snakes:build,
npm run check:work-contract and prototype/check.mjs against the built game.
Desktop Chrome with touch emulation passed landscape, portrait, steering,
pause, replay, boss, reduced motion and parent break checks. The iPad's
frame rate and Kennedi's assessment of chase difficulty are still unknown.

## PR verification amendment

### Root Cause

The original lone-head test counts visible segments but does not check the
missing count after taking the last short portion. The chase test has only
one rival, so nearby prey replenishment can mask a missed removal.

### Correct Fix Must Touch

Add regression cases to tests/sparkle-3d.test.ts for the final partial bite
and an empty rival when another edible snake is already nearby. Follow
these with the same two neutralized guards in an isolated copy.

### Must Not Change

No runtime, scoring, art, dependencies or shipped game changes.

### Cold Diff Audit

- Gaps — no change to the runtime tested at 401a88a. Device testing remains open.
- Change By Change Reconstruction — tests/sparkle-3d.test.ts:219–228 checks
  the surviving head and exact missing count after the final partial bite.
  Lines 230–243 check replacement with a second edible rival present.
- Contract Traceability — both tests address the PR verification amendment
  at docs/work-contracts/sparkle-3d-bites.md:86–102. Only these two files
  differ from the preview source.
- Verification — the two targeted Vitest files passed 23 tests. The last
  portion control passed both new cases. Neutralizing game.ts:75 failed
  the missing count assertion (18 vs 16). Removing empty-body replacement
  at game.ts:206 failed the identity assertion. Typecheck and the workflow
  check passed. No runtime changes since the browser checks at 401a88a.
