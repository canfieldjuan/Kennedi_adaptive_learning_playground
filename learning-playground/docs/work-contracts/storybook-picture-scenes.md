# Storybook: Scenes That Point at the Pictures

**Status: ACCEPTED by the operator, 2026-12-23 ("Yes to one"), pages 3 and 4
together.** The rule for `probe-book-scene` under Failure Cases was added with
the acceptance, before any code.
Branch `storybook/picture-scenes`.

## Before Code

### Root Cause

- Page 3 of `meeting-pippa` has two girls and Pippa. The picture model often
  mixes them up: it swaps clothes, draws one girl twice or adds a mouse.
- `page_prompt` (`storybook/tools/story-recipe.py`) says once who is in which
  picture, then tells the scene by name. The model has to carry the names
  across, and does it badly when two of the cast are girls.
- `probe-book-scene` (`storybook-actor-binding.md`) already draws a scene that
  names the pictures directly. It is a test command: its pages can't be locked,
  so they can't go in a book.
- Page 3 also asks for moss "fine as silver silk". The model draws glowing
  white threads.
- Page 4 says Pippa is "asleep tucked in close", and the model mostly draws her
  awake. This one is only wording: it needs no picture slots.

### Evidence So Far

The reshaped sheets, the default page style (`v2`, `v1` settings), judged by
eye. The pictures are private.

| Page 3 wording | Seed 61 | Seed 72 | Seed 83 | Seed 94 |
|---|---|---|---|---|
| as it is now | Kennedi twice, no Maya | Maya's boots brown, a second mouse | not drawn | not drawn |
| pictures named | right girls and jobs; peach ribbons; threads | right girls, jobs and clothes; threads | not drawn | not drawn |
| pictures named, plain moss | Maya in Kennedi's shirt and socks | not drawn | right girls, jobs and clothes; smoother style | right girls, jobs and clothes; badge star smudged, small glow at her fingers |

- Naming the pictures: the right cast in 5 of 5, no big clothing mistake in 4
  of 5. As it is now: 0 of 2.
- Plain moss wording: no threads in 3 of 3.
- **This makes a good page likely, not certain.** The operator still picks from
  four tries. October's tests of another scene, two girls walking in line,
  weren't fixed by this wording, so issue 165 stays open.

| Page 4 wording | Seed 61 | Seed 72 | Seed 83 | Seed 94 |
|---|---|---|---|---|
| as it is now | asleep; no cap, no shoes | Pippa awake | Pippa awake | Pippa awake |
| names, both "eyes gently closed" | asleep; no cap, no shoes | asleep; cap and shoes right | asleep; cap and shoes right | asleep; no cap, no shoes |
| pictures named, same words | asleep; cap and shoes right; smoother style | asleep; no cap | one eye open, Pippa too big | asleep; cap and shoes right |

- The names wording: Pippa asleep in 4 of 4, everything right in 2 of 4. Her
  badge is hidden by the pose or missing in both of those. Naming the pictures
  was no better, so page 4 keeps names.

### Correct Fix Must Touch

- `storybook/tools/story-recipe.py`: the slots a scene may use, their checks,
  and filling them.
- `storybook/tools/test-story-recipe.py`: the cases below. The actor-scene case
  reads page 3 from the real story, so it gets its own copy of today's scene.
- `storybook/personal-stories/meeting-pippa.json`: the `scene` of
  pages 3 and 4 only.
- This contract.

### Must Not Change

- **Every other prompt.** A scene with no picture slot gives the same prompt,
  recipe and graph as now, byte for byte.
- **The story children hear.** `text` and its hash stay as they are. `scene` is
  the instruction to the picture model and is never printed.
- Templates, render settings, models, seeds, sheets, locks and the daily
  stories. `probe-book-scene` keeps working as it does on a scene told by name.
- Kennedi's pictures and pages stay out of this public repository.

## Behaviour

- A personal story's `scene` may use `{picture1}`, `{picture2}` and
  `{picture3}`: the page's cast, in order. Each becomes, for example, "girl
  from picture 1" or "dormouse from picture 2". The author writes the words
  around it, as in "the tiny {picture2}".
- **A scene uses pictures or names, never both.** With any picture slot, the
  scene must use the slot of everybody in the cast, and can't use a child slot
  such as `{name}` or name a friend or canon character.
- Drafts, locks, `book-ready` and `selftest` need nothing new. The recipe
  already records the page as written and rebuilds the prompt from it.

**Page 3's new scene (part of what you accept):**

> the {picture1} kneels at a mossy rock, gently touching a patch of soft, pale
> silvery-green moss, with the tiny {picture2} sitting on the rock beside the
> {picture1} and the {picture3} standing nearby holding her small lantern

**Page 4's new scene (also part of what you accept):**

> {name} sleeps curled up on soft moss, with tiny Pippa curled up fast asleep
> close beside {object}, both with their eyes gently closed

## Failure Cases

`selftest` and every command that reads the story refuse, naming the page and
the reason:

- a slot past the end of the cast, such as `{picture3}` with a cast of two;
- a cast member whose slot is never used;
- picture slots mixed with child slots or with a cast or roster name;
- `{picture0}`, `{picture4}`, `{picture}`, or a slot with an index, conversion
  or format;
- a picture slot in a place, title, text, season or daily story.

`probe-book-scene` refuses a scene that has picture slots: there are no names
in it to bind, and `book-page` already draws it.

**Concurrency:** none added. Drawing and locking keep the art lock they use now.

## Settling Evidence

- Fail-first: the new cases fail on the tool as it is.
- Both sides of each rule above, for casts of one, two and three, a boy and a
  girl, and a friend and an animal.
- For every page of every story, old and new tools build the same manifest,
  except pages 3 and 4 of `meeting-pippa`.
- Page 3's new prompt equals the tested one, and its seed 94 draws the same
  pixels as the test picture. The same for page 4 and its seed 83.
- Mutation: each new check removed in turn is caught.
- Full suite, `selftest`, and the contract check.
- Four tries each of pages 3 and 4 in the private edition, for the operator to
  pick from.

## Out of Scope

- Rewording the other stories. Each gets its own test pages first.
- A guide picture for scenes this wording can't fix.
- Putting the pages together as a book.
