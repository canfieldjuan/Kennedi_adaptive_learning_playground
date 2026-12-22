# Game Maturity Contract

## Purpose

A playable game is not mature just because a child can complete it.

A mature learning game must keep the child experience simple while making the learning challenge better fitted to the child. When observation shows that a game is too easy, the next pass should increase cognitive challenge without increasing physical complexity, emotional pressure, or UI noise.

## Product Rule

The app adapts cognitive difficulty upward while keeping physical interaction and emotional feedback preschool-safe.

For [arcade modes](arcade-play.contract.md), challenge can come from movement,
timing and opponents. Judge the fit by whether the child can anticipate a
hazard, act on it and understand the result. Keep controls easy to reach.
The learning requirements below apply to lessons, including lessons in a
game that also offers free play.

## Child UI Rule

Child mode must follow:

```txt
One screen.
One goal.
One main action.
Everything else hidden, icon-only, or parent-only.
```

## Game Maturity Requirements

A game-maturity pass may:

- reduce child-visible text
- replace labels with visual objects
- add short multi-round progression
- increase difficulty using existing skills
- add richer order or problem logic
- emit stronger evidence through the existing event shape
- improve completion payoff without adding reward loops
- add a bounded ownership action and local completion-object preservation

A game-maturity pass must not:

- add a new game
- add backend services, auth, cloud sync, open web content, ads, rewards, streaks, leaderboards, or public sharing
- weaken parent approval
- weaken safety rules
- weaken mastery or transfer rules
- create a second progress system
- rush a learning answer, shame the child or punish mistakes

## Ownership Completion Standard

A mature primary game must satisfy
`docs/contracts/ownership-completion.contract.md`.

The game must define and test:

- the world state created or changed by the core action;
- one unscored choice that makes the result distinctly the child's;
- a structured completion object containing the exact visible choices;
- a payoff rendered from that same completion object;
- a child-controlled inspection moment before Next, Home, or Play Again;
- a bounded local revisit surface that does not require earning access again;
- an evidence boundary that keeps expressive choices out of scoring, mastery,
  transfer strength, and recommendations.

The default bounded flow is one core action, one or two ownership
actions, and one payoff. Open-ended creation games may use more because
creation is their primary action.

## UI Noise Standard

Child mode should prefer:

- character portraits
- spoken prompts
- visual tickets or task objects
- large tappable objects
- trays, baskets, boards, or other pretend-play containers
- icon-only home and repeat controls
- small progress dots or tickets

Child mode should reduce or remove:

- long visible prompts
- repeated labels
- adult-style control text
- debug or evidence language
- unnecessary headings
- multiple competing action buttons
- cluttered control groups

## Evidence Standard

Game maturity must improve observation, not hide it.

Use the existing `ActivityAttemptEvent` shape for learning. Arcade results
stay outside assessment. A mature learning game should emit events for:

- meaningful correct selections
- meaningful incorrect selections
- hint usage
- activity or order completion
- final shift or round-set completion when applicable

Learning evidence and ownership state are different responsibilities. The
existing `ActivityAttemptEvent` remains the evidence source; a completion
object is not a score and must not become a second progress system.

Use event metadata for game-specific details such as:

- round number
- order type
- requested quantity
- selected quantity
- target sound
- correction requirement

## Safety Standard

Feedback must remain gentle:

- correct actions may pop, sparkle, move to the tray, or trigger warm speech
- incorrect actions may wiggle or prompt checking
- no harsh sounds
- no red X as primary feedback
- keep timers and failure screens out of lessons and creative activities
- in arcade modes, clocks and win or defeat scenes follow [arcade play](arcade-play.contract.md)
- no public sharing
- no external content
