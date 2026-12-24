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
