/**
 * What Learning Runner asks at a stop. DOM-free and deterministic for a given
 * random source.
 *
 * One right answer and two clearly different wrong choices. The right wall
 * is never in the same lane three stops running.
 */

import { isRunnerLineKey, type RunnerLineKey } from './runner-lines';

/** Ladder order: each finished run unlocks the next kind. */
export const RUNNER_KINDS = ['pic', 'color', 'shape', 'dots3', 'letter', 'dots5', 'num'] as const;
export type RunnerKind = (typeof RUNNER_KINDS)[number];
export const LAST_STEP = RUNNER_KINDS.length - 1;

export type RunnerChoice = string | number;

export const RUNNER_PICTURES = [
  'cat', 'dog', 'fish', 'duck', 'cow', 'pig', 'frog', 'bear', 'bunny', 'apple', 'banana', 'car',
] as const;
export const RUNNER_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
export const RUNNER_SHAPES = ['circle', 'square', 'triangle', 'star', 'heart'] as const;
/** The letters of her name, K E N D I. */
export const RUNNER_LETTERS = ['K', 'E', 'N', 'D', 'I'] as const;

/** Colour pairs too close to share one stop for a 4-year-old. */
const LOOKALIKE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['red', 'orange'],
  ['red', 'pink'],
  ['pink', 'purple'],
  ['purple', 'blue'],
];

export function isLookalike(a: RunnerChoice, b: RunnerChoice): boolean {
  return LOOKALIKE_PAIRS.some(
    ([x, y]) => (x === a && y === b) || (x === b && y === a)
  );
}

export function choicePool(kind: RunnerKind): RunnerChoice[] {
  switch (kind) {
    case 'pic':
      return [...RUNNER_PICTURES];
    case 'color':
      return [...RUNNER_COLORS];
    case 'shape':
      return [...RUNNER_SHAPES];
    case 'letter':
      return [...RUNNER_LETTERS];
    case 'dots3':
      return [1, 2, 3];
    case 'dots5':
    case 'num':
      return [1, 2, 3, 4, 5];
  }
}

/** Both dot kinds share one set of lines ("Find three dots!"). */
function lineGroup(kind: RunnerKind): string {
  return kind === 'dots3' || kind === 'dots5' ? 'dots' : kind;
}

export type LineUse = 'find' | 'yes' | 'that';

export function lineKeyFor(kind: RunnerKind, use: LineUse, value: RunnerChoice): RunnerLineKey {
  const key = `${use}.${lineGroup(kind)}.${value}`;
  if (!isRunnerLineKey(key)) throw new Error(`Learning Runner has no line ${key}`);
  return key;
}

export function introKeyFor(kind: RunnerKind): RunnerLineKey {
  const key = `intro.${kind}`;
  if (!isRunnerLineKey(key)) throw new Error(`Learning Runner has no line ${key}`);
  return key;
}

/** Every line the game can say: used to prove the table and the voice packs are complete. */
export function allRunnerLineKeys(): RunnerLineKey[] {
  const keys = new Set<RunnerLineKey>(['start', 'five']);
  for (const kind of RUNNER_KINDS) {
    keys.add(introKeyFor(kind));
    for (const value of choicePool(kind)) {
      for (const use of ['find', 'yes', 'that'] as const) keys.add(lineKeyFor(kind, use, value));
    }
  }
  return [...keys];
}

export interface RunnerQuestion {
  kind: RunnerKind;
  answer: RunnerChoice;
  /** Three choices, one per wall, left to right. */
  choices: [RunnerChoice, RunnerChoice, RunnerChoice];
  correctIndex: 0 | 1 | 2;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * The question for one stop. `step` is her ladder step: 60% of questions are
 * the newest kind, the rest are earlier kinds. `recentLanes` holds the last
 * right-wall lanes (oldest first); `previous` avoids asking the same thing twice.
 */
export function generateQuestion(
  step: number,
  random: () => number,
  recentLanes: readonly number[],
  previous: RunnerQuestion | null
): RunnerQuestion {
  const at = Math.max(0, Math.min(LAST_STEP, Math.floor(step)));
  const kind: RunnerKind =
    at === 0 ? 'pic' : random() < 0.6 ? RUNNER_KINDS[at] : RUNNER_KINDS[Math.floor(random() * at)];
  const pool = choicePool(kind);

  let answer = pool[Math.floor(random() * pool.length)];
  for (let tries = 1; tries < 8 && previous && previous.kind === kind && previous.answer === answer; tries += 1) {
    answer = pool[Math.floor(random() * pool.length)];
  }

  const wrong: RunnerChoice[] = [];
  for (const candidate of shuffle(pool.filter((value) => value !== answer), random)) {
    if (wrong.length === 2) break;
    if (isLookalike(candidate, answer) || wrong.some((value) => isLookalike(candidate, value))) continue;
    wrong.push(candidate);
  }
  if (wrong.length < 2) throw new Error(`Learning Runner could not find two choices for ${kind} ${answer}`);

  let index = Math.floor(random() * 3);
  const n = recentLanes.length;
  if (n >= 2 && recentLanes[n - 1] === index && recentLanes[n - 2] === index) {
    index = (index + 1 + Math.floor(random() * 2)) % 3;
  }
  const correctIndex = index as 0 | 1 | 2;
  const choices: RunnerChoice[] = [];
  for (let lane = 0, w = 0; lane < 3; lane += 1) {
    choices.push(lane === correctIndex ? answer : wrong[w++]);
  }
  return { kind, answer, choices: choices as RunnerQuestion['choices'], correctIndex };
}
