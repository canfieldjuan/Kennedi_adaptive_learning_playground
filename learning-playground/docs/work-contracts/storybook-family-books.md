# Storybook: Family Books, With Grown-ups and Pages Without People

**Status: ACCEPTED by the operator, 2026-12-26 ("yes, I accept the plan, start building").**
Branch `storybook/family-books`.

## Before Code

### Root Cause

The book tool was made for a child's adventure with animals. A book about a
child's own family breaks five of its rules (`storybook/tools/story-recipe.py`):

| What a family book needs | What the tool does today |
|---|---|
| up to 24 pages | refuses more than 12 (`PERSONAL_PAGES`, `:197`) |
| no invented friend and no animal | requires one of each (`story_problems`, `:546`) |
| the child's grown-ups | knows only children, friends and animals (`PEOPLE`, `:817`) |
| pages with nobody in them, painted once and used again | every page needs a cast of one to three (`:504`), and every locked page must be redrawable from its recipe |
| rooms, yards and cars | every page prompt names a season, and one of its lights shines "through the trees" (`PAGE_TEMPLATES`, `:139`) |

### Evidence So Far

- Private test pages of a child with one and two grown-ups were drawn with
  throwaway code that wrote its own prompt, because the tool can't. They came
  from the same models, settings and three-picture limit as today's pages.
- Five people-free pictures exist, each 1328 by 1328 pixels, the size of a drawn
  page. Two were painted another way, so no recipe can redraw them.
- A finished four-page book is about 2.5 MB. By that measure 24 pages come to
  about 15 MB. The first real book settles it.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py` and `storybook/tools/test-story-recipe.py`.
- `.gitignore` (new): the folders that hold a family's files.
- This contract.

### Must Not Change

- Every story, profile, sheet, lock, prompt and book made so far. A story that
  isn't marked as a family story is checked, drawn and printed as it is today,
  including the friend-and-animal rule and the 4 to 12 pages.
- The models, steps and picture size.
- This repository is public. No family's names, words, faces, pages or people-free
  pictures go into it, and no family story does either.

## Behaviour

### A Family Story

A file in `personal-stories/` with `"kind": "family"`. A file without `kind` is
today's personal story. Any other value is refused.

- It holds exactly `kind`, `source`, `title`, `text` and `pages`. It has no
  season, because its pages don't use one.
- It has 4 to 24 pages, one per paragraph.
- Each page is one of two things, never both and never neither:
  - **painted:** `cast`, `place`, `time` and `scene`, as today. The cast is one
    to three of `{child}`, `{home1}` and `{home2}`.
  - **shared:** `shared` and nothing else, the name of a people-free picture.
- At least one page is painted with the child in it.
- The words may use today's slots and also `{home1}` and `{home2}`, the two
  grown-ups' names. `{NAME}`, `{HOME1}` and `{HOME2}` are the same names in
  capitals, for shouting.
- Today's rules for a painted page still hold: a scene names everyone in its cast
  and nobody else, and it never says "moon".

### The Grown-ups

- A profile in `grownups/<id>.json`: `name` (what the child calls them), `drawn_as`
  (`man` or `woman`, the word the picture model gets), `appearance` with the same
  five fields a child has, and `source`. A beard goes in the `hair` phrase.
- `grownup <id>` draws four choices for their picture and
  `lock-grownup <id> --seed <n>` locks the operator's pick, the same way as a
  friend's.
- `families/<child id>.json` says who is who: exactly `home1` and `home2`, each a
  grown-up's id.
- The two names must differ from each other and from the child's name. Capitals
  and spaces at either end don't count as a difference, and a blank name is
  refused. Two grown-ups with one name get this message: "Please choose a
  different name for each grown-up so your child can easily follow the story."

### People-free Pictures

- `lock-shared <name> <picture> --note "<where it came from, who approved it, and
  their words>"` copies a finished picture into `design-source/shared/` with a
  record of its SHA-256 and the note. It must be a 1328 by 1328 PNG with no
  see-through part. A different picture under a name already taken needs `--force`.
- The tool can't tell whether a picture has a person in it, or whether an approval
  is real. The operator's eye settles both, and the note says so in words.

### Drawing, Checking and Printing

- `book-page`, `lock-book-page`, `book-ready` and `make-book` keep their names and
  arguments.
- Family pages use a new page template, `v3`: today's drawing style, the place
  and the light, with no season. Its lights are `morning`, `day`,
  `late-afternoon`, `evening` and `lamplight`, and none mentions trees or the
  moon. Other stories stay on `v2`.
- A page's recipe records the whole profile of each grown-up in its cast, so
  changing one grown-up undoes only the pages they are on.
- `book-page` on a shared page draws nothing and says which picture it uses.
- `book-ready` also lists missing or changed people-free pictures.
- `make-book` prints painted and shared pages in story order. Any page can be the
  cover. Everything else about the PDF is as it is now.

## Failure Cases

Each stops with a plain reason, names the page or file, and writes nothing:

- a family story with a season, a friend, an animal or an unknown field;
- a page that is both painted and shared, or neither; 3 pages or 25;
- no family file for the child, a grown-up id that doesn't exist, or one person
  given as both;
- two names that match, or a blank one;
- a grown-up who is on the page but has no locked picture;
- a people-free picture that is missing, is another size, is see-through anywhere,
  or no longer matches its record;
- a `{home1}` or `{home2}` in a story that isn't a family story.

**Concurrency:** the same single lock that drawing and locking use today. A
people-free picture is read once under that lock, and the bytes checked are the
bytes printed.

**Privacy:** under `storybook/`, `.gitignore` covers `grownups/`, `families/`,
`design-source/shared/`, `design-source/children/`, `design-source/grownups/` and
`design-source/books/`. Because `git add -f` gets past that, the test suite also
fails if any of those folders, or a family story, is tracked here. Tests use
invented people in temporary folders.

## Two Slices

Each is its own pull request of about 1,000 lines or less, tests included.

1. **Grown-ups and family stories:** the story kind, profiles, family file, page
   template, and drawing and locking a painted page.
2. **People-free pictures:** `lock-shared`, shared pages in `book-ready`, and
   `make-book` for a whole family book.

## Decisions Made Here (change any)

- **Exactly two grown-ups**, one for each home. A third needs a design for a page
  that would hold four people, and the picture model takes three pictures.
- **People-free pictures are recorded, not redrawable.** Requiring a recipe would
  throw out two good pictures for no gain to the reader. The SHA-256 still catches
  any change.
