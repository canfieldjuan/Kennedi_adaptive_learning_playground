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
- change without contract trace: none.
- contract requirement not delivered: none.
- protected surface touched: none. Nothing under `learning-playground/src/`,
  `tests/`, `scripts/`, `package*.json`, `docs/contracts/`, `docs/templates/`,
  `storybook/`, `workbook/` or `.github/` changed.

### Change By Change Reconstruction
- `standalone-games/learning-runner/index.html`, `CONTRACT.md`, `probe.js`,
  `tools/make_voice.py`: new; sha256 of each matches `ce29e09` in the source
  workspace (checked file by file).
- `standalone-games/learning-runner/README.md`: new; says what the game is, that
  it is not wired, how to play and check it, and where it came from.
- `learning-playground/docs/game-intake/learning-runner-readiness.md`: new
  intake record: source branch/path/commit, what the game does, contract by
  contract compatibility table, blockers, strategy, decision `hold_for_redesign`.
- This file: the change contract (committed first) and this audit.

### Contract Traceability
- `standalone-games/learning-runner/*`: Correct Fix Must Touch, first item.
- `docs/game-intake/learning-runner-readiness.md`: Correct Fix Must Touch, second item.
- `docs/work-contracts/learning-runner-intake.md`: Correct Fix Must Touch, third item.

### Verification
- `npm ci && npm test` in `learning-playground/`: 67 files, 958 tests passed
  (includes `check:work-contract`).
- `node probe.js <dir>` in `standalone-games/learning-runner/`: PASS 17/17
  (Playwright from a local npx cache).
- Intake claims checked against the file: one localStorage key (`lr-voice`), no
  `fetch`/XHR/WebSocket/beacon calls, no `http://` or `https://` in `index.html`.
- Not run: typecheck/build/viewport suites, because no app file changed; CI runs them.
