import { describe, expect, it } from 'vitest';
import { RUNNER_LINES } from '../../src/modules/learning-runner/runner-lines';
import {
  allRunnerLineKeys,
  choicePool,
  generateQuestion,
  isLookalike,
  LAST_STEP,
  RUNNER_KINDS,
  type RunnerQuestion,
} from '../../src/modules/learning-runner/runner-questions';
import {
  LADDER_STORAGE_KEY,
  nextLadderStep,
  readLadderStep,
  saveLadderStep,
} from '../../src/modules/learning-runner/runner-ladder';
import {
  BUMP_SLOW_T,
  mulberry32,
  RUN_SPEED,
  RunnerModel,
  STOPS_PER_RUN,
  type RunnerEvent,
  type RunnerPorts,
} from '../../src/modules/learning-runner/runner-stops-model';
import type { RunnerLineKey } from '../../src/modules/learning-runner/runner-lines';

const DT = 1 / 60;
const PROMPT_T = 1.5;

interface Harness {
  model: RunnerModel;
  said: RunnerLineKey[][];
  sounds: string[];
  events: RunnerEvent[];
  /** Track distance at the moment each stop began. */
  stopDists: number[];
  /** Every block ever spawned, by track position. */
  blocks: Set<number>;
  blocksSpawnedDuringStop: number;
  /** Answer every stop right as soon as the walls are ready. */
  autoAnswer: boolean;
  tick(seconds: number): void;
  until(predicate: () => boolean, limit?: number): void;
}

function harness(step: number, seed = 7): Harness {
  const said: RunnerLineKey[][] = [];
  const sounds: string[] = [];
  const ports: RunnerPorts = {
    say: (keys) => {
      said.push([...keys]);
      return PROMPT_T * keys.length;
    },
    stopVoice: () => {},
    sound: (id) => sounds.push(id),
  };
  const model = new RunnerModel({ seed, step, ports });
  const h: Harness = {
    model,
    said,
    sounds,
    events: [],
    stopDists: [],
    blocks: new Set(),
    blocksSpawnedDuringStop: 0,
    autoAnswer: false,
    tick(seconds) {
      for (let i = 0; i < Math.round(seconds / DT); i += 1) step1();
    },
    until(predicate, limit = 600) {
      for (let i = 0; i < limit / DT && !predicate(); i += 1) step1();
      if (!predicate()) throw new Error('condition never reached');
    },
  };
  function step1(): void {
    const distBefore = model.dist;
    const wasStopped = model.stop !== null;
    if (h.autoAnswer && model.stop?.phase === 'ready') model.choose(model.stop.question.correctIndex);
    model.update(DT);
    const fresh = model.drainEvents();
    h.events.push(...fresh);
    if (fresh.some((e) => e.type === 'stop')) h.stopDists.push(distBefore);
    for (const o of model.objects) {
      if (o.type !== 'block' || h.blocks.has(o.at)) continue;
      h.blocks.add(o.at);
      if (wasStopped) h.blocksSpawnedDuringStop += 1;
    }
  }
  return h;
}

const ready = (h: Harness) => () => h.model.stop?.phase === 'ready';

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

  it('moves one kind per finished run and stops at the last kind', () => {
    expect(nextLadderStep(0)).toBe(1);
    expect(nextLadderStep(LAST_STEP - 1)).toBe(LAST_STEP);
    expect(nextLadderStep(LAST_STEP)).toBe(LAST_STEP);
    const store = memory(null);
    saveLadderStep(store, 99);
    expect(store.value).toBe(String(LAST_STEP));
    saveLadderStep(store, -4);
    expect(store.value).toBe('0');
  });
});

