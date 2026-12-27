# Storybook: Two Houses, Used in Every Book

**Status: ACCEPTED by the operator, 2026-12-27 ("I accept").**
Branch `storybook/houses`.

## Before Code

### Root Cause

A book about a child's two homes needs each home to look like itself on every
page, and every family's book can use the same two made-up houses. The tool has
no houses. A room is only words, typed again on each page
(`storybook/tools/story-recipe.py`):

| What the books need | What the tool does today |
|---|---|
| one description of a room, used by every page set there | each page has its own free-text `place` (`PAGE_KEYS`, `:200`; `PAGE_TEXT`, `:239`) |
| an approved picture of each room | draws and locks only a child, a friend, a grown-up or an animal (`PEOPLE`, `:956`; `SHEET_KINDS`, `:2189`) |
| a page drawn from that picture | a page starts from an empty canvas (`page_graph`, `:812`) and its only pictures are its people (`book_references`, `:1463`) |
| to know which pages a changed room affects | nothing connects a page to a room |
| to see a whole book's people and rooms side by side | a contact sheet shows four tries of one page (`contact_sheet`, `:1721`) |

### Evidence So Far

- The same bedroom words gave a different quilt, lamp and window on two test
  pages. Four tries of one finished bedroom page also moved the bed and the
  nightstand.
- An approved picture is what keeps a person the same from page to page today.
  Nobody has tried it with a room.
- In November, pages were started from a prepared picture instead of an empty
  canvas. People pasted into that picture kept looking like cut-outs. One whole
  painted scene kept its layout, clothes and paint style, but gained an animal
  nobody asked for. None of those tests started from an empty room.
- The model takes three pictures (`story_problems`, `:601`), so two people and a
  room fit, and three people and a room don't.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py` and `storybook/tools/test-story-recipe.py`.
- `storybook/.gitignore`: the two folders that hold the houses.
- This contract.

### Must Not Change

- Every story, profile, sheet, lock, prompt and book made so far, including the
  finished pages and people-free pictures of the first family book. A page that
  says `place` is checked, drawn and printed as it is today.
- The models, steps and picture size.
- No pasted-on people. The operator decided against layered art for now, on
  2026-10-14.
- This repository is public. No house file or room picture goes into it.

## Behaviour

### A House

`houses/home1.json` and `houses/home2.json`, one for each home a family story has.
Each holds exactly:

- `look`: what every room in the house shares, such as its walls, wood and colors;
- `rooms`: each room's name and its words. A yard or a front step counts as a
  room. Names are lowercase words joined by hyphens.

A house is for every family, so its words have no slots: a `{name}` in them is
refused. So is "moon", as it is on a page.

### A Room's Picture

- `room <home> <room>` draws four tries of the empty room from the house's look
  and the room's words, the same way a person's sheet is drawn.
- `lock-room <home> <room> --seed <n>` locks the operator's pick. `--touched` and
  `--note` work as they do for a grown-up, for a picture finished by hand.
- The lock records the look, the words, the settings and the picture's SHA-256.
- The tool can't tell whether somebody is in the picture, or whether two rooms look
  like one house. The operator's eye settles both.

### A Page in a Room

- A family story's painted page says where it is in one of two ways, never both:
  - `place`, as today, for somewhere that belongs to no house, such as a car or a
    restaurant;
  - `home` and `room`, such as `"home": "home2", "room": "bedroom"`.
- A page in a room takes its words about the room from the house file. What
  happens there stays in its `scene`.
- The page is drawn from the room's locked picture as well as its people's. How the
  picture is used is settled by the test below.
- To move a scene to the other home, change `home`. That is what the version for
  sale needs, because a family's answers decide which home some scenes happen in.
- Its contact sheet shows the room's picture beside its people's, so a try is picked
  against both.
- `book-ready` lists each room the story uses, its pages, and what is missing.
- Every other command that takes a page either works on a page in a room or stops and
  says that it doesn't. Two places in the code read `place` directly today
  (`actor_scene_manifest`, `:1563`; `page_cast_problems`, `:661`).
- A page with `place` stays on today's template. A page finished before the houses
  existed keeps its `place`.

### What a Change Undoes

