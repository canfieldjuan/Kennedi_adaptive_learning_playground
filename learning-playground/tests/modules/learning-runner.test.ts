import { describe, expect, it } from 'vitest';
import { RUNNER_LINES } from '../../src/modules/learning-runner/runner-lines';
import {
  allRunnerLineKeys,
  choicePool,
  generateQuestion,
  isLookalike,
  LAST_STEP,
  RUNNER_KINDS,
  RUNNER_LETTERS,
  RUNNER_NAME,
  spellingQuestion,
  type RunnerQuestion,
} from '../../src/modules/learning-runner/runner-questions';
import {
  LADDER_STORAGE_KEY,
  nextLadderStep,
  readLadderStep,
  saveLadderStep,
} from '../../src/modules/learning-runner/runner-ladder';
import { mulberry32 } from '../../src/modules/learning-runner/runner-model';

function questions(step: number, n: number, seed: number): RunnerQuestion[] {
  const random = mulberry32(seed);
  const lanes: number[] = [];
  const out: RunnerQuestion[] = [];
  let previous: RunnerQuestion | null = null;
  for (let i = 0; i < n; i += 1) {
    const q = generateQuestion(step, random, lanes, previous);
    lanes.push(q.correctIndex);
    if (lanes.length > 2) lanes.shift();
    out.push(q);
    previous = q;
  }
  return out;
}

describe('Learning Runner lines', () => {
  it('has exactly one line for everything the game can say, and no links', () => {
    const keys = allRunnerLineKeys();
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(Object.keys(RUNNER_LINES).sort());
    for (const text of Object.values(RUNNER_LINES)) expect(text).not.toMatch(/https?:/);
  });
});

describe('Learning Runner questions', () => {
  it.each(RUNNER_KINDS.map((_, step) => step))('step %i: 500 fair questions', (step) => {
    const qs = questions(step, 500, 1000 + step);
    const allowed = new Set(RUNNER_KINDS.slice(0, step + 1));
    let newest = 0;
    qs.forEach((q, i) => {
      expect(allowed.has(q.kind)).toBe(true);
      expect(q.choices[q.correctIndex]).toBe(q.answer);
      expect(q.choices.filter((c) => c === q.answer)).toHaveLength(1);
      expect(new Set(q.choices).size).toBe(3);
      for (const c of q.choices) expect(choicePool(q.kind)).toContain(c);
      for (let a = 0; a < 3; a += 1) {
        for (let b = a + 1; b < 3; b += 1) expect(isLookalike(q.choices[a], q.choices[b])).toBe(false);
      }
      if (i >= 2) {
        const lanes = [qs[i - 2].correctIndex, qs[i - 1].correctIndex, q.correctIndex];
        expect(lanes[0] === lanes[1] && lanes[1] === lanes[2]).toBe(false);
      }
      if (i >= 1) expect(qs[i - 1].kind === q.kind && qs[i - 1].answer === q.answer).toBe(false);
      if (q.kind === RUNNER_KINDS[step]) newest += 1;
    });
    if (step === 0) expect(newest).toBe(500);
    else expect(newest / 500).toBeGreaterThan(0.5);
  });

  it('keeps every look-alike colour pair apart', () => {
    expect(isLookalike('red', 'orange')).toBe(true);
    expect(isLookalike('blue', 'purple')).toBe(true);
    expect(isLookalike('red', 'green')).toBe(false);
  });
});

describe('Learning Runner ladder', () => {
  function memory(initial: string | null) {
    let value = initial;
    return {
      getItem: (key: string) => (key === LADDER_STORAGE_KEY ? value : null),
      setItem: (key: string, v: string) => {
        if (key === LADDER_STORAGE_KEY) value = v;
      },
      get value() {
        return value;
      },
    };
  }

  it('reads only a whole step, capped at the last kind', () => {
    expect(readLadderStep(memory(null))).toBe(0);
    for (const bad of ['', 'abc', '-1', '1.5', ' 2', '0x2']) expect(readLadderStep(memory(bad))).toBe(0);
    expect(readLadderStep(memory('3'))).toBe(3);
    expect(readLadderStep(memory(String(LAST_STEP)))).toBe(LAST_STEP);
    expect(readLadderStep(memory('99'))).toBe(LAST_STEP);
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => {} };
    expect(readLadderStep(throwing)).toBe(0);
  });

  it('moves one kind per step up and stops at the last kind', () => {
    expect(nextLadderStep(0)).toBe(1);
    expect(nextLadderStep(LAST_STEP - 1)).toBe(LAST_STEP);
    expect(nextLadderStep(LAST_STEP)).toBe(LAST_STEP);
    const store = memory(null);
    saveLadderStep(store, 99);
    expect(store.value).toBe(String(LAST_STEP));
    saveLadderStep(store, -4);
    expect(store.value).toBe('0');
  });

  it('can keep a kind out: no letter row right after a spelling turn', () => {
    const random = mulberry32(5);
    const step = RUNNER_KINDS.indexOf('letter');
    for (let i = 0; i < 300; i += 1) expect(generateQuestion(step, random, [], null, 'letter').kind).not.toBe('letter');
  });

  it('a spelling question is that letter of her name, with two other letters of her name', () => {
    const random = mulberry32(9);
    RUNNER_NAME.forEach((letter, at) => {
      const q = spellingQuestion(at, random, []);
      expect(q).toMatchObject({ kind: 'letter', answer: letter, spell: at });
      expect(q.choices[q.correctIndex]).toBe(letter);
      expect(new Set(q.choices).size).toBe(3);
      for (const c of q.choices) expect(RUNNER_LETTERS).toContain(c);
    });
  });
});