describe('Learning Runner stops', () => {
  it('waits 60 s with no timer: repeats at 8, 20, 32, 44, 56 s and glows the right wall at 16 s', () => {
    const h = harness(0);
    h.until(ready(h));
    const prompt = h.said[h.said.length - 1];
    expect(prompt[prompt.length - 1]).toMatch(/^find\./);
    h.events.length = 0;
    const repeatsAt: number[] = [];
    let hintAt = -1;
    const start = h.model.t;
    for (let i = 0; i < Math.round(60 / DT); i += 1) {
      h.model.update(DT);
      for (const e of h.model.drainEvents()) {
        const waited = h.model.t - start - PROMPT_T * prompt.length;
        if (e.type === 'repeat') repeatsAt.push(Math.round(waited));
        if (e.type === 'hint') hintAt = Math.round(waited);
      }
    }
    expect(repeatsAt).toEqual([8, 20, 32, 44, 56]);
    expect(hintAt).toBe(16);
    expect(h.model.stop?.phase).toBe('ready');
    expect(h.model.speed).toBe(0);
  });

  it('a wrong wall costs nothing, dims, and asks again', () => {
    const h = harness(0, 11);
    h.until(ready(h));
    const first = h.model.stop!;
    expect(h.model.choose(first.question.correctIndex)).toBe(true);
    h.until(ready(h));
    const stars = h.model.stars;
    expect(stars).toBeGreaterThan(0);

    const s = h.model.stop!;
    const q = s.question;
    h.until(() => s.waitT > 5, 30);
    const wrong = [0, 1, 2].find((i) => i !== q.correctIndex)!;
    expect(h.model.choose(wrong)).toBe(true);
    expect(h.model.choose(q.correctIndex)).toBe(false);
    h.until(() => s.phase === 'bounce');
    expect(h.model.stars).toBe(stars);
    expect(s.walls[wrong]).toBe('out');
    expect(h.said[h.said.length - 1]).toEqual([`that.pic.${q.choices[wrong]}`, `find.pic.${q.answer}`]);
    expect(h.model.choose(q.correctIndex)).toBe(false);
    h.until(ready(h));
    expect(s.waitT).toBe(0);
    expect(h.model.choose(wrong)).toBe(false);
    expect(h.model.drainEvents().some((e) => e.type === 'refused')).toBe(true);
    expect(h.model.choose(q.correctIndex)).toBe(true);
    h.tick(1);
    expect(h.model.stars).toBe(stars + 1);
    expect(h.model.wrongs).toBe(1);
  });

  it('Go picks the wall in her lane; picks are ignored while the walls approach', () => {
    const h = harness(0, 5);
    h.until(() => h.model.stop !== null);
    expect(h.model.choose(0)).toBe(false);
    h.until(ready(h));
    h.model.act('left');
    h.model.act('up');
    expect(h.model.stop?.pick).toBe(0);
    expect(h.model.stop?.phase).toBe('going');
  });

  it('a run finishes after five right answers and moves the ladder one kind', () => {
    const h = harness(2, 3);
    for (let n = 1; n <= STOPS_PER_RUN; n += 1) {
      h.until(ready(h));
      expect(h.model.choose(h.model.stop!.question.correctIndex)).toBe(true);
      h.until(() => h.model.right === n);
    }
    expect(h.said[h.said.length - 1]).toContain('five');
    h.until(() => h.model.phase === 'finished', 30);
    expect(h.events.filter((e) => e.type === 'stop')).toHaveLength(STOPS_PER_RUN);
    expect(h.model.nextStep).toBe(3);
    h.tick(30);
    expect(h.model.stop).toBeNull();
    expect(h.events.filter((e) => e.type === 'stop')).toHaveLength(STOPS_PER_RUN);
    expect(h.model.speed).toBe(0);
  });

  it('introduces the newest kind once per run', () => {
    const h = harness(1, 21);
    const intros: string[] = [];
    for (let n = 1; n <= STOPS_PER_RUN; n += 1) {
      h.until(ready(h));
      intros.push(...h.said[h.said.length - 1].filter((k) => k.startsWith('intro.')));
      h.model.choose(h.model.stop!.question.correctIndex);
      h.until(() => h.model.right === n);
    }
    expect(intros.length).toBeLessThanOrEqual(1);
    for (const key of intros) expect(key).toBe('intro.color');
  });

  it('is deterministic for a seed', () => {
    const a = harness(4, 99);
    const b = harness(4, 99);
    a.tick(40);
    b.tick(40);
    expect(b.model.stop?.question).toEqual(a.model.stop?.question);
    expect(b.model.objects).toEqual(a.model.objects);
  });
});

describe('Learning Runner running', () => {
  function playRun(step: number, seed: number): Harness {
    const h = harness(step, seed);
    for (let n = 1; n <= STOPS_PER_RUN; n += 1) {
      h.until(ready(h));
      h.model.choose(h.model.stop!.question.correctIndex);
      h.until(() => h.model.right === n);
    }
    return h;
  }

  it('has no blocks before the shapes step', () => {
    for (const step of [0, 1]) expect(playRun(step, 31).blocks.size).toBe(0);
  });

  it('blocks never spawn during a stop or pass her within a second before one', () => {
    let seen = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const h = playRun(2 + (seed % 5), seed);
      seen += h.blocks.size;
      expect(h.blocksSpawnedDuringStop).toBe(0);
      for (const at of h.blocks) {
        for (const stopAt of h.stopDists) {
          expect(at > stopAt - RUN_SPEED * 1 && at <= stopAt).toBe(false);
        }
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('a bump is a short slowdown and costs nothing', () => {
    const h = harness(2, 8);
    h.autoAnswer = true;
    h.until(() => h.model.objects.some((o) => o.type === 'block' && !o.resolved && o.at - h.model.dist < 6), 120);
    const block = h.model.objects.find((o) => o.type === 'block' && !o.resolved)!;
    h.model.player.target = block.lane;
    const stars = h.model.stars;
    const right = h.model.right;
    h.until(() => h.model.bumps === 1, 5);
    expect(h.model.slowT).toBe(BUMP_SLOW_T);
    expect(h.model.stars).toBe(stars);
    expect(h.model.right).toBe(right);
    h.tick(BUMP_SLOW_T + DT);
    expect(h.model.slowT).toBe(0);
  });

  it('a stop waits until a block ahead has passed her', () => {
    const h = harness(0, 12);
    h.until(() => h.model.t > 5.9, 10);
    expect(h.model.stop).toBeNull();
    h.model.objects.push({ type: 'block', at: h.model.dist + 10, lane: 1, high: false, got: false, resolved: false, fade: 0 });
    const block = h.model.objects[h.model.objects.length - 1];
    h.until(() => h.model.stop !== null, 10);
    expect(block.resolved).toBe(true);
    expect(block.at).toBeLessThanOrEqual(h.stopDists[0]);
  });

  it('only collects stars in her lane', () => {
    const h = harness(0, 4);
    const star = (lane: -1 | 0 | 1) =>
      h.model.objects.push({ type: 'star', at: h.model.dist + 5, lane, high: false, got: false, resolved: false, fade: 0 });
    star(1);
    star(0);
    h.tick(3);
    const got = h.events.filter((e) => e.type === 'star');
    expect(got).toEqual([{ type: 'star', lane: 0, high: false, value: 1 }]);
    expect(h.model.stars).toBe(1);
  });

  it('collects running stars in her lane', () => {
    const h = harness(0, 4);
    h.autoAnswer = true;
    h.until(() => h.events.some((e) => e.type === 'star'), 60);
    expect(h.model.stars).toBeGreaterThan(0);
  });
});
