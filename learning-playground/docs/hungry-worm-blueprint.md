# Hungry Worm gameplay blueprint

Revision 1 · Design for the next playable slices

## What Kennedi does

Help Pip grow into a giant by steering through a colorful meadow and finding food. At first, she can eat fruit and glowing dots. As Pip grows thicker and longer, bugs and then smaller worms become food. A worm she steered around earlier can become a snack later.

The current [arena preview contract](work-contracts/hungry-worm.md) records the playable starting point. It already has the scrolling meadow, the touch joystick and keyboard steering, the slower pace from the tablet playtest, visible growth, and a recoverable bonk. The blueprint defines the next behavior to build. Motion after release, tiered prey, rivals that grow, and growth-based camera zoom are design targets.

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
| Edible fruit, bug, or worm | A quick nibble and visible growth | Remove that prey once and grant its growth points once |
| A higher-tier worm’s head or body | A red halo and grumpy face before contact, then a short bonk and soft boing | Tuck one tail segment temporarily and leave steering available |
| An equal-tier worm head-on | A gentle bounce | Separate the heads without shrinking either worm |
| A lower-tier worm Pip hasn’t unlocked | A neutral cue and a gentle nudge | Keep both worms in play |
| The edge of the meadow | Pip follows the bank or holds at the edge | Keep Pip visible and let the player turn away |

**No punishment, yes consequences.** A bonk tucks one segment at most. Pip stretches back out after less than a second clear of contact, through ordinary play. It preserves growth points, tier and already collected food. Sound follows the Playground setting. The cue also works with sound off or reduced motion. A single encounter gives one reaction. Continuous overlap and repeated bonks never stack a shrink.

Use shape and expression as well as color. An edible worm looks inviting, neutral worms look calm, and higher-tier worms look distinctly grumpy. The same encounter rule drives the visible cue and contact outcome. If a rival grows during an encounter, its current contact keeps the rule it started with. After separation, the updated cue applies before a new encounter.

Process swept contacts in travel order so fast motion cannot skip a body or claim two rewards for the same prey. A hazard wins an exact tie with an edible contact. Equal-tier side contact should glide or glance without growth loss.

## Meadow and camera

Use a roomy bounded meadow. Moving rivals take leisurely paths and graze on food, using the same tier thresholds as Pip. Replace prey and add rivals outside the current view. Use a varied mix of feeders and hazards, with enough early food around the start for Kennedi to learn steering before she meets a big worm.

The camera follows Pip and eases outward as Pip grows, keeping the body legible while revealing more of the meadow. Steering and collisions stay in world coordinates. Avoid screen shake and sudden zoom changes. Under reduced motion, keep the follow view stable at the current tier framing and use a gentle change between tiers.

Keep the arena on one screen. Give the child one action, steering. A small growth cue can announce a new tier. Keep Home and Pause easy to find. The visual direction is colorful original worms on a textured meadow, with room around each encounter. The game stays ad-free and single-player. Shops, currencies, usernames, leaderboards, unlock tracks and saved progression sit outside this blueprint. All growth is within the current run.

## Build slices

| Slice | Playable result | What must be observable before moving on |
| --- | --- | --- |
| 1 · First prey unlocks | On the current arena and steering, grow from Tiny to Small to Medium. Introduce bugs and the first edible worm. Keep the quick bonk. | On the tablet, Kennedi can see width and length change, recognize a bug as food at Small, and recognize and eat a formerly neutral tiny worm at Medium. Model checks cover one pickup per prey, threshold crossings, and bonk recovery with growth intact. |
| 2 · Steering and camera | Add continuous forward steering and smooth growth zoom through the first three tiers. | Kennedi can start, steer, pause and steer away after a bonk. The head and nearby hazards remain readable in portrait and landscape. Check mouse, touch and keyboard, including release, pause, resume and a backgrounded tab. |
| 3 · Full meadow | Add Large and Giant, growing rivals, and replenishing food. | Reach Giant through normal play. A rival's changed tier updates its cue, eligible prey remains available, and equal-tier head-on contact releases both worms without taking growth. |

Start with Slice 1 when authorized. Each slice gets its own work contract and a fresh tablet preview for the player-facing check. Record the playable outcome and any tunings that were needed before changing later slices.
