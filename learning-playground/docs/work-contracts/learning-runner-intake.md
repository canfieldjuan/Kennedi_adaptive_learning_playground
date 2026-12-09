# Change Contract: Learning Runner Intake

## Before Code

### Root Cause
Learning Runner is a standalone single-file HTML game built outside this repo
(local workspace `~/Desktop/kennedi-games`, branch `learning-runner`, commit
`ce29e09`) for Kennedi at age 4. It has no home in version control here, so it
cannot be reviewed, and nothing records whether or how it fits this app's
contracts. `docs/contracts/game-intake.contract.md` requires an intake record
before any game can be considered for wiring.

### Correct Fix Must Touch
- `standalone-games/learning-runner/` (new, outside the app): the game exactly
  as built at `ce29e09`: `index.html`, its behavioral contract `CONTRACT.md`,
  its browser probe `probe.js`, and the voice-clip tool `tools/make_voice.py`,
  plus a short `README.md` saying what it is and that it is not wired into the app.
- `learning-playground/docs/game-intake/learning-runner-readiness.md` (new): the
  intake record with every item the intake contract requires, and an outcome.
- This work contract.

### Must Not Change
- Everything under `learning-playground/src/`, `learning-playground/tests/`,
  `learning-playground/scripts/`, `learning-playground/package*.json`.
- No activity registration, no activity schema change, no home-screen or route
  change, no parent panel change, no storage change.
- No edits to existing contracts in `learning-playground/docs/contracts/` or
  templates in `learning-playground/docs/templates/`.
- `storybook/`, `workbook/`, `.github/`.
- The game's own behavior: files are copied byte-for-byte from `ce29e09`; any
  redesign the intake asks for is a later slice.

## Contract Amendments
None yet.

## Cold Diff Audit

### Gaps
Filled in when the diff is complete.

### Change By Change Reconstruction
Filled in when the diff is complete.

### Contract Traceability
Filled in when the diff is complete.

### Verification
Filled in when the diff is complete.
