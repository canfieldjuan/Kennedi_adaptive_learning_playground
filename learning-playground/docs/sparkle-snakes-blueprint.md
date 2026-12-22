# Sparkle Snakes

## The round Kennedi wants

Design target for [arcade play](contracts/arcade-play.contract.md).
The current game lives in `public/sparkle-snakes/index.html`. This describes
the next version, leaving Hungry Worm's exploration rules intact.

**Choose a snake → hunt and grow → face the dragon → replay or leave.**

### Pick a look

Show the actual moving snake in the picker. Expand beyond color swaps with
distinct markings, scale textures and head details. A skin changes appearance
only. Keep her choice recognizable as the body grows, takes damage and faces
the boss. Show her snake in the result even if the boss swallowed it. Keep
the exact look available on return, without having to win it back.

### Find someone to chase

Keep a steady mix of smaller prey and bigger rivals near the moving camera.
Give her a catchable target early and replenish the area as she travels.
A larger hunter can approach from the edge with a distinct silhouette and
warning pose. Leave room to steer away. Replenishing the arena must never
place an attacker on top of her.

Judge density by what she can see and reach. Sample time to first edible
rival and gaps between encounters across different starts, routes, screen
sizes and zoom levels. Watch for long empty stretches and unavoidable hits.
Set the population and pursuit pace from those playtests.

### Bite, escape and grow back

Food and successful bites grow a snake in both length and thickness.
Track its earned strength separately from its remaining body. A body bite
takes length without lowering the victim's level or earned round points.
Show the live round score as the level above every swimming head. Kennedi's
is gold. Smaller levels are green and edible, matching levels show an equal
sign and higher levels show a red warning with an exclamation mark. The
same comparison controls eating. A recovering rival can still be dangerous.

| Contact | What happens |
| --- | --- |
| Bite anywhere on a weaker snake's body, including the middle or tail | Eat a portion at the contact. Credit the bite once. The snake with its head intact keeps moving and keeps its level. |
| Eat a weaker snake's head | The snake stops steering and hunting. Its label disappears. The body becomes a stationary trail of edible pieces in its own colors. |
| Meet an equally strong rival in the arena | Glance apart without either snake eating the other. |
| A stronger snake takes a bite | A body bite shortens the player's snake. The prototype leaves a short, steerable snake after a head hit. The final consequence is a playtest question below. |

A surviving snake regrows faster **as it eats** until it recovers its former
length. Then normal growth resumes. Recovery restores missing body without
a bonus to level or score. Repeated bites must not compound the recovery
rate. A bite pays for the part consumed only once. Chasing a moving tail
lets the player reach and eat successive portions without turning away.
Breaking off the chase leaves the rival free to escape. A head-first pass
can collect the entire trail in order.

### Beat the dragon

Show round progress against **1,800 points** from the start, with a visual
target she can understand without reading. Make hunting rewarding enough
that the goal is reachable in ordinary play. Measure that on her tablet.

When the round clock reaches zero, take the final displayed points once.
Stop arena movement, eating, spawning and scoring. Replace the arena with
a separate battle scene. Her chosen snake and an original dragon-headed
boss charge straight at each other automatically. No steering, extra tap
or further pickups can change the outcome.

| Frozen points | Result |
| --- | --- |
| 1,799 or fewer | The dragon swallows her snake. |
| 1,800 exactly | Her snake wins the tie and swallows the dragon. |
| 1,801 or more | Her snake swallows the dragon. |

Let the impact and the survivor tell the story. Keep the result playful
and offer Replay and Home. In reduced motion, show the same matchup and
winner with a brief pose change. A parent break takes priority even if the
clock expires on that frame.

## Details to settle in playtesting

- **Middle bite.** Try closing the gap behind a single bite. Check whether
  Kennedi expects the part behind the bite to detach and remain edible.
- **Player head loss.** Try ending the attempt on a decisive head bite.
  Check whether she prefers a quick return to the same round so she still
  reaches the showdown.
- **Scoring.** Tune food, bites and recovery together. Keep
  the boss threshold fixed for this encounter. Check that the visible
  strength, bite eligibility and boss comparison are easy to predict.

## Checks before calling it playable

- Show an opening hunt and a later hunt with a large player on a tablet.
  A smaller rival can escape, feed, recover and be caught again.
- Probe head, middle and tail hits on both sides of the size advantage,
  including ties, repeated contact, separation and a fresh bite. Verify
  faster recovery ends at the prior length.
- Test all three score boundaries above. Count a pickup completed before
  expiry once. Ignore one at or after expiry. Check pauses, leaving during
  the clash, a simultaneous parent break and replay without stale callbacks.
- Confirm the chosen look through victory, defeat and local revisit. Compare
  earned items and learning records before and after. Check without sound
  and with reduced motion.
- Keep the Playground page and its standalone source in sync under the
  [shared session rules](work-contracts/session-limit-every-game.md).