- **A see-through picture is refused** (added 2026-12-26, before slice 2's code). A
  book's page has no transparency, so the tool would print the colours hidden
  under the see-through part, not the ones the operator approved. One of the first
  finished pictures was saved this way. A picture that only has room for
  transparency, and uses none, is fine.
- **Grown-ups get no blush cleanup step.** That step was added for one child's
  sheet. If theirs show it too, it comes back as a new template version.
- **The code doesn't wait for the graphics card.** The tests use a stand-in for
  ComfyUI, as they do now. The pictures do wait.

## Settling Evidence

- Fail-first: the new cases fail on the tool as it is.
- Both sides of every limit: 3, 4, 24 and 25 pages; casts of 0, 1, 3 and 4; names
  that differ only by capitals or spaces; a picture of 1327, 1328 and 1329 pixels.
- A whole invented family book, 24 pages with painted and shared ones mixed, for
  a girl and for a boy, read back page by page with Poppler.
- Changing one grown-up undoes their pages and no others. Changing one byte of a
  shared picture stops the book.
- Every existing story, lock and prompt is identical before and after.
- Mutation: each new check removed in turn is caught.
- Full suite, `selftest` and the contract check.
- **By eye, when the card is safe to use:** one page with each grown-up and one
  with both, judged by the operator before any other page is drawn.

## Out of Scope

- **Order choices** such as playtime, shoes and voices, and choosing the matching
  words and scenes. This slice prints a finished story.
- **How a page's prompt describes the child's skin and hair.** That wording is
  still being tested. The answer comes as an amendment before the real pages.
- Any story's words, or who may approve a page. Friends, relatives and pets in a
  family book. Paper printing, a website, orders and payment.
- Stretching a grown-up's proportions, as `reshape-child` does for a child.

## Cold Diff Audit, Slice 1

Read against `origin/main` (3b89e52) on 2026-12-26, at the code in this pull
request.

### Gaps

- change without contract trace: none.
- contract requirement not delivered in this slice: none. People-free pictures
  (`lock-shared`, `shared` pages) are slice 2, so a page without a cast is still
  refused.
- protected surface touched: none. 307 recipes, prompts and filled texts for every
  sheet, story and child in the repository are byte for byte the same from the old
  tool and the new one, and a private book made earlier still passes `selftest`.
- Noted: `selftest`'s summary line gains three counts at its end.
- Noted: a scene that says a family member's name instead of using their slot is
  caught by matching whole words with their capitals. It is there for a slip by
  whoever writes the story. It misses a name in small letters, and that is
  deliberate: a grown-up called Joy must not stop a child who jumps for joy. Who is
  drawn is decided by the cast and its slots, not by this match.
- Noted: changing which grown-up has which home after a page with both was drawn
  asks for that page's old drafts to be moved first, as reordering any cast does.

### Where Each Part Is (`storybook/tools/story-recipe.py`)

- `PAGE_TEMPLATES["v3"]`, `page_template`, `template_fits`: the family template,
  and the rule that only a family story uses it. `selftest` applies it to recipes.
- `FAMILY_SLOTS`, `HOME_SLOTS`, `fill`: the two grown-ups' names, and shouted names.
- `story_problems`, `page_cast_problems`: what a family story and its pages may say.
- `grownup_problems`, `family_problems`, `family_roster`, `load_family`: who can be
  a grown-up, and whose they are. A family takes the place the friends have in every
  later step, so drawing, locking and printing each kept one path.
- `PEOPLE`, `SHEET_KINDS`: a grown-up's folders, template and commands.
  `kept_candidates` now reads `SHEET_KINDS` instead of its own list of kinds.
- `storybook/.gitignore`, and `case_family_files_stay_out` in the tests.

### Evidence

- Full suite: 66 cases, 1,044 checks, all passing. It was 912 checks before.
- Mutation: 67 single changes, each weakening one new rule, all caught.

## Cold Diff Audit, Slice 2

Read against slice 1's branch (f8f96cb) on 2026-12-26, at the code in this pull
request.

### Gaps

- change without contract trace: none.
- contract requirement not delivered: none in code. The evidence by eye (one page
  with each grown-up, and one with both) waits for a graphics card that is safe to
  use, and no other page is drawn before it.
- protected surface touched: none. The same 307 recipes, prompts and filled texts
  are byte for byte the same as before either slice.
- Noted: the see-through rule was added to this contract, in its own commit, before
  the code.
- Noted: turning a page that was already painted and locked into a people-free one
  makes `selftest` and `make-book` stop until its old lock is moved away, as any
  other change to a locked page does.
- Noted: a family story whose people-free picture isn't locked yet passes
  `selftest`. `book-ready` and `make-book` are what report it, as they do a sheet.

### Where Each Part Is (`storybook/tools/story-recipe.py`)

- `story_problems`, `is_shared`: a page is painted or shared, never both or neither,
  and only a family story may have shared pages.
- `picture_problems`: a whole PNG, 1328 by 1328, solid everywhere.
- `shared_picture`: the one reader. It checks the record and the picture, and
  returns the bytes it checked. `book-ready`, `make-book` and `selftest` all use it.
- `cmd_lock_shared`, `shared_problems`: writing a picture with its record, and what
  else is in their folder.
- `book_inputs`: every command that takes a page number stops here for a shared one.

### Evidence

- Full suite: 69 cases, 1,102 checks, all passing.
- Mutation: 48 single changes, each weakening one new rule, all caught.
- A 24-page book for a girl and one for a boy, 4 painted pages and 20 people-free,
  read back page by page: every page's words and picture, and both covers.
- In a throwaway copy, five finished pictures were accepted and the see-through one
  was refused.

## Amendment 1: A Relative (accepted 2026-12-26)

Accepted by the operator on 2026-12-26: "yes, I accept the plan change".

A child's book can have one more grown-up in it, such as a grandparent who lives in
one of the homes. Today a family story can cast only the child and the two
grown-ups. This replaces "Exactly two grown-ups" above.

### Behavior

- `families/<child id>.json` may also have `relative`, a grown-up's id. `home1` and
  `home2` are still both needed.
- A family story may use `{relative}`, and `{RELATIVE}` for shouting, in its words
  and on its pages, by the same rules as `{home1}`.
- A story that uses it can be made only for a child whose family has a relative. A
  story that doesn't use it can be made for every family, with or without one.
- A relative is drawn and locked with `grownup` and `lock-grownup`, as the others are.
- A page still has one to three people in it. That is the picture model's limit.
- There is one relative at most.
- The version sold to families doesn't use this. Its choices stay as they are.

### Failure Cases

Each stops with a plain reason, names the file, and writes nothing:

- a story that uses `{relative}` for a child whose family has none;
- a `relative` who doesn't exist, or who is also `home1` or `home2`;
- a relative with the same name as either grown-up or the child, by the same
  comparison as today;
- four people on a page;
- `{relative}` in a story that isn't a family story.

**Concurrency and privacy:** as in the contract above. Nothing new is written, and
the folders that hold a relative are ignored by git already.

### Settling Evidence

- Both sides of each rule above.
- Adding a relative to a family undoes none of its locked pages. Changing the
  relative undoes the pages they are on and no others.
- Every existing recipe, prompt and text is identical before and after, a family
  story's included.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- **By eye, when the card is safe to use:** the relative's sheet, then one page with
  them, judged by the operator.

### Cold Diff Audit, Amendment 1

Read against `origin/main` (d223de4) on 2026-12-26, at the code in this pull request.

- change without contract trace: none.
- contract requirement not delivered: none in code. The relative's sheet and a page
  with them, judged by eye, wait for a graphics card that is safe to use.
- protected surface touched: none. 307 recipes, prompts and filled texts for what
  the repository has are byte for byte the same, and so are 15 for an invented
  family's story, before the change, after it, and after adding a relative.
- Noted: a recipe still records who a grown-up is under `home`, now also with the
  value `relative`. Renaming it would have undone every family page.
- Noted: a relative who isn't in a story has no say in it, not even when a scene
  says their name. That is what lets a story without one be made for every family.

Where it is, in `storybook/tools/story-recipe.py`: `MEMBERS` and `MEMBER_SLOTS` say
who can be in a family story, `family_problems` who can be whose, and `has_relative`
with `name_clash` which stories need a family with a relative.

Evidence: 70 cases, 1,131 checks, all passing. 20 single changes, each weakening one
new rule, all caught.

## Amendment 2: How a Page Describes the Child (accepted 2026-12-26)

Accepted by the operator on 2026-12-26: "yes, I accept the rule change, build it".

"Out of Scope" above left this wording for an amendment before the real pages.

### Root Cause

A page's prompt says who is in the picture and nothing about how they look. The
child's skin, eyes and hair come from the sheet alone, and pages drift from it.

### Evidence So Far

Private test pages of one child whose sheet was drawn from "brown skin":

| Words added to the page | Pages | What came out |
|---|---|---|
| none | 10 | skin too light on 8; the 2 that matched were the same scene |
| her skin, eyes and hair as her profile says them | 4 | skin too dark on all 4; eyes and hair ties closer on 3; on the car page her hair came out wrong; the bedtime page turned murky |
| the same, with "warm light-brown skin" | 1 | closest to her sheet; the operator approved the tone |

So the words help, and the skin words that make a right sheet are not always the
ones that make a right page. The last row is one page, one seed, in daylight. It
does not prove lamplight, late afternoon or any other child, and the car and
bedtime faults have not been tried again with the lighter words.

### Behavior

- A painted page with the child on it says one more thing, right after its scene:
  "The girl from picture 1 has <skin>, <eyes>, and <hair>, exactly as in picture 1."
  It says "boy" for a boy, and the child's own picture number.
- Eyes and hair are the child's profile, word for word. So is skin, unless the
  family gives its own words for pages.
- `families/<child id>.json` may have `page_skin`: the skin words for that child's
  pages, by the same rule as a profile's phrase (one line, not blank, 240 characters
  at most). It changes pages only, never the child's profile or sheet.
