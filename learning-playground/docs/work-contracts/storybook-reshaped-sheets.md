# Storybook: Reshaped Sheets, a Taller and Older Kennedi and Maya

**Status: ACCEPTED by the operator, 2026-12-22 ("Yes I accept.").** Proposed at
`045f4a5`. Branch `storybook/kennedi-sheet`.

## Before Code

### Root Cause

- The operator, 2026-12-22: Kennedi is "a bit taller now and older looking":
  "longer legs, torso and a slimmer face, hair is the same". The operator
  picked "the 'more' version, clearly taller and older", then the taller Maya
  to match.
- **The model can't draw that change.** Four rounds of new wording, an age of
  5 and an edit-model pass either left her proportions about the same or
  damaged the style. Stretching the approved picture worked: a shorter,
  narrower head, a longer torso and longer legs, with the same style, skin
  and hair.
- **The tool can't lock a stretched picture.** `lock-child` and `lock-friend`
  accept only the bytes ComfyUI drew. `person_embedded_problems`
  (`storybook/tools/story-recipe.py`) requires the sheet to embed the cleanup
  graph, and a stretched copy is not that render.
- That rule is right: a lock must be provably made by the recorded recipe.
  What is missing is a recorded, repeatable stretch step in the recipe.

### Evidence So Far

- **Page test, 2026-12-22,** one seed (72), judged by eye, hand-made sheets:
  - The new proportions carry into pages, a little softer than on the sheet.
  - Kennedi and Maya drawn together match in age, height and style.
  - Page 3 of `meeting-pippa` fails for other reasons (Out of Scope).
