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
/** Her name, letter by letter: a spelling turn asks these in order. */
export const RUNNER_NAME = ['K', 'E', 'N', 'N', 'E', 'D', 'I'] as const;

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
  const keys = new Set<RunnerLineKey>(['start', 'spelled']);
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
  /** In a spelling turn: which letter of her name this is (0 = the K). */
  spell?: number;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * The one lane rule: the right answer is never in the same lane three questions
 * running. `recentLanes` holds the last right-answer lanes, oldest first.
 */
export function laneAllowed(index: number, recentLanes: readonly number[]): boolean {
  const n = recentLanes.length;
  return !(n >= 2 && recentLanes[n - 1] === index && recentLanes[n - 2] === index);
}

/**
 * The same question again (same answer, same two other choices) in a different
 * order that keeps the lane rule.
 */
export function repeatQuestion(q: RunnerQuestion, random: () => number, recentLanes: readonly number[]): RunnerQuestion {
  const orders: Array<[0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2]> = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const options = orders
    .map((order) => order.map((i) => q.choices[i]) as RunnerQuestion['choices'])
    .filter((choices) => choices.some((c, i) => c !== q.choices[i]))
    .filter((choices) => laneAllowed(choices.indexOf(q.answer), recentLanes));
  const choices = options[Math.floor(random() * options.length)];
  return { ...q, choices, correctIndex: choices.indexOf(q.answer) as 0 | 1 | 2 };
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
  previous: RunnerQuestion | null,
  avoid?: RunnerKind
): RunnerQuestion {
  const at = Math.max(0, Math.min(LAST_STEP, Math.floor(step)));
  let kind: RunnerKind =
    at === 0 ? 'pic' : random() < 0.6 ? RUNNER_KINDS[at] : RUNNER_KINDS[Math.floor(random() * at)];
  if (kind === avoid) {
    const others = RUNNER_KINDS.slice(0, at + 1).filter((k) => k !== avoid);
    kind = others[Math.floor(random() * others.length)];
  }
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
  return placeChoices(kind, answer, wrong, random, recentLanes);
}

/**
 * Letter `at` of her name, for a spelling turn: the right letter and two other
 * letters of her name.
 */
export function spellingQuestion(at: number, random: () => number, recentLanes: readonly number[]): RunnerQuestion {
  const answer = RUNNER_NAME[at];
  const wrong = shuffle(RUNNER_LETTERS.filter((l) => l !== answer), random).slice(0, 2);
  return { ...placeChoices('letter', answer, wrong, random, recentLanes), spell: at };
}

/** Put the right answer in a lane the lane rule allows and the wrong ones around it. */
function placeChoices(
  kind: RunnerKind,
  answer: RunnerChoice,
  wrong: RunnerChoice[],
  random: () => number,
  recentLanes: readonly number[]
): RunnerQuestion {
  let index = Math.floor(random() * 3);
  if (!laneAllowed(index, recentLanes)) index = (index + 1 + Math.floor(random() * 2)) % 3;
  const correctIndex = index as 0 | 1 | 2;
  const choices: RunnerChoice[] = [];
  for (let lane = 0, w = 0; lane < 3; lane += 1) {
    choices.push(lane === correctIndex ? answer : wrong[w++]);
  }
  return { kind, answer, choices: choices as RunnerQuestion['choices'], correctIndex };
}
