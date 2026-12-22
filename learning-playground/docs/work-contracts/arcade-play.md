# Arcade play and Sparkle Snakes direction

## Before Code

### Root Cause

Kennedi wants to hunt snakes, recover from bites, keep her favorite skin
and see the boss settle the round. The shared rules assume every challenge
tests learning or needs only a reversible bump. They give conflicting
guidance for a real arcade loss. The scenery and asset rules also assume
flat vector artwork. In Sparkle Snakes a successful bite currently removes
the entire rival and play continues during the boss chase.

### Correct Fix Must Touch

This revision defines behavior for review. The finish line is a written,
testable description of the round Kennedi can play in a later implementation.

- In `docs/contracts/`, update product, child-ui, game-maturity,
  adaptive-difficulty, reward and ownership-completion to distinguish
  arcade play from learning and creation. Put shared arcade rules in
  `arcade-play.contract.md`.
- Update game-environment and art-production-assets for dimensional scenes
  and editable sources under the existing rights and performance rules.
- In `docs/sparkle-snakes-blueprint.md`, specify skins, local rival density,
  partial bites, recovery, round scoring and the automatic dragon showdown.
  Mark open design decisions and describe how to test the proposed behavior.

### Must Not Change

Leave runtime code, schemas, tests, assets, routes, learning evidence, parent
settings and session enforcement untouched. Keep the existing Hungry Worm,
Learning Runner and creative experiences intact. No engine selection, source
copy edits in the separate kennedi-games repository, or deployment.

## Contract Amendments

None.

## Cold Diff Audit

### Gaps

No outstanding scope gaps. This is the Playground design target. The
separate kennedi-games authoring guide still treats game over as forbidden.
Reconcile that difference when working in that repository. Neither game
copy implements the proposed round as part of this change.

### Change By Change Reconstruction

Paths below are relative to `docs/`. Each row maps to the scope above.

| Scope lines | File and lines | Change |
| --- | --- | --- |
| 19–22 | `contracts/product.contract.md:4–17,39` | Separates learning, arcade and creative goals by mode. |
| 19–22 | `contracts/arcade-play.contract.md:3–63` | Defines recoverable hits, decisive outcomes, session precedence, safe rewards and checks. |
| 19–22 | `contracts/child-ui.contract.md:30,39–46` | Explains visible damage, missed touches and a child-controlled finish. |
| 19–22 | `contracts/game-maturity.contract.md:13–17,51,60,69,99–100,129–130` | Separates timed play from lessons, assessment and ownership. |
| 19–22 | `contracts/adaptive-difficulty.contract.md:6–8` | Keeps arcade outcomes out of learning adjustments. |
| 19–22 | `contracts/reward.contract.md:25–30` | Distinguishes round loss from loss of rewards. |
| 19–22 | `contracts/ownership-completion.contract.md:14–18,110,173,182–184` | Carries the chosen appearance through defeat and revisit. |
| 23–24 | `contracts/game-environment.contract.md:13–24,65–71,82–92,112–116` | Allows dimensional scenes and separates gameplay motion from decoration. |
| 23–24 | `contracts/art-production-assets.contract.md:22–26,105–108,191–197` | Covers editable models, materials, animation and local exports. |
| 25–27 | `sparkle-snakes-blueprint.md:3–101` | Describes the round, unresolved playtest choices and deadline cases. |

### Contract Traceability

This file records the cause (lines 5–12), scope (14–27) and protected
surface (29–34). The staged path comparison covers this file and every
row above. No path outside this list changed.

### Verification

- `npm run check:work-contract` passed.
- `vitest run tests/contract/ownership-completion.test.ts` passed all 5 tests
  on a temporary copy of the changed contracts with matching package and lock files.
- Parsed the staged Markdown with markdown-it, resolved all 15 links, checked
  the score table and matched the 11 staged paths to the scope above.
  `git diff --cached --check` passed.
- No browser or tablet run. No executable behavior changed. The blueprint
  describes the playtests for future implementation.