- This is a new page template, `v4`, and the one new family pages use. `v3` stays,
  so a page drawn with it can still be checked. Other stories stay on `v2`.
- A page's recipe records the skin words it used.
- Clothes are not described, because a scene may change them (pajamas, no shoes).
- The grown-ups and the relative are not described. Nothing has shown they need it.
- A page without the child, and a people-free page, are as they were.

### Must Not Change

Every story, profile, sheet, lock, recipe, prompt and book made so far, and what
`v2` and `v3` say.

### Failure Cases

Each stops with a plain reason, names the file, and writes nothing:

- a `page_skin` that is blank, too long, more than one line, or not text;
- any other extra field in a family file, as today;
- a locked page whose family's `page_skin` has changed since it was drawn.

**Concurrency and privacy:** as in the contract above. Family files are ignored by
git already, and tests use invented people.

### Settling Evidence

- Fail-first, then both sides of each rule above: 240 and 241 characters, a girl
  and a boy, the child as picture 1, 2 and 3, with and without `page_skin`.
- The tool's sentence matches the approved test page's byte for byte.
- Changing `page_skin` undoes that child's `v4` pages and nothing else: not the
  sheet, not a page without the child, not another kind of book.
- Every existing recipe and prompt is identical before and after, `v3` included.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- **By eye:** the first page drawn in each light the story uses, and the car page,
  compared with the child's sheet by the operator before the rest are drawn.

### Out of Scope

A `page_skin` chosen by the tool, different words for different lights, and any
description of the grown-ups. Each needs its own evidence.

### Cold Diff Audit, Amendment 2

Read against `origin/main` (2e9564b) on 2026-12-26, at the code in this pull request.

- change without contract trace: none.
- contract requirement not delivered: none in code. The pages judged by eye wait for
  the grown-ups' sheets.
- protected surface touched: none. Every page, book page and sheet recipe the old tool
  builds is the same from the new one: 134 for what the repository has, and 156 for a
  private copy with a family story, `v3` pages included, with and without `page_skin`.
- The sentence is the approved test page's byte for byte, on the real page 10.
- Noted: the recipe records the words the page used, not where they came from. So
  writing the profile's own words out as `page_skin` undoes nothing.
- Noted: a family file with `page_skin` is refused by the tool before this change, as
  any extra field was. Add it after updating.

Where it is, in `storybook/tools/story-recipe.py`: `PAGE_TEMPLATES["v4"]` holds the
sentence, `child_look` fills it, `family_problems` checks `page_skin`, and
`book_page_manifest` picks the words and records them.

Evidence: 71 cases, 1,164 checks, all passing. The new cases fail on the old tool.
34 single changes to the new code, all caught.

## Amendment 3: A Grown-up's Picture, Touched Up by Hand (accepted 2026-12-26)

Accepted by the operator on 2026-12-26: "yes, I accept the rule, build it".

### Root Cause

The operator picks a drawing that is right but for a few details. The tool can only
lock a drawing exactly as the model made it, so the one way to change a detail is to
draw the person again, and that changes everything else too.

