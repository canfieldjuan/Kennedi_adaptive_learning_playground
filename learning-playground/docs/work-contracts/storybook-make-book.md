# Storybook: Put the Locked Pages Together as a Book

**Status: ACCEPTED by the operator, 2026-12-23 ("Yes"), with page 2 on the cover
of `meeting-pippa`.**
Branch `storybook/make-book`.

## Before Code

### Root Cause

All four pages of `meeting-pippa` for Kennedi are locked, but they are only
picture files. The story's words are in `personal-stories/meeting-pippa.json`
with slots for the child's name. Nothing joins the two, so there is no book to
read.

### Evidence So Far

A private sample was made with throwaway code from the four locked pages. The
operator has it with this contract. It is five 6 by 8.5 inch pages, about
2 MB, and its words can be selected.

Largest text size at which every page's words fit under its picture, for both
profiles in the repo:

| Story | Pages | Longest page | Text size |
|---|---|---|---|
| `meeting-pippa` | 4 | 46 words | 17 |
| `humming-bridge` | 8 | 59 words | 14 |
| `whispering-moss` | 8 | 69 words | 14 |

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py`: one new command, `make-book`. The check
  that a locked book page is sound moves into a function that `selftest` and
  `make-book` both call.
- `storybook/tools/test-story-recipe.py`: the cases below.
- `storybook/fonts/`: Baloo 2 for the title and Nunito for the words, as plain
  font files made from the workbook's copies, with their open licence (OFL).
- `.github/workflows/storybook-quality.yml`: install ReportLab, which writes
  the PDF, and Poppler, which the tests use to read it back.
- This contract.

### Must Not Change

- Stories, profiles, sheets, locks, prompts and drawing. Every other command
  gives the same result as before, and works without ReportLab installed.
- Kennedi's pictures, pages and book stay out of this public repository.

## Behaviour

    story-recipe.py make-book meeting-pippa kennedi --cover 2 --output <new file>.pdf

- **One PDF.** It opens on a phone, tablet or computer, needs no app or
  internet connection, and stays wherever the operator puts it.
- **Cover:** the title, with the child's name, above the locked picture of the
  page named by `--cover`. For `meeting-pippa` that is page 2, where they meet.
- **Then one page per story page:** the whole locked picture, uncropped, with
  that page's paragraph under it, word for word. No other words are added.
- **Text:** one size for the whole book, the largest from 18 down to 13 points
  at which every page fits.
- The words are real text and every font is inside the file. The pictures are
  JPEG copies at full pixel size. The file holds no prompt, recipe or folder
  name. Its only personal details are what the pages show and the title.
- The same inputs with the same ReportLab make the same file, byte for byte.

## Failure Cases

Each stops with a plain reason and leaves no file behind:

- a page isn't locked: it names every missing page;
- a locked page fails the check `selftest` makes, such as a changed picture or
  a story or sheet that changed after the lock;
- `--cover` isn't one of the story's pages;
- the words don't fit at 13 points: it names the page;
- a letter in the title or words isn't in the font, so it would print as an
  empty box: it names the letter;
- the output exists already, so nothing is overwritten;
- the output is inside this repository, which is public;
- ReportLab isn't installed: it says how to install it.

**Concurrency:** the pages are read once, under the art lock that drawing and
locking use, and the bytes checked are the bytes printed. The file is written
beside its final name, then moved into place only if that name is still free.

## Settling Evidence

- Fail-first: the new cases fail on the tool as it is.
- A book for each of a boy and a girl, read back with Poppler: page count and
  size, each page's words in order, fonts embedded, and one full-size picture
  on each page.
- Both sides of each failure case, including text that just fits and just
  doesn't, and every missing-page combination of first, middle and last.
- Two runs give the same bytes, and the file contains no prompt text.
- Every other command runs with ReportLab missing.
- Mutation: each new check removed in turn is caught.
- Full suite, `selftest` and the contract check.
- The real book is made in the private edition, looked at page by page, and
  sent to the operator.

## Out of Scope

- **Paper.** The pictures are about 221 dots per inch at this size. A printed
  copy needs larger pictures and a printer's page setup, and costs money.
- **Letters outside Western European alphabets.** The workbook's fonts leave
  out letters such as "ł" and "ž". Kennedi's and Leo's books don't need them.
  Fuller fonts are needed before books are made for other families.
- A web reader, narration, emailing the book, and the nightly broadcast.
- New cover art, and pages for screen readers.

## Cold Diff Audit

Read against `origin/main` (ab87757) on 2026-12-23.

### Gaps

- change without contract trace: none.
- contract requirement not delivered: none.
- protected surface touched: none. No story, profile, sheet, prompt, template or
  setting has a changed line.
- Noted: "inside this repository" means any folder under a copy of it that has
  `storybook/tools/story-recipe.py`. An old checkout from before that file
  existed isn't recognised.
- Noted: a computer that loses power in the instant the file is saved can leave
  an empty file with the book's name.

### Change By Change Reconstruction

`storybook/tools/story-recipe.py`:

- `:201` the page's size, margins, colours and type. `:206` the fonts come from
  beside the tool, so a private storybook needs no copy.
- `:2024` `reportlab` is the only place ReportLab is loaded.
- `:2038` to `:2056` find letters the font lacks, break lines, and choose the
  one size for the book.
- `:2069` `book_pdf` lays the pages out and returns the file's bytes. The
  pictures' own notes are dropped.
- `:2115` `book_output` refuses a missing folder and this repository. `:2126`
  `write_new` takes the name first, so it can't replace a file, and cleans up if
  the write fails.
- `:2142` `make-book` checks and reads the pages under the art lock and compares
  each picture's bytes with its lock's record before using them.
- `:2308` `book_lock_problems` is the check that was inside
  `child_and_book_problems`, moved so that `make-book` uses it too.

`storybook/fonts/`: the workbook's two fonts at one weight each, and the OFL.

`.github/workflows/storybook-quality.yml`: installs ReportLab and Poppler.

`storybook/tools/test-story-recipe.py`: four new cases and their helpers. `run`
can set environment variables, and the test copy includes the fonts.

### Contract Traceability

- Every changed file is named under Correct Fix Must Touch.

### Evidence

- Fail-first: on the old tool the new cases fail or crash.
- 910 of 910 checks pass. The 849 older ones also pass with ReportLab missing.
- `selftest` prints the same on the old and new tool in the private edition,
  with 0 problems and four locked pages.
- Mutation: 30 of 30 changes to the new rules were caught. The first round
  missed three. Two were a second "exists already" check that repeated
  `write_new`'s, now removed. One was a weak test of a link into the
  repository, now fixed.
- The real book was made twice with the same bytes, and all five of its pages
  were looked at. It is private and not in this repository.

## Contract Amendments

### Amendment 1: Ask to Open Full Screen

**Status: ACCEPTED by the operator, 2026-12-23 ("yes, add it to all new
books").** The operator, on tablets: "Let's keep it scrollable instead. Can we at least make
the pdf full screen when it's open?"

**Behaviour.** Every book `make-book` writes carries four opening requests:

- open full screen;
- outside full screen, show the pages as one scrolling column;
- fit the window to the page;
- on leaving full screen, show no side panel.

**These are requests, and the reading app decides.** Many tablet apps may
ignore them, and an app that grants full screen may turn pages one at a time
instead of scrolling. The book must read the same where they are ignored.

**Must not change:** the pages, words, pictures, fonts, page size, failure
cases, and same inputs, same bytes. Books already made stay as they are.

**Correct fix must touch:** `book_pdf` in `story-recipe.py`, `case_make_book` in
its tests, and this contract.

**Settling evidence**

- Fail-first: the new check fails on the tool as it is.
- The four requests are read back from a made book, and removing any one of
  them fails the tests.
- Every page of Kennedi's book draws the same pixels with and without them.
- Full suite, `selftest` and the contract check.
- What a real iPad, Android or Amazon tablet does is not something these tests
  can show. The operator has a test copy to try.

**Concurrency:** no change. **Out of scope:** a swipe book, and putting books
online.

**Cold diff audit,** read against `origin/main` (b0f9feb) on 2026-12-23.

- Gaps: none. Only the four requests in `book_pdf` and one check in
  `case_make_book` change.
- Fail-first: the new check failed for both books on the tool as it was.
- 912 of 912 checks pass, and `selftest` finds 0 problems.
- Removing any one of the four requests fails the tests: 4 of 4 caught.
- Kennedi's book, made with and without them, draws the same pixels and holds
  the same words. Made twice, it is the same bytes. A strict PDF reader (pypdf)
  reads all four back.
- The operator's first test copy had a badly written scrolling request, which
  came from the throwaway code. It was replaced with a book made by the tool.
- Not shown here: what any real tablet does.

### Amendment 2: A Cover With Its Own Picture

**Status: ACCEPTED by the operator, 2026-12-28 ("Yes").** The operator approved the idea of a separate front cover
on 2026-12-27: the child in front, a grown-up on each side looking at the child, and two
welcoming homes behind them. The finished picture still needs the operator's own yes.

**Root cause.** `make-book` can only put an inside page's picture on the cover. A story has
no place to say what its cover shows, so a cover picture can't be drawn from the approved
sheets, checked or locked the way a page is.

**Behaviour**

- A personal or family story may have one `cover`, written as a page is: `cast`, `place`,
  `time` and `scene`, and `parts` when one drawing can't show everybody. In a family story
  it may be a people-free picture by name instead, as a page may. It passes every check a
  page passes. It has no paragraph, isn't one of the story's pages, and doesn't
  count towards how many pages a story has or who must be on them.
- `book-page` and `lock-book-page` take the word `cover` where a page's number goes. The
  cover is drawn from the same approved sheets, and locked with the same record, as
  `cover.png` beside the pages. A family's `page_looks` may have words for `cover` too.
- `make-book` without `--cover` uses the story's own locked cover. The title stays above
  the picture, where it is today, and the picture is whole and uncropped, with no words
  drawn in it. The cover's picture is used once, and the inside pages follow, the first
  page first.
- `make-book --cover <number>` works as it does today, on every story. If the story has a
  cover of its own, the command also says that page's picture was used instead.
- `selftest`, `book-ready` and `side-by-side` count the cover with the pages.

**Failure cases.** Each stops with a plain reason and leaves no file behind:

- no `--cover`, and the story has no cover: it names both ways to give one;
- no `--cover`, and the story's cover isn't locked: it names the cover, and never uses an
  inside page instead;
- the locked cover fails its checks: its picture, its drawing, its words in the story or a
  sheet it is drawn from has changed, or it was locked for another story or child;
- `book-page` or `lock-book-page` with `cover`, for a story that has none, or whose cover is
  a people-free picture.

**Must not change**

- Every recipe made before, byte for byte, and every lock. Adding a cover to a story leaves
  its locked pages sound.
- Every book made with `--cover <number>`, byte for byte.
- The pages, words, fonts, page size, text size and opening requests of a book.
- Daily stories, and `compare-book-page` and `probe-book-scene`, which take page numbers.

**Correct fix must touch:** `story-recipe.py`, `test-story-recipe.py` and this contract. The
cover goes through the functions a page goes through. There is no second copy of a check.

**Concurrency:** no change. The cover is read once with the pages, under the art lock, and
the bytes checked are the bytes printed.

**Settling evidence**

- Fail-first, then both sides of each rule: a story with a cover and without, a cover that
  is locked, missing and changed, one drawing and parts, and `--cover` given and not.
- The cover and page 1 are never mistaken for each other: either one's files or recipe in
  the other's place is refused.
- Every recipe, old and new tool, the same bytes. A book with `--cover <number>`, old and
  new tool, the same bytes.
- A made-up 24-page book with its own cover, read back: 25 pages, 25 different pictures,
  the title only on the first. It is also compared with a layout that was written
  separately from this tool, before this change. The same book made twice is the same
  bytes.
- Replacing a locked cover, stopped after every one of its writes, leaves the old lock or
  the new one.
- Mutation: each new check removed in turn is caught. Full suite, `selftest` and the
  contract check.

**Out of scope:** drawing the cover, which needs the operator's yes first; a picture that
fills the whole cover with the title over it; a back cover, a spine and paper.

**Cold diff audit,** read against `origin/main` (c750de8) on 2026-12-28.

- change without contract trace: none. Every place that went through a story's pages by
  number now goes through `book_pages`, `story_page` or `has_page`, except the daily
  stories' and the two trial commands', which the contract leaves out.
- contract requirement not delivered: none. No real cover is drawn, as the contract says.
- protected surface touched: none. The tool on main and this one build the same bytes for
  651 recipes. Both finished books in the private folder, made with a page's number, are the
  same bytes from both tools, and `selftest` finds 0 problems there.
- Noted: in the independent layout test the cover and the pages were people-free pictures,
  because its made-up cards have no recipes. Locked covers are tested by the cases here.
- Noted: `--cover <number>` still stops if the story's own cover is locked and damaged, as
  it does for any damaged lock in that book.

Where it is, in `storybook/tools/story-recipe.py`: `book_pages` lists what a book draws, and
`page_stem` and `page_name` name it; `page_number` refuses a cover a story doesn't have;
`cmd_make_book` chooses the front, and `book_pdf` prints it.

Evidence: 99 cases, 1,935 checks, all passing. On the tool on main the new cases pass 4 of
the 42 checks they reach. 41 single changes to the new code, all caught; three got through at
first, where two checks were too weak and one was in another case, and the two are sharper
now. A touched-up cover put over a plain one was stopped after every one of its 25 writes: the
lock was always the old one or the new one, and running the command again finished the job.
A made-up 24-page book with its own cover passed the independent layout test: 25 pages, 25
different pictures, all 24 inside pages in place. Made twice, it is the same bytes. On a
throwaway copy of the private folder, giving a finished book's story a cover left all of its
locks sound, and `make-book` said only the cover was missing.

### Amendment 3: A Title Breaks After Its Comma

**Status: ACCEPTED by the operator, 2026-12-30 ("Yes, I accept").** The operator had asked for the result on one finished
book, from a trial copy: the first line ends at the comma. That book was made with a private script until this was built.

**Root cause.** `broken_lines` fills each line with as many words as fit. A title like "Two Homes, One {name}" comes
out as "Two Homes, One" and then the name alone, so the line ends in the middle of a phrase.

**Behaviour**

- A title that has exactly one comma, with words on both sides of it, and doesn't fit on one line at the largest size,
  is set on two lines. The first line ends with the comma. Lines break only between words, so a comma inside one, as in
  "1,000", isn't one to break at.
- It is set at the largest size at which both lines fit the page's width and the band. A long name can make the title
  smaller; it never breaks the second line.
- If no size fits it on two lines, the title is set as it is today.
- The PDF's own title and the story's words don't change.

At today's largest size, 44:

| Name | Today | With this rule |
|---|---|---|
| Lily, Mateo, Christopher, Maximiliana | 44 | 44 |
| Mary-Elizabeth | 44 | 41 |
| Maria Guadalupe, Anna-Magdalena | 44 | 37 |
| Wolfgang-Maximilian | 37 | 31 |

**Must not change**

- Every title with no comma, with two or more, or that fits on one line: the same book, byte for byte.
- The words under the pictures, their size and their line breaks, commas included.
- Every recipe and every lock, and every stop `make-book` makes today.

**Correct fix must touch:** `set_words`' caller for the title in `story-recipe.py`, `test-story-recipe.py` and this
contract. `broken_lines` stays as it is, because the words under the pictures use it too.

**Failure cases:** none new. A title that can't be set still stops with today's reason, and leaves no file behind.

**Concurrency:** no change. The title is laid out from words already read under the art lock.

**Settling evidence**

- Fail-first, then both sides of each rule: one comma, none and two; a comma at the start, at the end or
  inside a number; a title that just
  fits on one line and one that just doesn't; a second line that just fits at a size and one that just doesn't; a name
  too long for any size.
- The four titles in this repository make the same bytes with the old tool and the new one.
- A paragraph with one comma under a picture breaks where it does today.
- The private book made by the script and by the new `make-book` are the same bytes.
- Mutation: each new condition removed in turn is caught. Full suite, `selftest` and the contract check.

**Out of scope:** choosing a break in a title without a comma, and the size or place of the title.

**Cold diff audit,** read against `origin/main` (fbe9267) on 2026-12-30.

- change without contract trace: none. `set_title` is new, and `book_pdf` calls it for the title instead of `set_words`.
- contract requirement not delivered: none.
- protected surface touched: none. `broken_lines` and `set_words` are unchanged, and the words under the pictures still
  go through them.
- Noted: a comma with no space after it isn't between words, so a title with one is set as before.

Evidence: 100 cases, 1,958 checks, all passing. On the tool on main the new case fails at the cover's first line. 23
single changes to the new code, all caught; four got through at first, and the tests for the exact width, a comma inside
a word and a paragraph with one comma are sharper now. On the operator's private folder, `selftest` finds 0 problems, the
new `make-book` makes the same bytes as the private script, and a book whose title has no comma is the same bytes from
the old tool and the new one.
