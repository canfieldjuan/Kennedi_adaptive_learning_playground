# Hungry Worm gameplay blueprint

Revision 2 · Tablet playtest follow-ups

## What Kennedi does

Help Pip grow into a giant by steering through a colorful meadow and finding food. At first, she can eat fruit and glowing dots. As Pip grows thicker and longer, bugs and then smaller worms become food. A worm she steered around earlier can become a snack later.

The [arena preview contract](work-contracts/hungry-worm.md) records the starting point. The tablet previews added continuous steering, pause, camera zoom, and the five-tier [Full Meadow](work-contracts/hungry-worm-full-meadow.md). Kennedi's playtest sets the follow-up goals below.

## Steering and body

- Pip starts moving on the first steering input. While play is active, Pip moves forward and turns toward the mouse cursor or touch direction. Keep the floating joystick on touch screens and arrow keys and WASD for keyboard play. Releasing the control keeps the last heading. A Pause control and leaving the game stop the arena immediately. Coming back from a hidden tab waits for the player to resume.
- Start with the tablet-approved pace. A larger Pip turns a little wider while remaining easy to steer away from a rival. Tune turning and zoom against real touch play.
- Pip has one head and a smoothly trailing chain. Each eaten item adds to one in-run `growthPoints` total. Small changes between milestones make each snack visible. A tier milestone gives Pip a clearly thicker body, more length, and newly edible prey.
- The arena owns the geometry used for rendering, food pickup, movement and contact. The camera affects the view alone. Keep the head easy to find and the next obstacle visible in portrait and landscape.

## Five growth tiers

| Tier | What Pip looks like | What Pip can eat | Higher-tier hazards |
| --- | --- | --- | --- |
| 1 · Tiny | A slim, short body | Fruit and glowing dots | Tiers 2 to 5 |
| 2 · Small | An obvious increase in thickness and length | Fruit, dots, and little bugs | Tiers 3 to 5 |
| 3 · Medium | A broader body with wider turns | Earlier food and Tier 1 worms | Tiers 4 and 5 |
| 4 · Large | A heavy body that fills more of the meadow view | Earlier food and Tier 1 and 2 worms | Tier 5 |
| 5 · Giant | A broad, unmistakably giant silhouette | Earlier food and every strictly lower-tier worm | — |

The table governs prey unlocks. A smaller worm outside Pip's current prey list is a neutral encounter. This keeps bugs meaningful at Tier 2 and makes the first edible worm a discovery at Tier 3. At Tier 5, equal-tier worms stay equals regardless of fractional mass or length.

Put all tier thresholds and prey values in one tuning table. They are playtest values. Each tier must have enough accessible food to reach the next one, including when local rivals eat nearby snacks. The player can keep exploring at Giant or leave through the Playground link.

## Encounters and consequences

| Pip’s head contacts | What Kennedi sees | What the game does |
| --- | --- | --- |
| Edible fruit or bug | A quick nibble and visible growth | Remove the item once and grant its growth points once |
| Edible worm, tail first | The target keeps moving as Pip bites pieces off its tail | Remove one segment per bite until the target is gone |
| Edible worm, head first | The first bite stops the target and its remaining body stays visible | Let Pip eat the remaining segments in place |
| A higher-tier worm’s head or body | A red halo and grumpy face before contact, then a short bonk and soft boing | Tuck one tail segment temporarily and leave steering available |
| An equal-tier worm head-on | A gentle bounce | Separate the heads without shrinking either worm |
| A lower-tier worm Pip hasn’t unlocked | A neutral cue and a gentle nudge | Keep both worms in play |

**No punishment, yes consequences.** A bonk tucks one segment at most. Pip stretches back out after less than a second clear of contact, through ordinary play. It preserves growth points, tier and already collected food. Sound follows the Playground setting. The cue also works with sound off or reduced motion. A single encounter gives one reaction. Continuous overlap and repeated bonks never stack a shrink.

Use shape and expression as well as color. An edible worm looks inviting, neutral worms look calm, and higher-tier worms look distinctly grumpy. The same encounter rule drives the visible cue and contact outcome. If a rival grows during an encounter, its current contact keeps the rule it started with. After separation, the updated cue applies before a new encounter.