### Evidence So Far

One grown-up's sheet, 2026-12-26. The operator liked the drawing but not its blush.

| Way | What came out |
|---|---|
| the edit model, asked for six changes, two seeds | skin and blush better; beard, mustache, nose and smile redrawn; both rejected: "there were many extra changes" |
| the pixels edited on this computer, four small steps | only what was asked for changed, 0.36% of the picture; approved |

### Behavior

- `lock-grownup <id> --seed <n> --touched <picture.png> --note "<what changed, who
  approved it, their words>" [--force]` locks the touched-up picture as that
  grown-up's sheet.
- Three things are kept together: the picture (`<id>.png`), the drawing it was made
  from (`<id>-source.png`), and the recipe, which records the note and the SHA-256 of
  both. A reshaped child's sheet is kept the same way.
- The drawing is checked as strictly as any other sheet. The touched-up picture is
  recorded, not redrawable, as a people-free picture is: the tool knows it is the one
  the operator approved, and not how it was made.
- The command says how much of the picture differs from the drawing. It is there to
  be read. There is no limit, because the operator approves the picture itself.
- Pages use the touched-up picture. They already copy a grown-up from the picture
  alone and never from the profile's words, so nothing old comes back.
- Without `--touched`, `lock-grownup` does what it does today. Used with `--force`
  over a touched-up lock, it puts the plain drawing back and removes the source.

### Must Not Change

Every profile, sheet, lock, recipe, prompt, page and book made so far.

### Failure Cases

Each stops with a plain reason and writes nothing:

- `--touched` without a note, a blank note, or a note without `--touched`;
- a picture that can't be read, isn't a PNG of the drawn size, or is see-through;
- a picture whose pixels are the drawing's: there is nothing touched up;
- a drawing that is missing, or is not the one its recipe describes;
- a grown-up who is already locked, without `--force`.

`selftest` fails when the picture, the source or the note is missing or changed, when
a child's or a friend's recipe claims a touch-up, and, as today, when the profile
changes. Locking a new picture undoes the pages drawn from the old one, as today.

**Concurrency and privacy:** as in the contract above. The lock is written under
`art_lock` from staged copies, and the picture is read once. Grown-ups' folders are
ignored by git, and tests use invented people.

### Settling Evidence

- Fail-first, then both sides of each rule above: a picture that differs by one
  pixel and by none; 1327, 1328 and 1329 pixels; see-through and opaque.
- A touched-up grown-up locked, checked, drawn on a page and printed in a book. The
  page is given the touched-up picture, not the source.
- One byte changed in the picture, the source or the note is caught.
- Every existing recipe is identical before and after.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- **By eye:** the first page drawn with a touched-up grown-up, beside the sheet.

### Out of Scope

- Making the touch-up. The tool only keeps it.
- Children and friends. The same rule would fit them, and can be added when one
  needs it.
- Taking the blush off every grown-up's sheet with the edit model. It was built and
  not merged: a touch-up does it without redrawing the person.

### Cold Diff Audit, Amendment 3

Read against `origin/main` (1842c79) on 2026-12-26, at the code in this pull request.

- change without contract trace: none.
- contract requirement not delivered: none in code. The first page judged by eye waits
  for a page session.
- protected surface touched: none. The 110 sheet recipes and settings compared are the
  same from the old tool and the new one.
- Noted: the recipe keeps the note's own SHA-256 too, so that a changed note is caught.
- Noted: the sheet's profile must stay as it was when the drawing was made, even where
  the touch-up departs from it. Changing it undoes the lock, as for any sheet. Pages
  never read it.

Where it is, in `storybook/tools/story-recipe.py`: `cmd_lock_grownup` takes the picture
and the note, `commit_lock` keeps them with the drawing, and `touched_problems` checks
them, at the lock and in `selftest`.

Evidence: 73 cases, 1,230 checks, all passing. The new cases fail on the old tool.
25 single changes to the new code, all caught. A trial lock of the real touched-up
sheet, on a throwaway private copy, passed `selftest`.

## Amendment 4: A Book Page, Touched Up by Hand (accepted 2026-12-27)

Accepted by the operator on 2026-12-27: "yes, I accept the rule, build it".

### Root Cause

Amendment 3 keeps a touched-up picture of a grown-up. A book page has the same need
and no way to meet it: `lock-book-page` accepts only a drawing exactly as the model
made it. A page the operator has approved after a small repair can't go in the book.

### Evidence So Far

Two pages of one family's book, 2026-12-27, two drawings of each.

| Way | What came out |
|---|---|
| as drawn, four pictures | none right: the child drawn twice, a cap in the wrong colour, hair that isn't there |
| the better drawing of each, repaired on this computer | both approved by the operator; 3.16% and 11.56% of the page changed |

Drawing again costs money, changes everything that was right, and may repeat the
fault: both drawings of the first page had the child twice, though the words asked
for an empty seat.

### Behavior

- `lock-book-page <story> <child> <number> --seed <n> --touched <picture.png> --note
  "<what changed, who approved it, their words>" [--force]` locks the touched-up
  picture as that page.
- Kept together, as for a grown-up: the picture (`page-NN.png`), the drawing it was
  made from (`page-NN-source.png`), and the recipe, with the note and the SHA-256 of
  both.
- The drawing is checked as strictly as any other page. The picture is recorded, not
  redrawable: the tool knows it is the one the operator approved.
- The command says how much of the page differs from the drawing. There is no limit,
  because the operator approves the picture itself.
- `make-book` prints the touched-up picture, never the source.
- Without `--touched`, `lock-book-page` does what it does today. Used with `--force`
  over a touched-up page, it puts the plain drawing back and removes the source.
- One owner: the check, the note's record and the staged write are Amendment 3's own
  functions, used for a second kind of picture. There is no second copy of the rule.

### Must Not Change

Every sheet, page, lock, recipe, prompt and book made so far, and how a touched-up
grown-up is locked and checked.

### Failure Cases

Each stops with a plain reason and writes nothing:

- `--touched` without a note, a blank note, or a note without `--touched`;
- a picture that can't be read, isn't a PNG of the drawn size, or is see-through;
- a picture whose pixels are the drawing's;
- a drawing that is missing, or is not the one its recipe describes;
- a page that is already locked, without `--force`.

`selftest` and `make-book` refuse the page when the picture, the source or the note is
missing or changed. As today, they also refuse it when the story's
page, the child's profile or a person's locked picture has changed since it was
drawn. A recipe that claims a touch-up for a child, a friend or a public story's page
(`lock-page`) is still refused.

