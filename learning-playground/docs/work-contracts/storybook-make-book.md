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
