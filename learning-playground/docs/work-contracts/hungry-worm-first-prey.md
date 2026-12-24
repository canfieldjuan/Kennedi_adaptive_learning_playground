# Hungry Worm first prey unlocks

Revision 1 · [Blueprint revision 1, slice 1](../hungry-worm-blueprint.md#build-slices)

## Before Code

### Root Cause

The tablet arena grows Pip continuously, but the role of each worm stays fixed from the first frame. A tiny worm is already edible and a big worm always bonks. There is no way for growth to open a new choice.

### Correct Fix Must Touch

- Add one arena-owned tier and food rule table for Tiny, Small and Medium. Count one growth point per eaten item. Use four points for Small and seven for Medium as the first tablet tuning. Fruit stays edible. Bugs become edible at Small; only tiny worms become edible at Medium. Use growth to make head and body geometry visibly larger.
- Place a short trail of fruit and bugs beside Pip’s start with a tiny rival beyond it. Provide fruit elsewhere as an alternate source of growth. Bug and worm appearance must reflect the same rule as collision. Higher-tier worms glow red; equal worms are calm; lower-tier locked worms keep a neutral look. Show the current tier and newly available prey in one small cue.
- Resolve contacts in sweep order, with a hazard winning a tie. Higher-tier contact tucks one segment and preserves growth. Equal-tier head-on contact and contact approaching a locked worm’s head separate Pip gently without taking food or growth. Safe grazing and separation remain possible. Resolve an overlapping rival using its original relation until contact ends, so an unlock cannot turn an existing contact into an unannounced snack.
- Verify exact tier thresholds, before/after food, duplicate pickups, and same/higher/lower contacts, and exercise the new unlocks through actual tablet-sized touch. Publish a protected, non-production preview of the tested build.

### Must Not Change

The current steering pace and release behavior, camera scale, parent sound preference, Playground route, math, progress storage, dependencies and production. The next blueprint slices own continuous movement, camera zoom, AI that feeds and grows, and Large and Giant.

## Cold Diff Audit

### Gaps

The first prey slice is verified and available as a protected tablet preview. The installed Playground release is pending. The existing Vite bundle-size warning remains.

### Change By Change Reconstruction

- `src/modules/hungry-worm/worm-model.ts:19` owns the thresholds and permitted prey. At `:59` the start meadow presents fruit, bugs, and tiny rivals in a short visible path. At `:101` contact categories are derived from the same tiers and a retained contact. At `:138` the sweep computes first entry, and `:157` applies one pickup or a bounded, recoverable reaction.
- `src/modules/hungry-worm/worm-art.ts:78` draws locked and edible bugs. At `:127`, the permitted food and rival role control glow and facial expression. `src/modules/hungry-worm/HungryWorm.ts:146` shows each new option when Pip reaches the corresponding tier.
- `tests/modules/hungry-worm.test.ts` covers milestone boundaries, one pickup per prey, encounter classification, approach and escape, first swept contact and hazard ties, repeat bonks, and the lifetime of a retained contact. `tests/browser/hungry-worm.spec.ts:91` drives the first two unlocks through the actual touch joystick.

### Verification

The fail-first browser test reached the old arena and failed on its missing Tiny badge. The revised model and adjacent home unit tests passed 18 cases. The browser run passed six cases covering keyboard, audio and recovery, touch, visible body growth, prey unlocks, and the home viewport. A 768 × 1024 touch capture followed Tiny with zero snacks, Small with four and all bugs still present, then Medium with eight after three bugs and one tiny worm. The contract check and production build passed. Eleven neutralizing mutations triggered paired assertion failures after passing controls. The protected preview returned HTTP 200 for its page and exact matching bundle.