**Concurrency and privacy:** as in Amendment 3. The lock is written under `art_lock`
from staged copies, and the picture is read once. Books' folders are ignored by git,
the private `--storybook` folder stays outside the repository, and tests use invented
people.

### Settling Evidence

- Fail-first, then both sides of each rule above: a picture that differs by one pixel
  and by none; 1327, 1328 and 1329 pixels; see-through and opaque.
- A book made with one touched-up page and one plain page: the PDF holds the
  touched-up picture's pixels and not the source's.
- One byte changed in the picture, the source or the note is caught by `selftest` and
  `make-book`.
- A person's locked picture changed afterwards undoes the touched-up page, as it does
  a plain one.
- Every existing recipe is identical before and after.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- The two approved pages locked in the private folder, with the bytes the operator
  approved.

### Out of Scope

- Making the touch-up. The tool only keeps it.
- Judging it. The operator approves each picture by eye.
- `book-ready`. It says whether the people and the shared pictures are ready to draw
  from, and reads no locked page, touched up or not. (Corrected after acceptance and
  before any code: the first version listed it with `selftest` and `make-book`.)
- A front cover with its own picture. `make-book` takes an inside page's number
  today; that change needs its own contract.

### Cold Diff Audit, Amendment 4

Read against `origin/main` (ee4c7b0) on 2026-12-27, at the code in this pull request.

- change without contract trace: none. Reading the two options and finding the drawing
  beside a picture moved into functions of their own, so that a grown-up and a page
  use the same ones.
- contract requirement not delivered: the two approved pages are locked in the private
  folder after this is merged. A trial on a throwaway copy of that folder is below.
- protected surface touched: none. Every function that builds a recipe, a prompt or a
  book is the same code in the old tool and the new one.
- Noted: the contract first said `book-ready` refuses a changed page too. It reads no
  locked page at all, so the contract was corrected before any code.

Where it is, in `storybook/tools/story-recipe.py`: `touched_input` reads the picture and
the note, `commit_lock` keeps them with the drawing, `locked_drawing` and
`touched_problems` check them, and `book_lock_problems` says which files a page owns.

Evidence: 74 cases, 1,299 checks, all passing. The new cases fail on the old tool.
18 single changes to the new code, all caught. A trial lock of the two real pages kept
the approved bytes and passed `selftest`, beside every page and sheet locked before.

## Amendment 5: A Page's Own Words for the People on It (accepted 2026-12-27)

Accepted by the operator on 2026-12-27: "yes, I accept the rule change, build it".

It replaces one line of Amendment 2: "The grown-ups and the relative are not described.
Nothing has shown they need it." Something has now.

### Root Cause

A page says how the child looks and nothing about how a grown-up looks. The model gets
the grown-up from their picture alone and drifts from it, as it did for the child before
Amendment 2. The tool has no place for words about a grown-up, so a page drawn with them
can't be locked.

### Evidence So Far

One page of one family's book, 2026-12-27: a child and a grown-up, the same seed,
drawings and settings each time. The scene's words were also made more exact after the
first try, so not every difference comes from the description.

| Words about the grown-up | What came out |
|---|---|
| none, as today | hair, face, glasses and one thing they always wear were wrong, and they wore the child's hair ties |
| how they look, with their build in words | all of that right, but drawn far too big |
| the same, with "the same build and the same proportions as in picture 2" | the operator approved the page, after repairs by hand on this computer |

- The repairs were a leg, the child's skin, both faces' cheeks and some small marks. The
  child's longer words did not put her skin right in either try.
- This is one grown-up, one page and one seed. It doesn't show that words help another
  grown-up, or that a page with three people keeps them apart.
- Tried on paper against the real page: this amendment's sentences give the approved
  drawing's words byte for byte, and the pages already locked still match.

### Behavior

- `families/<child id>.json` may have `page_looks`: words for the people on one page of
  one story.

  ```json
  "page_looks": {
    "a-family-story": {
      "17": {"child": "brown skin, and ...", "home1": "deep brown skin, ..."}
    }
  }
  ```

- Right after the scene, in picture order, the page says for each person who has words
  there: "The woman from picture 2 has <words>, exactly as in picture 2." It says "man",
  "girl" or "boy" as their picture does.
- A child with no words for that page gets Amendment 2's sentence, `page_skin` included.
  A grown-up with none is not described, as today.
- The words are for one page and not for one person everywhere. The operator approves one
  page at a time, clothes can change from page to page, and a better description for one
  page must not undo another that is already approved.
- This is a new page template, `v5`, and the one new family pages use. With no
  `page_looks`, a `v5` page says exactly what a `v4` page says. `v3` and `v4` stay, so
  pages drawn with them can still be checked, and they never read `page_looks`.
- A page's recipe records the words it was given. Changing one page's words undoes that
  page if it was drawn with `v5`, and nothing else: no sheet, and no other page.
- One owner: one function writes these sentences, for pages and for the comparison and
  scene proofs.
- No new command. A drawing made before this can be locked if its picture holds exactly
  what the tool now builds for that page. The lock's check is not loosened for it.

### Must Not Change

Every story's text, profile, sheet, lock, recipe, prompt and book made so far, and what
`v2`, `v3` and `v4` say.

### Failure Cases

Each stops with a plain reason, names the file, and writes nothing:

- words that are blank, more than one line, longer than 600 characters, not text, or
  that hold a brace;
- a `page_looks` that isn't stories, then page numbers, then people, or a level of it
  that is empty;
- a page number that isn't written plainly ("17", not "017" or "17a");
- words for somebody the family doesn't have;
- words for a page the story doesn't have, a people-free page, or somebody who isn't on
  that page. They would do nothing, and nobody would know;
- a locked `v5` page whose words were added, changed or removed since it was drawn.

A command for one story reads that story's words only. `selftest` reads them all, and
also refuses a story the tool can't find.

**Concurrency and privacy:** as in the contract above. Family files are ignored by git,
and tests use invented people. Nothing from a private family's book goes into this
repository.

### Restrictions and Mechanisms

- restriction: 600 characters | stops a pasted page of text; the two real descriptions
  are 476 and 534, and a profile's 240 would refuse both | kept
- restriction: words for a page or person that isn't there are refused | a wrong number
  would otherwise change nothing and look as if it had | kept
- restriction: none on who may be described, or on clothes | Amendment 2 left clothes out
  because a scene may change them; words for one page can't be wrong for another | lifted
- mechanism: what a page was told | the recipe is rebuilt from the family file and
  compared exactly, with the graph inside the picture | strongest available