Process swept contacts in travel order so fast motion cannot skip a body or claim two rewards for the same prey. A hazard wins an exact tie with an edible contact. Equal-tier side contact should glide or glance without growth loss. After a worm bite, any blocking contact farther along that movement still applies in the same step. A swimming rival keeps its current contact relation while Pip overlaps its surviving body.

## Meadow and camera

Let the meadow continue as Pip explores. New neighboring areas should come into view seamlessly, including when Pip crosses the limits of the current preview. Moving rivals graze on food and use the same tier thresholds as Pip. Keep a rival's identity as Pip outgrows it, so the worm she saw earlier can become edible. Replenish food and rivals outside the current view, and give Kennedi space around the start to learn steering.

The camera follows Pip and eases outward as her size increases, including after she reaches Giant. Keep her head legible and leave enough visible ground ahead to steer and turn. Steering and collisions stay in world coordinates. Avoid screen shake and sudden zoom changes. Under reduced motion, keep the follow view stable at the current tier framing and use a gentle change between tiers.

Keep the arena on one screen. Give the child one action, steering. A small growth cue can announce a new tier. Keep Home and Pause easy to find. The visual direction is colorful original worms on a textured meadow, with room around each encounter. The game stays ad-free and single-player. Shops, currencies, usernames, leaderboards, unlock tracks and saved progression sit outside this blueprint. All growth is within the current run.

## Round countdown and bosses

The countdown runs during active play. When it reaches zero, a boss appears in the current meadow. Pip keeps her size, growth, and position. Kennedi can continue to explore and grow until she chooses to take on the boss. Beating the boss starts the next round's countdown in the same world.

Introduce larger rivals and keep active pursuit occasional and brief. The existing recoverable bonk rule applies. Test the timing and strength of pursuers on the tablet before increasing either. Tune the countdown length with the first boss preview.

## Initial build slices

| Slice | Playable result | What must be observable before moving on |
| --- | --- | --- |
| 1 · First prey unlocks | On the current arena and steering, grow from Tiny to Small to Medium. Introduce bugs and the first edible worm. Keep the quick bonk. | On the tablet, Kennedi can see width and length change, recognize a bug as food at Small, and recognize and eat a formerly neutral tiny worm at Medium. Model checks cover one pickup per prey, threshold crossings, and bonk recovery with growth intact. |
| 2 · Steering and camera | Add continuous forward steering and smooth growth zoom through the first three tiers. | Kennedi can start, steer, pause and steer away after a bonk. The head and nearby hazards remain readable in portrait and landscape. Check mouse, touch and keyboard, including release, pause, resume and a backgrounded tab. |
| 3 · Full meadow | Add Large and Giant, growing rivals, and replenishing food. | Reach Giant through normal play. A rival's changed tier updates its cue, eligible prey remains available, and equal-tier head-on contact releases both worms without taking growth. |

## Playtest follow-ups

| Slice | Playable result | What must be observable before moving on |
| --- | --- | --- |
| Open Meadow | Expand past the preview's walls and frame larger Pip across the developing meadow. | Kennedi can steer past a former edge in any direction. At Giant and beyond, the view still shows Pip's head, food, and room to turn. Crossing an area seam preserves growth and local rival identity. |
| Visible bites | Eligible rivals are eaten in pieces from the tail or head. | A tail-bitten rival keeps moving while it gets shorter. A head-bitten rival stops immediately and its body remains available to eat. Each bite is visible, and the final piece removes the rival. |
| Bigger rivals and gentle pursuit | Larger rivals are present and sometimes give a short chase. | Kennedi can spot a pursuer, steer clear, and recover after a bonk with her growth intact. |
| Boss rounds | The countdown brings out the first boss and then repeats after a win. | At zero, the current world and Pip's growth carry into the boss encounter. After a win, the next countdown starts in that same world. |

Each slice gets its own work contract and a fresh tablet preview for the player-facing check. Record the result before changing later slices.