- **Feasibility of the step below,** scratch code outside this repo:
  - It draws one sheet in under 2 seconds using Pillow and whole-number
    arithmetic.
  - Kennedi's sheet has the same pixels on Python 3.12 with Pillow 10.2 and
    on Python 3.13 with Pillow 11.3.
  - By eye it matches the pictures the operator picked. The badge is cleaner
    than the hand repair.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py`: the reshape file's check, the reshape
  step, `reshape-child` and `reshape-friend`, and the lock, `selftest` and
  `book-ready` paths for a person who has a reshape file.
- `storybook/tools/test-story-recipe.py`: the cases under Settling Evidence.
  Its storybook copy leaves the real reshape files out, except in the cases
  that test them, so the existing cases keep testing plain sheets.
- `storybook/children/reshapes/kennedi.json` and
  `storybook/friends/reshapes/maya.json` (new): the values below.
- `storybook/design-source/friends/locked/`: Maya's lock, replaced through
  `lock-friend maya --seed 61 --force` once the operator approves the drawn
  sheet.
- `.github/workflows/storybook-quality.yml`: its comment only, if it needs to
  name the reshape check.
- This contract.

### Must Not Change

- **Profiles.** Kennedi stays 4 and Maya stays 5, with every word of their
  looks. Only proportions change.
- **Prompts, templates, seeds, models, settings and graphs.** No GPU work is
  needed to make or lock either sheet.
- **Everyone without a reshape file.** Pippa, Bramble, Barnaby, Leo, Theo,
  Sora and Ravi draw, lock and check exactly as now, with the same recipe
  keys and files.
- **The proof a lock carries.** A reshaped lock still proves its text render
  and its cleanup exactly as now, then proves the stretch as well.
- **Page recipes.** They keep recording the SHA-256 of the locked sheet they
  use. No page is locked on `main`, so none breaks.
- **`storybook/animation/` and the coloring books,** which don't read the
  locked sheets.
- **Kennedi's privacy.** This repository is public. Her pictures and lock
  stay out of it (`storybook-art-terms.md`, section 8). Only her stretch
  numbers are committed, beside the profile already here.

## Behaviour

### A Reshape File

`<children or friends>/reshapes/<id>.json`. **If the file exists, that
person's sheet is a reshaped one;** there is no flag to remember. It has
exactly these keys, all whole numbers, in pixels of the picture it stretches:

| Key | Meaning | Rule |
|---|---|---|
| `seed` | the candidate these numbers were made for | one of the rendered seeds |
| `centre` | the column the figure widens or narrows around | inside the picture |
| `blend` | rows on each side of a band's edge over which it eases into the next | 1 to 100 |
| `bands` | `{to, tall, wide}`, top to bottom: down to row `to`, scale by `tall` and `wide` thousandths | `to` strictly rises and ends at the picture's height; each scale is 500 to 5000 |
| `round` | `[x, y, radius, ease]`: a circle kept its true shape, easing back into the bands | the circle and its ease stay inside the picture, and the ease is wide enough to hold the circle as the bands stretch it; may be empty |
| `clear` | `[x0, y0, x1, y1]`: a stray mark, filled from the background on its left and right | a non-empty box with a pixel to spare on each side; may be empty |

A file that breaks a rule, has a missing or extra key, or names someone with
no profile is refused by `selftest` and by every command that reads it. The
refusal names the file and the reason.

### The Reshape Step

- **In order:** clear the marks, stretch the bands, keep the circles round,
  and fit the result to the same square size. A taller figure is scaled down
  evenly to fit, so it fills the square and looks slimmer. The space this
  leaves at the sides repeats the picture's edge pixels.
- **Whole-number arithmetic throughout, using only Pillow.** The same file
  and picture give the same pixels on any machine. That lets CI check the
  lock by redrawing it.

### Commands

- **`reshape-child ID` and `reshape-friend ID`** draw the reshaped sheet from
  the candidate in the drafts folder at the file's seed, as
  `drafts/<id>-reshaped-<seed>.png`. ComfyUI isn't needed. They refuse a
  person with no reshape file, or a candidate that is missing or isn't the
  bytes its recipe records.
- **`lock-child` and `lock-friend`** keep their arguments. For a person with a
  reshape file they lock the reshaped draft, and refuse when:
  - `--seed` isn't the file's seed;
  - the reshaped draft is missing;
  - the draft's pixels aren't what the current file draws from the candidate.
- **`child` and `friend`** are unchanged. They still draw plain candidates.

### What a Reshaped Lock Holds

- `<id>.png`: the reshaped sheet, which every page uses.
- `<id>-source.png`: the candidate it was stretched from.
- `<id>-render.png`: that candidate's text render, for a two-stage sheet.
- `<id>.recipe.json`: everything recorded today, plus the whole reshape file
  under `reshape`, and the SHA-256 of each file above.

`selftest`, `book-ready` and the book-page commands check it end to end:

1. The render and the source pass every check a plain sheet's files pass now.
2. The recorded `reshape` is the current reshape file.
3. Redrawing the reshape from the source gives exactly the sheet's pixels.

So a lock fails if any file changes, if the reshape file is edited without
locking again, or if the reshape file is added or removed under an existing
lock. Replacing one kind of lock with the other needs `--force`, as any
replacement does, and leaves no file without an owner.

### The Two Reshape Files (part of what you accept)

These carry over the scales the operator picked by eye.

**Kennedi**: seed 83, centre 664, blend 22.

| Down to row | Part | Tall | Wide |
|---|---|---|---|
| 42 | above her head | 1000 | 820 |
| 476 | head | 900 | 820 |
| 520 | neck and collar | 1000 | 1000 |
| 753 | torso | 1200 | 1000 |
| 1024 | skirt | 1100 | 1000 |
| 1173 | legs | 1800 | 1000 |
| 1328 | shoes | 1000 | 1000 |

- `round`: `[737, 606, 40, 30]`, her star badge.
- `clear`: `[1004, 566, 1032, 600]`, one dark speck beside her.

**Maya**: seed 61, centre 672, blend 6.

| Down to row | Part | Tall | Wide |
|---|---|---|---|
| 530 | head | 880 | 820 |
| 575 | neck | 1000 | 1000 |
| 1005 | coat and dress | 1170 | 1000 |
| 1022 | hem | 1500 | 1000 |
| 1046 | legs | 4600 | 1000 |
| 1066 | boot tops | 1000 | 1000 |
| 1160 | boots | 1300 | 1000 |
| 1328 | feet | 1000 | 1000 |

- `round` and `clear` are empty.

## Failure Cases

- **A lost draft, a bad file or a failed check** writes nothing. An existing
  lock keeps its bytes.
- **Concurrency:** drawing and locking write under the tool's existing one
  lock on the storybook folder, from a staged copy. Nothing new is promised
  beyond one operator on one machine.

## Settling Evidence

1. **New cases in `test-story-recipe.py`,** each written first and seen to
   fail on the current tool:
   - Draw, reshape, lock, `selftest` and `book-ready` pass end to end, for a
     child and a friend. A book page then records the reshaped sheet.
   - Each lock refusal under Commands, with the earlier lock's bytes
     unchanged.
   - `selftest` fails for one changed pixel in each of the three pictures,
     even when the recipe's SHA-256 is updated to match; for an edited, added
     or removed reshape file; and for a missing or extra file.
   - The file check, both sides of every limit: the lowest and highest
     allowed values pass, and one past each is refused. Also refused: missing
     and extra keys, `true` or `1.0` in place of a whole number, bands out of
     order, and bands that end short of the picture.
   - Known answers for the step itself: scales of 1000 return the picture
     unchanged; a fixed small picture gives a recorded result; a kept circle
     stays round while the bands around it stretch.
   - Plain and reshaped locks replace each other with `--force` and leave no
     stray file.
2. **Every existing case still passes,** and a plain lock's recipe has the
   same keys as before.
3. **Each check is mutation-tested:** with it removed, a named case fails.
4. **Python 3.12 with Pillow 10.2 and Python 3.13 with Pillow 11.3** both
   pass, and both draw the same pixels for the two real sheets.
5. **Real art:** `selftest` passes on this branch with Maya's new lock, and on
   a private copy of the storybook with both locks. There,
   `book-ready meeting-pippa kennedi` reports nothing missing.

## Order of Work

1. The operator accepts this contract.
2. The tool and its tests, then the two reshape files.
3. Both sheets are drawn, and **the operator approves those exact pictures.**
   They differ slightly from the hand-made ones, so the earlier yes covers
   the look, not these files.
4. Both are locked in a private copy outside Git. Only Maya's lock is copied
   to this branch. The older private Kennedi lock (seed 72, 2026-10-07, in
   the render worktree) stays where it is.
5. Cold diff audit, then the PR. Any `git add` names its files, because
   Kennedi's drafts sit untracked in this worktree.

## Out of Scope

- **Page 3 of `meeting-pippa`:** Maya's outfit changed, a second mouse
  appeared and the moss became glowing threads. Issue 165 tracks
  three-character pages.
- **Page 2's night sky** in a late-afternoon scene. The page style says
  "moonlit"; whether that is the cause is untested.
- **Rendering or locking any page,** the other friends' sheets, and putting
  the book together.
- **Automatic reshaping.** The numbers are chosen by eye for one picture.

## Contract Amendments

- **2026-12-22, `blend`:** the wording now matches the step. It counts rows on
  each side of a band's edge.
- **2026-12-22, `round`,** from the review of PR 218: a circle whose ease is
  too narrow for the stretch around it is refused. The step corrects only the
  circle and its ease. If the bands push part of the circle outside that, the
  part stays stretched and the circle comes out oval, against the promise to
  keep its shape. The file check can tell from the numbers alone, so it is
  where this is refused. Kennedi's circle passes, and no drawn pixel changes.

## Cold Diff Audit

Read against `origin/main` (c35a073) on 2026-12-22.

### Gaps

- change without contract trace: none.
- contract requirement not delivered: none. The workflow comment needed no
  change; it already says every lock must rebuild from its recipe.
- protected surface touched: none. Profiles, prompts, templates, seeds,
  models, settings and graph builders have no changed line.

### Change By Change Reconstruction

`storybook/tools/story-recipe.py`:

- `:850` `reshape_problems` checks a reshape file's keys, types and limits.
  `:890` `reshape_files` and `:902` `load_reshape` read the files, and refuse
  one that names nobody. `:935` `circle_held` refuses a circle that the bands
  would push outside its ease.
- `:911` `eased_scales`, `:927` `row_tops`, `:953` `clear_marks` and `:967`
  `reshape_sheet` are the step. `:1028` `redraw_problems` draws it again and compares pixels.
- `:1079` `person_embedded_problems` runs a plain sheet's checks on the source
  of a reshaped one, then checks the recorded reshape, the seed, the source's
  recorded digest and the redraw.
- `:1615` `commit_lock` stages the source and the reshaped draft, and records
  the reshape. `:1672` `owned_extras` replaces `owned_render`: a lock that
  replaces another also removes the earlier lock's source.
- `:1719` `lock_person` refuses another seed. `:1729` `reshape_person` is
  `reshape-child` and `reshape-friend`.
- `:1805` `book_sheets` names the reshape step when a sheet is missing.
  `:2092` `person_locked_problems` adds the reshape files and the source to
  what `selftest` and `book-ready` check.

`storybook/tools/test-story-recipe.py`: `:169` the storybook copy leaves the
real reshape files out; `:2679` to `:2940` start the six new cases.

`storybook/children/reshapes/kennedi.json`,
`storybook/friends/reshapes/maya.json`: the values accepted above.

`storybook/design-source/friends/locked/`: Maya's lock, written by
`lock-friend maya --seed 61`. `maya-source.png` is the old `maya.png`, byte
for byte, and `maya-render.png` is unchanged.

### Contract Traceability

Every file above is listed under Correct Fix Must Touch. The two
amendments are recorded above.

### Mechanism and Restrictions

- **mechanism:** redrawing the sheet and comparing pixels | the strongest here:
  the lock is proved from its inputs, not from a recorded digest | justified.
- **restriction:** one seed per reshape file, because the numbers fit one
  picture | kept. Scales of 500 to 5000, which hold both real files and catch
  a mistyped number | kept.

### Verification

- `test-story-recipe.py`'s cases, run in parallel by a scratch runner that
  takes its list from `main()`: 797 of 797 checks on Python 3.13 with Pillow
  11.3. The new cases, 146 of 146, also on Python 3.12 with Pillow 10.2.
- Fail-first: against the tool as it was, 1 of the first five cases' 17 checks
  reached passed (it checks a plain lock); every new case failed.
- The review's oval circle was reproduced before the fix (a round disc drawn
  13 by 21) and is refused after it.
- Mutation: 68 checks removed or loosened one at a time, 68 caught. Earlier
  passes left three survivors: two redundant clauses, now removed, and the
  shape comparison, which now has a case.
- Both real sheets have the same pixels on both Python and Pillow pairs.
- `selftest` reports 0 problems on this branch on both, and on the private
  copy holding both locks. There, `book-ready meeting-pippa kennedi` reports
  every reference ready.
- The operator approved the two exact pictures on 2026-12-22 ("Yea I
  approve"). Maya's locked bytes are the approved ones, SHA-256 `b5144f51...`.
- Not run: any page render. The page test above used the hand-made sheets.