- mechanism: the shape of `page_looks` | the family file's one check, `family_problems`,
  and the page's own check where the story is known | strongest at this owner; the tool
  uses no schema library, and one more file format is not a reason to add one
- mechanism: whether the words draw the right person | the operator's eye | no check here
  can judge it

### Settling Evidence

- Fail-first, then both sides of each rule above: 600 and 601 characters; one, two and
  three people; words for all of them, for some and for none; a girl, a boy, a man and a
  woman; pages 1 and 24, 0 and 25; and somebody the story has but that page doesn't.
- With no `page_looks`, a `v5` prompt is the `v4` prompt byte for byte, for every page.
- Every existing recipe and prompt is identical before and after.
- One page's words changed: that page is refused, and every other page and sheet passes.
- The approved page, on a throwaway copy of the private folder: the tool's words are the
  drawing's byte for byte, the touched-up picture locks over it with the bytes the
  operator approved, and `selftest` and every earlier lock still pass.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- **By eye:** the next page with a grown-up, one picture, beside their approved picture.

### After It Is Merged

- Every session that opens the private folder updates its tool first. An older tool
  refuses a family file with `page_looks`, as it does any extra field.
- Then the approved page's words and picture directions go in the private folder, and the
  page is locked. The first drawing of that page is not changed or removed.

### Out of Scope

- Drawing anything. The other pages wait for the operator, one at a time.
- Words taken from a grown-up's profile by the tool, for the version that is sold. The
  second row above came close to that, and the person came out far too big. It needs its
  own evidence.
- Putting the child's skin right with words. Two tries didn't, and a repair by hand did.

### Cold Diff Audit, Amendment 5

Read against `origin/main` (d47b929) on 2026-12-27, at the code in this pull request.

- change without contract trace: `page_skin` is called `own_words` where it is passed
  along, since it now carries both kinds of a family's words. Nothing it does for the
  child's skin changed.
- contract requirement not delivered: the approved page is locked in the private folder
  after this is merged. A trial on a throwaway copy of that folder is below.
- protected surface touched: none. 594 recipes, every page of every story here and in
  the private folder on every template and render setting it could already use, are
  identical from the old tool and the new one. So is what `selftest` says of both.

Where it is, in `storybook/tools/story-recipe.py`: `page_look` writes the sentences,
`page_looks_problems` checks the shape of `page_looks`, `page_looks_clash` checks it
against the story, and `book_page_manifest` picks and records one page's words.

Evidence: 84 cases, 1,540 checks, all passing. The new cases fail on the old tool. 46
single changes to the new code, all caught; one got through at first, words of another
story used on this one's pages, and has a test now. A trial lock of the approved page:
the tool's words are the drawing's byte for byte, the approved picture's bytes are kept,
every earlier lock still passes, and nothing else in the folder changed.

## Amendment 6: A Child's or Friend's Picture, Touched Up by Hand (accepted 2026-12-28)

Accepted by the operator on 2026-12-28: "I accept". The draft was numbered 5, which was
already taken. Base: `origin/main` (f727987).

### Root Cause

1. The tool keeps hand-touched pictures of grown-ups, rooms and book pages, but not of
   children or friends. Amendment 3 left them out until one needed it. A friend now
   does: the operator approved new eyes on a friend's picture.
2. Changing anyone's picture undoes every finished page drawn from the old one. The page
   itself hasn't changed, but the tool compares it with the new picture. The only way
   back is to draw the page again, which can change an approved page.

### Evidence So Far

On a throwaway copy of the private edition, the friend's picture was swapped for the
approved one and its digest updated:

- before the swap: 0 problems;
- after it: 4 problems. One was the friend's picture, "not what the reshape file draws".
  Three were one finished page of another book, whose recorded drawing names the old
  picture.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py`: which kinds may be touched up, `lock-child` and
  `lock-friend`, the check of a person's lock, and which picture a finished page is
  checked against.
- `storybook/tools/` tests for each rule below.
- `learning-playground/docs/work-contracts/storybook-family-books.md`: this amendment,
  and its audit afterwards.

### Behavior

**A. Touching up a child or a friend**

- `lock-child` and `lock-friend` take `--touched <picture.png> --note "<what changed,
  who approved it, their words>"`, as `lock-grownup` does.
- If the person has a reshape file, the touch-up is made from their reshaped picture.
  The lock still keeps the original drawing and the reshape numbers. The check draws the
  reshaped picture again from them, and the touched-up one must differ from it.
- Without `--touched`, both commands do what they do today.

**B. Finished pages keep the picture they were drawn from**

- When a lock replaces a child's, friend's or grown-up's picture that a locked page was
  drawn from, the earlier lock is kept whole in an `earlier/` folder, named by the
  picture's SHA-256.
- A finished page is checked against the picture its recipe names: the current one, or
  that exact earlier one. An earlier picture is checked as strictly as a current one.
- `selftest` and `make-book` name each page drawn from an earlier picture. That is
  information, not a problem.
- New pages always use the current picture. An earlier one can't be chosen.
- A finished page drawn from an earlier picture can still be touched up and locked
  again.
- This replaces "locking a new picture undoes the pages drawn from the old one" in
  Amendments 3 and 4.

### Must Not Change

Every profile, picture, lock, recipe, prompt, page and book made so far. Rooms, animals
and public story pages work as they do today. No new drawing, no model, no network, no
dependency.

### Failure Cases

Each stops with a plain reason and writes nothing:

- every `--touched` and `--note` failure listed in Amendment 3;
- a touched-up picture with the same pixels as the reshaped one, or as the drawing when
  there is no reshape;
- a page whose recipe names a picture that is neither the current one nor kept in
  `earlier/`.

`selftest` also fails when a file in `earlier/` is missing, changed or a symlink, or is
a lock that no finished page uses.

**Decided while preparing part B** (2026-12-28, written before its code). The rules above
need each of these, and none adds a new command or option:

- **When an earlier lock goes.** `selftest` fails on an earlier lock no finished page
  uses, so the lock that replaces the last such page removes it, and says so. If any
  page recipe can't be read, nothing is removed.
- **Which earlier locks are kept.** Only one that passes its own check. If a profile was
  edited, the old lock fails and so do its pages, so there is nothing to protect: it is
  replaced as today, and the command says it wasn't kept.
- **Its reshape numbers** are the ones in its own recipe, since the reshape file may have
  changed. They must pass the reshape file's check, and the picture must be what they
  draw, or touched up from it.