| Change | Undone |
|---|---|
| a room's words | that room's picture and the pages set in it |
| a room's picture, locked again | the pages set in it |
| a house's look | every room's picture in that house and the pages set in them |
| a new room | nothing |
| anything in one house | nothing in the other |

### The Side-by-side Sheet

`side-by-side <story> <child> --output <new .png>` writes one picture for checking a
book by eye. It has a row for each person and each room: first the approved
picture, then every locked page that uses it, with page numbers. The people-free
pages come last. It prints which pages aren't locked yet. It is written outside the
repository, under the same rules as a made book.

Added on 2026-12-27, before the code, because a book is checked while it is being
made:

- A page that isn't locked yet is left out of the picture and printed. That goes for
  a people-free page too.
- A person with no approved picture yet keeps their row, with an empty space where
  the picture will go, and their name is printed. Stopping there would mean that no
  page could be checked until every person was approved.
- An approved picture that is there but fails its check stops the sheet, as a locked
  page does. So does a people-free picture.
- It works for every personal story, so an animal or a friend gets a row as well.
- No page can name a room before slice 3, so the rows for rooms start then.

## The Drawing Test (before any page is drawn in a room)

Two ways to use a room's picture, both without pasting anyone in:

1. give it to the model as one more picture, beside the people's;
2. start the page from it instead of from an empty canvas. This is the only one of
   the two that could work for a page with three people.

Codex decides how to run the test. The operator approves any cost before it starts.
It must have:

- one locked room, drawn on two pages with different scenes, one in daylight and
  one in lamplight;
- one page with three people, for way 2;
- the same pages drawn from words alone, as the comparison.

A way passes when the operator, looking at the pages side by side, says yes to all
three:

- it is the same room, with the same furniture, in the same places and colors;
- the people match their approved pictures at least as well as on the pages drawn
  from words alone;
- nobody and nothing extra has appeared.

The way that passes comes back as an amendment to this contract, with its exact
wording and settings as a new page template. If way 1 passes and way 2 doesn't, a
page with three people keeps using `place`. If neither passes, slice 3 isn't built
and pages keep using `place`.

## Failure Cases

Each stops with a plain reason, names the page or file, and writes nothing:

- a house file that isn't exactly a look and rooms, or that has blank words, a slot
  or "moon";
- a file in `houses/` that isn't `home1.json` or `home2.json`;
- `room` or `lock-room` for a home or room that doesn't exist;
- a page with both `place` and `room`, with only one of `home` and `room`, or with a
  `home` other than `home1` and `home2`;
- `home` and `room` in a story that isn't a family story;
- drawing, locking or printing a page whose room is missing from the house, has no
  locked picture, or has changed since;
- `side-by-side` when a locked page, an approved picture or a people-free picture
  fails its check, or when its output file exists or is inside the repository.

**Concurrency:** the same single lock that drawing and locking use today. A room's
picture is read once under that lock, and the bytes checked are the bytes used.

**Privacy:** `.gitignore` also covers `houses/` and `design-source/houses/`, and the
test that fails when a private file is tracked covers them too. Tests use made-up
houses in temporary folders.

## Three Slices

Each is its own pull request of about 1,000 lines or less, tests included.

1. **Houses and room pictures:** the house files, `room`, `lock-room` and
   `selftest`. Then the rooms are drawn and the operator picks them.
2. **The side-by-side sheet.** It is useful for people before any room exists.
3. **Pages in rooms:** `home` and `room` on a page, `book-ready`, and drawing. It
   starts only after the drawing test and its amendment.

### Rooms to Draw

| Room | First house | Second house |
|---|---|---|
| bedroom | first | first |
| living room | first | first |
| front hallway | first | for the version for sale |
| kitchen | first | for the version for sale |
| yard | for the version for sale | first |
| bathroom | first | when a page needs it |
| front door, from the step | first | when a page needs it |
| playroom | first | when a page needs it |
| stairs | when a page needs it | first |

"First" is 11 rooms, the ones the first family book has pages for. The version for
sale adds 3, because either home can have the scenes set in those rooms.

## Decisions Made Here (change any)

- **The houses belong to the homes, not to a parent.** They are called `home1` and
  `home2` in the files and never have a name in a book. A page still says only
  "[name]'s house", whatever the child calls that grown-up.
