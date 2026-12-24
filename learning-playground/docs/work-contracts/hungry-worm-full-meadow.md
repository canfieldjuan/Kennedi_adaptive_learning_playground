# Hungry Worm full meadow

Revision 1 · [Gameplay blueprint, slice 3](../hungry-worm-blueprint.md#build-slices)

## Before Code

### Root Cause

Pip's growth ends at Medium. Rival tiers are fixed, food replacement uses a seeded berry pattern without the live view, and equal-tier contact pushes Pip alone.

### Correct Fix Must Touch

- Add Large and Giant to the shared growth table, with initial tuning at 12 and 19 growth. Large can eat Tiny and Small rivals. Giant can eat all strictly lower tiers. Extend the existing turn and camera curves.
- Give rivals growth points and apply the shared food and tier rules when their moving heads pass over food. A rival's geometry and color follow its growth. Keep the started relation while contact remains. A same-tier head-on hit separates both worms while preserving both growth totals. Pip keeps the existing single-segment bonk and recovery.
- Refill berry and bug positions and the rival population outside the current camera view. Place the starter trail and a route to Giant in the authored meadow. A pickup has one owner even when Pip and a rival are nearby on the same tick. Pip gets the first pass on that tick. If the visible area leaves no spawn spot, carry the pending replacement forward until a place is available.
- Prove Tiny through Giant with actual touch in the browser, check both sides of each tier threshold and contact rule, verify growth cues and replenishment offscreen, then publish a protected tablet preview of the tested build.

### Must Not Change

The initial steering pace, Pause, recovery tone, session-local growth, existing route, math, app settings, dependencies, and production deployment.

### Scope details

Camera exclusion keeps new food and worms from appearing under the player's finger or on top of a visible route. Placement outside the view and outside the authored start path preserves advance cues and the readable first unlocking sequence. If all placement slots are covered, deferring the spawn keeps the rule while letting ongoing play continue.

## Cold Diff Audit

### Gaps

Local gameplay verification is complete. The protected tablet preview is ready. Its authenticated page, JavaScript and CSS returned HTTP 200 and matched the tested build. Included in the review with Open Meadow and Visible Bites.

### Change By Change Reconstruction

- `src/modules/hungry-worm/worm-model.ts:30` adds the Large and Giant thresholds and their respective prey. The arena seed extends the visible snack trail beyond the first tiny worm. At `:136`, player and rival growth feed the same collision classification. At `:154`, rival growth determines geometry while the patrol stays at its original scale.
- `worm-model.ts:217` queues and places replacement food and rivals outside the camera, skipping occupied positions. At `:250`, the swept encounter chooses one accepted player action. At `:324`, the equal-tier rival recoils or sweeps through remaining food using the same tier rules. A consumed item has one owner.
- `src/modules/hungry-worm/HungryWorm.ts:196` supplies the actual camera bounds. `worm-art.ts:131` renders the calculated rival size and existing relation cue. `worm-motion.ts:4` extends steering and zoom to the new tiers.
- `tests/modules/hungry-worm.test.ts` covers exact milestones, contested feeding, rival growth and cue retention, deferred respawns, unique offscreen rival replacement, and the two-sided Giant bounce. `tests/browser/hungry-worm.spec.ts:173` drives the complete growth route using real touch events.

### Verification

The baseline failed because every growth total above Medium still returned Tier 3. The revised contract check, production build, 28 targeted model and home checks, and eight browser cases passed. A tablet-sized browser capture reached Tiny, Small, Medium, Large, and Giant with no page errors. Giant appeared at 19 snacks and remained playable. Eight paired mutations triggered assertion failures, covering the two new thresholds, single pickup ownership, rival growth, retained contact, offscreen placement, rival replacement, and two-way recoil.
