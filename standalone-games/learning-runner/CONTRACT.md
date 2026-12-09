# Learning Runner: behavioral contract (v2, for a 4-year-old)

Accepted by Juan 2026-12-08 ("yes"). Voice chosen by Juan: Orpheus "Mia" (orpheus-3b-ft,
Apache-2.0), rendered on this PC ahead of time.
Amended 2026-12-08: prompt wording for amounts and letters now matches the Mia samples Juan
approved ("Mia works for me"): "Find three dots!", "Find the letter K!". Only the wording changed.

Player: Kennedi, 4. She can't read yet. She plays on a tablet (touch) and sometimes a computer.
v1 (accepted 2026-12-08, commit c246d9d) was pitched far too old: steering, counting small dots,
reading, adding and spelling all at once, with walls that only got big at the last second.
v2 keeps the look Juan liked (glowing 3-lane runner seen from behind) and changes what she does.
House rules: `.qwen/skills/kid-game-design` (never game over; consequences, not punishment).

## Observable behavior
1. **Start.** A big Play button; a tap anywhere starts. The first tap also unlocks sound.
2. **Running.** The runner runs on her own down 3 lanes. Stars sit in the lanes; she steers to
   collect them. Now and then a star floats high and a jump grabs it. Steering and jumping are
   only ever for fun and stars.
3. **Controls.** Tap left or right of the runner, swipe, the arrow keys, or three on-screen buttons
   (Left, Right, Jump/Go), each at least 80x80 CSS px. No slide; no other controls.
4. **Question stop, about every 15 s of running.**
   - The runner slows and stops, jogging in place. Three big walls stand right in front of her.
     Each wall is at least 28% of the screen width and 30% of its height, and all three are fully
     on screen on phone, tablet (portrait and landscape) and desktop sizes.
   - The voice says the prompt ("Find the cat!"). A card at the top shows the same target.
   - Nothing moves toward her and nothing ends while she thinks. There is no timer.
5. **Choosing.** She taps a wall (the whole wall is the target), or moves with Left/Right and
   presses Up/Space/Go. The runner runs into that wall.
6. **Right wall.** It bursts into sparkles, a cheer plays, the voice praises her ("Yes! The
   cat!"), she gets a star, and running resumes.
7. **Wrong wall (the consequence: try again, nothing lost).** A soft boing; the runner bounces
   back in front of the walls; that wall dims and can't be picked again. The voice names what she
   picked and repeats the prompt ("That's the dog. Find the cat!").
8. **Help when she waits.** After 8 s with no choice the voice repeats the prompt. After 16 s
   the right wall glows softly. Repeats continue every 12 s after that.
9. **What she's asked (the ladder).** Every 5 right answers: a celebration and the next kind of
   question. Earlier kinds stay mixed in afterwards.
   1. Pictures: "Find the cat!" (three different emoji pictures).
   2. Colors: "Find red!" (each wall is one solid color; red, blue, yellow, green, orange,
      purple, pink).
   3. Shapes: "Find the circle!" (circle, square, triangle, star, heart).
   4. Amounts 1-3: "Find three dots!" (walls show big dots in dice patterns; card shows the
      numeral).
   5. Letters of her name: "Find the letter K! K, like Kennedi!" (K, E, N, D, I; uppercase).
   6. Amounts 1-5, dice patterns.
   7. Numbers 1-5: walls show the numerals.
10. **Obstacles.** From step 3, a few soft blocks, each in ONE lane only, that she can steer
    around or jump. Bumping one: a wobble, a boing, a 1 s slowdown. Nothing is lost. None during
    or just before a question stop.
11. **Voice.** Every prompt, praise and correction is spoken, from voice clips recorded ahead of
    time in the chosen voice (Mia) and built into the game file, so it speaks on any device, including ones with no
    built-in voices. Device speech is only a fallback for a missing clip. A speaker button mutes
    it (for grown-ups); voice is on by default.
12. **Screen.** A star counter, a row of 5 progress stars and the speaker button. No ads, links,
    popups or data collection. Nothing leaves the page.

## Invariants
- No game over, no lives, no timer that ends or rushes anything.
- Stars never go down. A wrong answer or a bump costs nothing but the try-again.
- Every question has exactly one right wall and three distinct choices that look clearly
  different (no two near-identical colors, shapes or letters on the same stop).
- The right wall is never in the same lane 3 times in a row.
- A question stop never starts with an obstacle near her.
- Nothing flashes faster than 3 times per second.
- Every line the game can say has a built-in clip.
- One self-contained `index.html`, no external files.

## Failure cases
- Sound locked until a gesture: the Play tap unlocks it; until then everything is visual.
- Device speech missing: built-in clips still speak.
- Tab hidden: the game pauses; coming back doesn't skip time.
- Resize or rotation, including mid-question: walls, card and buttons re-fit and stay tappable.
- A tap during the bounce-back or the burst: ignored until the walls are ready again.

## Concurrency model
Single thread. requestAnimationFrame drives a fixed-step update (1/60 s, max 5 steps per frame)
and one draw. Audio clips play fire-and-forget; a new prompt stops the previous clip, so lines
never talk over each other. Praise or correction finishes before the repeat-prompt timer starts.

## Settling evidence
- playtest.py PASS (desktop + phone), screenshots inspected.
- Probes through `window.__game` with `?seed=`:
  - generator: 500 questions per ladder step; one right answer, distinct and clearly different
    choices, lane rule holds, ladder order follows right-answer counts.
  - stop and wait: no input for 60 s at a stop; runner holds, nothing lost, repeats at 8 s and
    every 12 s after, hint glow from 16 s.
  - tap on each wall at phone, tablet portrait, tablet landscape and desktop sizes picks that
    wall; wall size at least 28% x 30% of the screen at each.
  - wrong pick: bounce, dimmed wall can't be re-picked, stars unchanged, correction spoken, right
    pick still works.
  - every spoken line has a clip; the game speaks with device voices removed.
  - running: stars collectable by steering; obstacles only one lane, never near a stop; a bump
    costs nothing.
- Screenshots of each question kind at tablet size, checked by eye.