- **The two looks come from pictures already approved.** The first house is warm:
  cream and peach walls, honey-colored wood. The second is cooler: cream and
  sky-blue, with browner wood. The operator approves the exact words with the first
  drawings.
- **The second house's bedroom is described to match the finished bedtime page:** its
  wooden bed, white and sky-blue bedding, bedside lamp and cream wall. That page
  stays as it is. The room is drawn new, not cut out of that page, so nothing from
  one child's book goes into another's.
- **A people-free picture that shows part of a room belongs to the house it
  matches.** The oval mat is the first house's. The teal couch and the cream door
  are the second's. If a family's answers put one of those scenes in the other home,
  it needs one more picture, drawn once for that house. This replaces keeping those
  pictures neutral, which can't hold once the houses look different.
- **One picture for each room,** in plain daylight, showing where everything goes. A
  second view of a room is an amendment, if the drawing test shows it is needed.
- **House files and room pictures stay private.** They hold nothing about a family,
  but they are part of what is sold, and this repository is public. They can be
  published later. Publishing can't be undone.
- **The side-by-side sheet is an addition.** The operator asked for steady
  characters and backgrounds, and it is how that gets checked across a whole book.

### Restrictions

- restriction: exactly two houses | a family story has exactly two homes | kept
- restriction: no names or slots in a house's words | the same house has to fit every
  family | kept
- restriction: `place` or `room`, never both | two descriptions of one room could
  disagree | kept; the scene can still say anything about the moment
- restriction: rooms only in family stories | no other story has a home | kept
- restriction: a page in a room waits for the room's approved picture | without it the
  room drifts | kept; `place` still works
- restriction: house files stay out of this repository | they are part of what is sold,
  and publishing can't be undone | kept
- restriction: a length limit on a room's words | none; `place` has no limit today |
  not added
- restriction: both houses must have the same rooms | none; a missing room already
  stops with its name | not added

### Mechanisms

- mechanism: one description of a room | a page's exact set of fields has no `place`
  when it has a `room`, so the two can't disagree | strongest available
- mechanism: a room's picture is the approved one | the recipe is rebuilt from the
  house file and compared, plus SHA-256, as for a grown-up | strongest available
- mechanism: private files stay out | `.gitignore`, plus the test that lists tracked
  files | strongest available here
- mechanism: an empty room, and one house's rooms looking alike | the operator's eye,
  before locking | no check in the tool can judge either. It misses what the operator
  misses, and the side-by-side sheet gives a second look

## Settling Evidence

- Fail-first: the new cases fail on the tool as it is.
- Both sides of every rule above: a page with `place`, with `home` and `room`, with
  both, with neither, and with half; a room that exists and one that doesn't; house
  words with and without a slot.
- Each row of "What a Change Undoes", checked for what is undone and for what isn't.
- One invented story moved from one home to the other by changing `home` alone.
- One set of houses used by two invented families. Neither family's pages change when
  the other is added.
- Every existing recipe, prompt and filled text is identical before and after.
- `side-by-side` for an invented book with pages missing, with every page locked, and
  with a changed page.
- Mutation: each new check removed in turn is caught.
- Full suite, `selftest` and the contract check.
- **By eye:** each room before it is locked, each house's rooms together, and the
  drawing test.

## Out of Scope

- The people. A new child and new grown-ups are drawn for each family, as now. A set
  of several approved views of each person is a separate contract.
- Drawing a whole scene once and changing only its people. That is the next idea to
  test if neither way passes.
- More houses, such as a relative's, and letting a family choose or change a house.
- Order choices, choosing the matching scenes, and any story's words.
- Redrawing a page that is already finished.
- A backup of the private storybook folder.

## Cold Diff Audit, Slice 1

Read against `origin/main` (a98c44e) on 2026-12-27, at the code in this pull
request.

### Gaps

- change without contract trace: none.
- contract requirement not delivered in this slice: none in code. The rooms aren't
  drawn yet, so how well the wording draws an empty room, and whether one house's
  rooms look alike, are still unproven. The operator's eye settles both before
  anything is locked. The rows of "What a Change Undoes" that name pages are slice 3.
- protected surface touched: none. 149 recipes, prompts and filled texts in this
  repository, and 192 in a private storybook made earlier, are identical from the old
  tool and the new one. That private storybook still passes `selftest`.
