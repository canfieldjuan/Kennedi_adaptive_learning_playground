# Hungry Worm · roaming meadow · revision 4

## Before Code

### Root Cause

The first preview advances Pip square by square on a creek puzzle. The operator’s tablet reference calls for smoothly steering a colorful worm through an open playfield, eating scattered snacks and encountering moving worms. The current game also lacks the requested recoverable consequence.

### Correct Fix Must Touch

- Keep the home link and hash route. Replace the preview board, keyboard and touch controllers, and tests with an original top-down arcade meadow. Render a moving camera, a smoothly trailing segmented worm, edible berries and small worms, and visibly larger moving rivals. Support arrow keys, WASD, and a floating touch joystick.
- Give large worms a red outline and a grumpy face before contact. Make small worms bright, round and friendly. On contact with a large worm, hold Pip at the edge, immediately tuck one tail segment and play the existing soft boing when sound is enabled. Steering away restores that segment within a second of clear play, even if Pip never finds another snack. Repeated contact never stacks the loss. The child keeps every pickup and can steer away immediately. Use light, words and silhouette as cues as well as motion.
- Keep the playfield dominant. Show controls, a home link, and a quiet count of collected snacks. Use original artwork and characters, with the reference for movement, framing and color. Keep play local and free of advertising, leaderboards, accounts, and outside content.
- Test growth, snack distinctions, repeated contact, escape and regrowth, collision near boundaries, keyboard and actual touch steering, home entry, and reduced motion. Verify the TypeScript build and compact home. Use focused mutations for the contact and recovery rules.

### Must Not Change

Math, curriculum, progress storage, parent settings, dependencies, other home entries, deployment, and release authority. The surrounding shell still supplies the existing locally synthesized audio service.

### Assumptions and verification

The operator’s screenshot replaces the square-by-square preview as the visual and interaction reference. This is a single-player arena with locally animated rivals. It is untimed. The board’s edges keep the avatar visible. Limit a rendered physics step to 50 milliseconds because frame stalls could otherwise skip entire collision footprints or apply a tab’s idle time to recovery in one jump. Input resumes immediately after a contact.

## Contract Amendments

The revision 2 principle survives the move to free steering. A setback changes Pip briefly, while collected snacks and elapsed progress remain intact. Movement through a wall or a bad touch does not incur a setback.

### Revision 4 — Tablet steering pace and visible growth

The tablet playtest found Pip fast and showed that earning snacks only lengthens the body. Lower Pip's shared steering speed from 187 to 168.3 world units per second. Derive head radius, body thickness and link distance from the same earned snack count. Use the size in renderer, wall clearance, pickups and rival contact. Growth is strongest in the first few pickups and tapers as Pip approaches the size of the red rivals, so the written and visual size cues agree throughout play. The scale excludes Pip visually outgrowing the designated big worms. Without it, the size cue and the permanent rival roles could disagree after enough pickups. A bonk still tucks one segment and preserves the size earned through snacks. This revision affects the Hungry Worm model, art, and focused tests only. Verify the speed, contact radius, wall fit on pickup and actual painted width, then publish a protected preview for the tablet.

## Cold Diff Audit

### Gaps

Local arena and tablet tuning verification are complete. The installed Playground release awaits publication. The production build reports a bundle size warning.

### Change By Change Reconstruction

- `docs/contracts/child-ui.contract.md:16` protects touch misses. At `:39` it permits visible, reversible gameplay consequences while protecting rewards.
- `src/modules/home/HomeScreen.ts:111`, `src/app/router.ts:12`, and `src/app/main.ts:138` wire the game into the Playground. At `:116` the route owner tears down the previous arena’s frame, events and resize observer.
- `src/modules/hungry-worm/worm-model.ts:23` initializes the local arena. At `:48`, the shared rival pose supplies the painted and collidable geometry. At `:62` and `:68`, a contact breaks forward motion and tucks one segment, while clear play recovers length and the earned-snack counter only increases.
- `src/modules/hungry-worm/HungryWorm.ts:84` through the scoped pointer and key handlers and `:125` share the arena movement. The live cue and existing sound service respond to fresh bonks.
- `src/modules/hungry-worm/worm-art.ts:29` paints original worms with different sizes and silhouettes. At `:74`, the camera follows Pip and renders the local meadow from `design-source/hungry-worm/meadow.webp`. The scoped layout in `src/modules/hungry-worm/hungry-worm.css:35` fits portrait and desktop and honors reduced motion for the bonk.
- `tests/modules/hungry-worm.test.ts:19` and `tests/browser/hungry-worm.spec.ts:3` verify the model and actual Playground inputs, including Web Audio completion at `:18` and a real touch stream at `:46`.

### Contract Traceability

The home link starts an untimed local arena. The motion model controls collection, temporary tuck, and clear-play recovery. Rendered sizes, silhouette and halo show both encounters in advance. The route delegates to the existing audio service for the parent sound setting and cancels arena work on exit.

### Verification

The old preview failed on the missing arena. The first browser run found the live status element left the accessibility tree after a bonk. Keeping the status mounted while empty resolved the failure. The final verification passed ten model and home tests, four browser cases, the contract check and the production build. The browser confirmed desktop steering and snacks, touch steering and release, a real Web Audio oscillator completing, one temporarily tucked segment, and recovery with earned snacks intact. Desktop and portrait captures fit the viewport and had no page errors.

Nine neutralizing mutants failed their corresponding assertions with passing controls. Coverage includes size classification, approach and collision range, escape while overlapping, pickup refusal during contact, position hold, tuck, automatic recovery, and the earned pickup count. See the durable mutation receipt in the arena evidence directory.

### Tablet Tuning Verification

`src/modules/hungry-worm/worm-model.ts:8` owns the shared pace. Its size function at `:13` drives movement clearance, spacing, pickups and red contacts at `:91`. `src/modules/hungry-worm/worm-art.ts:107` draws those same dimensions. `tests/browser/hungry-worm.spec.ts:64` measures the painted head and checks the longer body after collecting snacks. The original tests reproduced the original speed and fixed width. The revised model and home-cohesion run passed 13 tests, and five browser checks verified flow, audio, touch, growth and home layout. Six neutralizing mutants each triggered a failing assertion after a passing control. The contract check and build passed.