- **Going back.** Locking a picture that is in `earlier/` makes it the current one, and
  the earlier copy goes.
- **Which picture a page may name.** The current one, or one in `earlier/` whose bytes
  match its folder's name. `lock-book-page` takes an earlier one only when the page it
  replaces already names it.
- **Never a mix.** A lock is several files, so the new `locked/` folder is made ready
  beside the old one and the two trade places in one step. If the disk can't do that, the
  command stops and nothing has changed. This is how every lock is written, with the same
  files and bytes as before. Leftovers from a stopped run are cleared by the next lock.

**Concurrency and privacy:** the earlier lock is kept and the new one written under the
same `art_lock`, from staged copies. If a run is stopped partway, the current lock is
either the old one or the new one, never a mix, and running the command again finishes
the job. Private pictures stay in the private edition. Tests use invented people.

### Settling Evidence

- Fail-first, then both sides of each rule: one pixel different and none; reshaped and
  not; child and friend; a page drawn from the current picture, from an earlier one and
  from an unknown one; one page using the old picture and none.
- One byte changed in the picture, the drawing, the note or an earlier picture is
  caught.
- Stopped after each write of a lock that replaces a picture, then run again.
- Every existing recipe is the same before and after.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- On a throwaway copy of the private edition: the friend's approved picture locks with
  the bytes the operator approved, `selftest` finds 0 problems, and the other book's
  finished page is byte for byte the same.

### Delivery

Two small pull requests: A, then B. The real picture is locked only after B, because A
alone would undo the finished page.

### Out of Scope

- Making the touch-up. The tool only keeps it.
- Redrawing old pages to match a new picture. That stays the operator's choice, page by
  page.

### Cold Diff Audit, Amendment 6

Read against `origin/main` (39a8395) on 2026-12-28. Part A was merged as #234; this is
part B, and both are covered here.

- change without contract trace: how every lock is written, animals, rooms and pages
  included. It is the "never a mix" decision above. The files, their bytes and everything
  else in the folder are the same as before.
- contract requirement not delivered: the operator's approved picture is locked in the
  private folder after this is merged. A rehearsal on a throwaway copy is below.
- protected surface touched: none. No function that builds a recipe, a prompt or a
  drawing changed, and `selftest` says the same of the private folder from the old tool
  and the new one: 0 problems.

Where it is, in `storybook/tools/story-recipe.py`: `keep_earlier` keeps the old lock and
`drop_earlier` removes one that no page uses; `page_sheet_digests` decides which picture a
page is checked against; `earlier_problems` checks what is in `earlier/`, through
`person_folder_problems`, the same check a current lock gets; `earlier_notes` names the
pages; `replace_lock` and `swap_folders` write a lock in one step.

Evidence: 93 cases, 1,681 checks, all passing. On the merged tool the new cases pass 10
of the 41 checks they reach. 48 single changes to the new code, all caught; eight got
through at first. Three showed a check that did nothing, which is gone, and five needed
a test, which is there now. Three commands that replace a lock were each stopped after
every one of their writes, 66 stops in all: the lock was always the old one or the new
one, and running the command again finished the job. A rehearsal with the approved
picture: its bytes are kept, `selftest` finds 0 problems and names the one finished page
drawn from the earlier picture, and no other file in the folder changed, that page
included.

### The Friend's Picture in This Repository (2026-12-29)

The approved picture was locked in the private folder on 2026-12-28, but this repository
kept the earlier one, `b5144f51...`, whose eyes are plain dots. Two later test drawings
were made from that earlier picture, so their eyes were dots too. There is now one Maya.

- The operator, 2026-12-28: "Yes, make them official". Shown both sets of eyes on
  2026-12-29: "yes, keep the December 28 eyes for Maya".
- Written by `lock-friend maya --seed 61 --touched --note`, as this amendment allows.
  `maya.png` is `74583f3a...`, the same bytes as in the private folder. `maya-source.png`
  and `maya-render.png` are unchanged.
- 3,977 of 1,763,584 pixels differ from the earlier picture, all of them at the eyes. No
  page in this repository was drawn from it, so no earlier lock is kept.
- No tool, profile, prompt or other picture changed. Her profile still says "dark brown
  eyes", which does not rule dots out; new words for eyes need their own amendment.

## Amendment 7: A Page Joined From More Than One Drawing (accepted 2026-12-28)

Accepted by the operator on 2026-12-28: "Yes I accept". Base: `origin/main` (af06e05).

### Root Cause

A finished page is locked over one drawing that shows everybody on it. When the model
can't draw everybody together, the page can be drawn in parts and joined by hand, but
the tool has nowhere to say so. Three rules stop it:

1. a page's scene must name everyone in its cast, and a part shows only some of them;
2. a lock keeps one drawing, so the other one would be lost;
3. the drawing's seed must be one of the four `book-page` draws.

### Evidence So Far

The last page of one family's book, 2026-12-28, with a child and two grown-ups:

- Four tries with all three people in one drawing mixed them up: one grown-up's hands on
  the child, short legs on the other.
- Drawn in two parts and joined by hand, the page was approved by the operator. He also
  asked for one grown-up to be drawn again in another pose, and that took one new
  drawing, not a new page.
- On a throwaway copy, `lock-book-page` can't take it: the check of the story's page
  fails first.