- Noted: `selftest`'s summary line gains two counts, houses and room locks.
- Noted: the prompt reads "a house with" and then the house's `look`, so the look has
  to be words that follow that, such as "cream walls and honey-colored wood".
- Noted: a house file that names the same room twice keeps the second one, as JSON
  does, and nothing says so. Whoever writes the file sees the wrong room when it is
  drawn.
- Noted: a folder called `home1.json` stops the tool with a crash report instead of a
  plain reason. Nothing is written. Every kind of profile has done this since before
  this slice.

### Where Each Part Is (`storybook/tools/story-recipe.py`)

- `house_problems`: what a house file may hold.
- `house_roster`: the one reader of `houses/`. It gives each room its house's look and
  its own words only, which is why a new or changed room undoes no other.
- `load_room`: stops a command for a room that can't be drawn, and says why.
- `ROOM_TEMPLATES`, `room_prompt`: the words an empty room is drawn from.
- `PEOPLE["room"]`: a room's folders and template. Drawing, locking, touching up and
  `selftest` are the same code a grown-up's sheet uses.
- `NEVER_RESHAPED`: a reshape file for a room is refused, as a grown-up's is.
- `storybook/.gitignore`, and `case_family_files_stay_out` in the tests.

### Evidence

- Fail-first: the four new cases, and the private-files case, failed on the old tool.
- Full suite: 1,374 checks, all passing. It was 1,299 before.
- Mutation: 37 single changes, each weakening one new rule, all caught. An earlier
  round found one line that did nothing, now removed, and one guard with no test, now
  tested: a stray `home1-attic.json` can't add rooms to the first house.
- Boundary probe: 28 house files, each rule from both sides; 4 kinds of stray file;
  and 7 odd ones, such as a file that isn't text and a `houses/` that is a link.

## Cold Diff Audit, Slice 2

Read against `origin/main` (d399470) on 2026-12-27, at the code in this pull
request.

### Gaps

- change without contract trace: none. Moving the reading of a book's checked pages
  out of `make-book` is what lets both commands apply the same checks.
- contract requirement not delivered in this slice: the rows for rooms. No page can
  name a room before slice 3.
- protected surface touched: `make-book`, by that move. A finished private book comes
  out byte for byte the same from the old tool and the new one. 149 recipes, prompts
  and filled texts in this repository, and 192 in a private storybook, are identical.
- Noted: two of `make-book`'s messages no longer say "make-book" or "the book", since
  the new command prints them too.
- Noted: someone the story's words name, but no page shows, has no row.
- Noted: a name with a letter the book's title font lacks shows an empty box on the
  sheet. `make-book` already refuses a book whose words have one.
- Noted: the sheet is always seven pictures wide, so an early one is mostly empty.

### Where Each Part Is (`storybook/tools/story-recipe.py`)

- `book_pictures`: the one reader of a book's checked pages and people-free pictures.
- `cmd_side_by_side`: who is in the book, on which pages, and what is missing.
- `side_by_side`: the picture itself. It only lays out what it is given.
- `book_output`, `write_new`: where a sheet may go. Both are `make-book`'s.

### Evidence

- Fail-first: the new cases failed on the tool before this slice.
- Full suite: 1,437 checks, all passing. It was 1,374 before.
- Mutation: 38 single changes, all caught, with an unbroken control passing. An
  earlier round found two gaps in the tests, now closed: `make-book` leaving out a
  missing people-free picture, and a picture cut instead of made smaller.
- Boundary probe: 0, 1, 5, 6, 7, 12 and 24 pages in a row. For pages, approved
  pictures and people-free pictures: changed, record without picture, and picture
  without record all stop the sheet. With neither, it is made and says so.
- Real books: sheets of one finished private book and one with 7 of its 24 pages were
  made and looked at. Nothing in that private storybook changed.
- `mechanism:` the same lock checks `make-book` uses, on the bytes that are shown |
  the strongest this tool has | justified.
- `restriction:` only a new file, outside this repository | the repository is public,
  and a sheet is a family's pictures | kept.
- `restriction:` a failed check stops the whole sheet | a changed picture shown as
  approved would mislead the person checking | kept.