- Both drawings pass the tool's own check of a drawing with 0 problems, once each is
  described with only the people in it. The same check with a wrong seed finds 2 problems
  in each. So the drawings are sound, and only the record is missing.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py`: the check of a story's page, `lock-book-page`, the
  check of a locked page, and which files a page's lock owns.
- `storybook/tools/` tests for each rule below.
- This amendment, and its audit afterwards.

### Behavior

**A. The story says the page is in parts**

- A page of a personal or family story may also have `parts`: two or more, each exactly
  `cast`, `place` and `scene`. The page's own `cast`, `place`, `time` and `scene` stay,
  and describe the finished page. Every part has the page's `time`.
- Each part is checked by the same rules as a page. Everybody on the page is in at least
  one part, and a part has nobody the page doesn't.
- The family's own words for the people on the page stay in one place. Each part uses the
  words of the people in it.

**B. Locking it**

- `lock-book-page <story> <child> <number> --drawing <first.png> --drawing <second.png>
  --touched <finished.png> --note "<what changed, who approved it, their words>"
  [--force]`, with one `--drawing` for each part, in the parts' order. `--drawing`
  replaces `--seed`: the seed is read from the job saved inside each drawing, and may be
  any seed.
- Each drawing is checked as strictly as a page's only drawing is today: the tool
  rebuilds the whole job from the part's words, settings, models and the people's
  approved pictures, and it must be the job inside the drawing.
- Kept together: the finished picture (`page-NN.png`), every drawing
  (`page-NN-source-1.png`, `page-NN-source-2.png` and so on), and the recipe, with each
  part's own record, the note, and the SHA-256 of every file.
- If a recipe file beside a drawing names that exact picture, its record of the program
  that drew it is kept too. If there is none, the command says so.
- Anything else painted in, such as a head taken from another approved page, is said in
  the note. The tool records the note and can't check it, as with every touch-up.

**C. Afterwards**

- `selftest` and `make-book` check every drawing, the note and the finished picture.
  `make-book` prints only the finished picture.
- Amendment 6 covers every person in every part: if someone's approved picture changes
  later, the page keeps the one it was drawn from.
- With `--force`, a joined page can replace a plain one, and the other way round. Files
  the new lock doesn't own are removed in the same step.
- A page with `parts` can still be drawn and locked as one drawing, as today.

### Must Not Change

- Every story, profile, picture, lock, recipe, prompt and book made so far.
- The decision of 2026-10-14 against layered art as the way pages are made. A joined page
  is a hand repair for a page the model couldn't draw, and the operator approves each one
  by eye. Nothing here joins pictures by itself.
- No new drawing, no model, no network, no dependency.

### Failure Cases

Each stops with a plain reason and writes nothing:

- `parts` with fewer than two, with other keys, with somebody the page doesn't have, or
  with somebody on the page left out;
- a part whose scene leaves out someone in it, or names someone who isn't;
- `--drawing` for a page without `parts`, or not one for each part;
- `--drawing` together with `--seed`, neither of them, or `--drawing` without `--touched`
  and `--note`;
- a drawing that can't be read, isn't a PNG of the drawn size, has no job inside, or whose
  job isn't its part's, which includes drawings given in the wrong order;
- a finished picture with the same pixels as one of the drawings, or that fails
  Amendment 4's checks;
- a page that is already locked, without `--force`.

`selftest` and `make-book` refuse the page when the picture, any drawing, the note or a
part's record is missing or changed, when an extra drawing is there, and when the story's
page has changed since.

**Decided while preparing the code** (2026-12-28, written before it). None adds a command or
an option:

- **The program's record is information.** As on a plain page, what drew a picture is kept
  and can't be checked, so a change to it isn't caught. The file it comes from is
  `<drawing>-recipe.json` beside `<drawing>.png`, holding `picture_sha256` and `runtime`.
- **One picture of each person.** Somebody who is in two parts is drawn from the same
  approved picture in both. As in Amendment 6, a new lock takes the current picture, or an
  earlier one only when the page it replaces already names it.
- **How a drawing may be made.** The normal way pages are drawn, on the page template of
  today or an earlier one that fits the story, so a finished page can still be touched up
  after the template changes. A faster comparison drawing is refused, as it is today.
- **One drawing of a page in parts records no parts.** A plain lock is drawn from the page's
  own words, so giving a page parts later doesn't undo it.

**Concurrency and privacy:** as in Amendment 6. Every file is read once, into staging,
under `art_lock`, and the new lock trades places with the old one in one step. Private
pictures stay in the private edition. Tests use invented people.

### Restrictions and Mechanisms

| Restriction | Why it is needed | Enforced by |
|---|---|---|
| two or more parts | one part is a plain page, which works today | the page check |
| everybody is in a part, nobody extra | each person is drawn from their approved picture | the page check, the same function for a page and a part |
| the drawing's job is its part's | the record says truly what was drawn | the whole job rebuilt and compared, as today |
| `--touched` and `--note` are required | no drawing is the finished page, so a person must have joined and approved it | the command's options |

Not restricted: how many parts, which seeds, and whether somebody is in two parts. The
limit to four seeds belongs to a set of four tries, and a part has no set.

### Settling Evidence

- Fail-first, then both sides of each rule: one part and two; two and three; somebody
  left out, somebody extra, somebody in two parts; the right order and the wrong one; one
  pixel different and none.
- One byte changed in the picture, either drawing, the note or a part's record is caught
  by `selftest` and `make-book`.
- A plain page over a joined one and a joined one over a plain one, each leaving exactly
  the files it owns.
- A person in the second part gets a new approved picture: the page keeps the earlier
  one.
- Every existing recipe is the same before and after.
- Mutation of each new check, the full suite, `selftest` and the contract check.
- The real page locked in the private edition, with the bytes the operator approved and
  0 problems.

### Delivery

One pull request, under 1,000 lines with tests. The page is locked after it is merged.

### Out of Scope

- Joining the drawings. The tool only keeps the result.
- Drawing one part with `book-page`. Both drawings for this page exist. It can be added
  when another page needs it.
- A part with nobody in it, such as an empty room. Rooms have their own contract.

### Cold Diff Audit, Amendment 7

Read against `origin/main` (af06e05) on 2026-12-28.

- change without contract trace: the last steps of every lock are now one function that a
  joined page's lock uses too, and the check of a story's page and of a part is one
  function. A page's own words are now said only of the people in what is drawn. For a
  plain page that is everybody they can name, so nothing it records changes.
- contract requirement not delivered: the real page is locked in the private folder after
  this is merged. A rehearsal on a throwaway copy is below.
- protected surface touched: none. The tool on main and this one build the same bytes for
  651 recipes: every page of every story here and in the private folder, on each template
  and each way of drawing. `selftest` finds 0 problems in the private folder with both.

Where it is, in `storybook/tools/story-recipe.py`: `page_entries` turns a page and its
parts into what is drawn, and nothing else reads the parts; `part_cast_problems` says who
is left out or extra; `joined_problems` checks a joined page, through the same
`record_problems`, `render_problems` and `touched_problems` as any other;
`commit_joined_page` locks one, and `refuse_taken` and `put_lock` are the steps it shares
with `commit_lock`.

Evidence: 96 cases, 1,853 checks, all passing. On the tool on main the new cases pass 4 of
the 60 checks they reach. The drawings in the tests are made as the real ones were: on
another copy, where the part is a page of its own. 47 single changes to the new code, all
caught; four got through at first and needed a sharper test, which is there now. A joined
page put over a plain one, and a plain one over a joined one, were each stopped after
every one of their writes, 36 stops in all: the lock was always the old one or the new
one, and running the command again finished the job. A rehearsal with the approved picture
and its two drawings: its bytes are kept, `selftest` finds 0 problems, and only that
page's files and its words changed.
