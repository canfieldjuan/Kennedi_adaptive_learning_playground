import { describe, expect, it } from 'vitest';
import { LAST_STEP, RUNNER_KINDS, RUNNER_LETTERS, RUNNER_NAME, type RunnerQuestion } from '../../src/modules/learning-runner/runner-questions';
import {
  BUMP_SLOW_T,
  GATE_AHEAD,
  GATE_CLEAR,
  GATE_EVERY,
  FIRST_GATE,
  HURDLE_GAP,
  RIGHTS_PER_STAGE,
  RUN_SPEED,
  RunnerModel,
  type RunnerEvent,
  type RunnerObject,
  type RunnerPorts,
} from '../../src/modules/learning-runner/runner-model';
import type { RunnerLineKey } from '../../src/modules/learning-runner/runner-lines';

const DT = 1 / 60;

interface Row { at: number; question: RunnerQuestion; hint: boolean; crossed: number | null }

interface Harness {
  model: RunnerModel;
  said: RunnerLineKey[][];
  events: RunnerEvent[];
  /** Every gate row, in order, as it was scheduled. */
  rows: Row[];
  /** Every hurdle ever placed. */
  hurdles: RunnerObject[];
  /** What she does at each row: run through the right gate, a wrong one, or stay where she is. */
  plan: 'right' | 'wrong' | 'none';
  /** Jump every hurdle in her lane. */
  hopper: boolean;
  minSpeedAfterStart: number;
  tick(seconds: number): void;
  until(predicate: () => boolean, limit?: number): void;
}

function harness(step: number, seed = 7): Harness {
  const said: RunnerLineKey[][] = [];
  const ports: RunnerPorts = {
    say: (keys) => { said.push([...keys]); return 1.5 * keys.length; },
    stopVoice: () => {},
    sound: () => {},
  };
  const model = new RunnerModel({ seed, step, ports });
  const h: Harness = {
    model, said, events: [], rows: [], hurdles: [], plan: 'right', hopper: false,
    minSpeedAfterStart: Infinity,
    tick(seconds) { for (let i = 0; i < Math.round(seconds / DT); i += 1) step1(); },
    until(predicate, limit = 600) {
      for (let i = 0; i < limit / DT && !predicate(); i += 1) step1();
      if (!predicate()) throw new Error('condition never reached');
    },
  };
  const seenHurdles = new Set<RunnerObject>();
  function track(): void {
    const g = model.gate;
    if (h.rows.at(-1)?.at !== g.at) h.rows.push({ at: g.at, question: g.question, hint: g.hint, crossed: null });
    for (const o of model.objects) {
      if (o.type === 'hurdle' && !seenHurdles.has(o)) { seenHurdles.add(o); h.hurdles.push(o); }
    }
  }
  function step1(): void {
    track();
    const g = model.gate;
    if (g.shown && h.plan !== 'none') {
      const right = g.question.correctIndex - 1;
      model.steerTo(h.plan === 'right' ? right : right === 1 ? 0 : right + 1);
    }
    if (h.hopper) {
      const lane = Math.round(model.player.x);
      const near = model.objects.some((o) => o.type === 'hurdle' && !o.resolved && o.lane === lane && o.at - model.dist < 2.8 && o.at - model.dist > 0);
      if (near) model.act('up');
    }
    const row = h.rows.at(-1)!;
    model.update(DT);
    if (row.at !== model.gate.at) row.crossed = model.drainEvents().reduce((c, e) => (h.events.push(e), e.type === 'right' || e.type === 'wrong' ? e.gate : c), -1);
    else h.events.push(...model.drainEvents());
    if (model.t > 3) h.minSpeedAfterStart = Math.min(h.minSpeedAfterStart, model.speed);
    track();
  }
  return h;
}

const count = (h: Harness, type: RunnerEvent['type']) => h.events.filter((e) => e.type === type).length;

describe('Learning Runner gates', () => {
  it('never stops: she keeps running through every gate row', () => {
    const h = harness(0);
    h.hopper = true;
    h.tick(120);
    expect(count(h, 'right')).toBeGreaterThanOrEqual(6);
    // Only a bump slows her, and only to half speed.
    expect(h.minSpeedAfterStart).toBeGreaterThan(RUN_SPEED * 0.45);
  });

  it('shows a row GATE_AHEAD before it and says the prompt then; rows come every GATE_EVERY', () => {
    const h = harness(0);
    h.until(() => h.events.some((e) => e.type === 'gate'));
    expect(h.model.gate.at - h.model.dist).toBeLessThanOrEqual(GATE_AHEAD);
    expect(h.model.gate.at - h.model.dist).toBeGreaterThan(GATE_AHEAD - 1);
    expect(h.model.gate.at).toBe(FIRST_GATE);
    const q = h.model.gate.question;
    expect(h.said.at(-1)?.at(-1)).toBe(`find.pic.${q.answer}`);
    h.tick(60);
    const ats = h.rows.map((r) => r.at);
    for (let i = 1; i < ats.length; i += 1) expect(ats[i] - ats[i - 1]).toBe(GATE_EVERY);
  });

  it('running through the right gate gives a star and praise', () => {
    const h = harness(0);
    h.until(() => count(h, 'right') === 1);
    const row = h.rows[0];
    expect(row.crossed).toBe(row.question.correctIndex);
    expect(h.model.right).toBe(1);
    expect(h.model.stars).toBeGreaterThanOrEqual(1);
    expect(h.said.some((k) => k[0] === `yes.pic.${row.question.answer}`)).toBe(true);
    expect(h.model.gate.hint).toBe(false);
    // Stars are exactly one per right gate plus what she collected.
    h.tick(60);
    const collected = h.events.reduce((n, e) => n + (e.type === 'star' ? e.value : 0), 0);
    expect(h.model.stars).toBe(h.model.right + collected);
  });

  it('a wrong gate costs nothing; the same question comes back with the right gate glowing', () => {
    const h = harness(0);
    h.plan = 'wrong';
    h.until(() => count(h, 'wrong') === 1);
    const missed = h.rows[0];
    expect(missed.crossed).not.toBe(missed.question.correctIndex);
    expect(h.model.right).toBe(0);
    expect(h.said.at(-1)).toEqual([`that.pic.${missed.question.choices[missed.crossed!]}`]);
    const again = h.model.gate;
    expect(again.hint).toBe(true);
    expect(again.question.answer).toBe(missed.question.answer);
    expect([...again.question.choices].sort()).toEqual([...missed.question.choices].sort());
    expect(again.question.choices[again.question.correctIndex]).toBe(missed.question.answer);
    // Missing again keeps the glow; getting it clears it.
    h.until(() => count(h, 'wrong') === 2);
    expect(h.model.gate.hint).toBe(true);
    h.plan = 'right';
    h.until(() => count(h, 'right') === 1);
    expect(h.model.gate.hint).toBe(false);
    expect(h.model.stars).toBeGreaterThanOrEqual(1);
  });

  it('repeat rows change the order and never put the right gate in one lane three rows running', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const h = harness(seed % 4, seed);
      h.plan = 'wrong';
      h.tick(120);
      expect(h.rows.length).toBeGreaterThan(5);
      for (let i = 1; i < h.rows.length; i += 1) {
        const [a, b] = [h.rows[i - 1], h.rows[i]];
        expect(b.hint).toBe(true);
        expect(b.question.choices, `seed ${seed} row ${i}`).not.toEqual(a.question.choices);
        if (i >= 2) {
          const lanes = [h.rows[i - 2], a, b].map((r) => r.question.correctIndex);
          expect(new Set(lanes).size, `seed ${seed} rows ${i - 2}-${i}: ${lanes}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('staying in one lane is just an answer: wrong rows repeat, right rows move on', () => {
    const h = harness(0);
    h.plan = 'none';
    h.tick(150);
    expect(count(h, 'right') + count(h, 'wrong')).toBe(h.rows.filter((r) => r.crossed !== null).length);
    for (let i = 1; i < h.rows.length; i += 1) {
      const prev = h.rows[i - 1];
      if (prev.crossed === null) continue;
      expect(h.rows[i].hint).toBe(prev.crossed !== prev.question.correctIndex);
    }
  });

  it('every five right gates move her up one stage; the last stage stays', () => {
    const h = harness(0);
    h.until(() => count(h, 'right') === RIGHTS_PER_STAGE - 1);
    expect(h.model.step).toBe(0);
    h.until(() => count(h, 'right') === RIGHTS_PER_STAGE);
    expect(h.model.step).toBe(1);
    expect(h.events.filter((e) => e.type === 'stage')).toEqual([{ type: 'stage', step: 1 }]);
    const top = harness(LAST_STEP);
    top.until(() => count(top, 'right') === RIGHTS_PER_STAGE * 2);
    expect(top.model.step).toBe(LAST_STEP);
    expect(count(top, 'stage')).toBe(0);
  });

  it('introduces a stage\'s newest kind once', () => {
    const h = harness(2);
    h.tick(400);
    const intros = h.said.flat().filter((k) => k === `intro.${RUNNER_KINDS[2]}`);
    expect(intros.length).toBe(1);
  });

  it('has no finish: it keeps running for ten minutes', () => {
    const h = harness(0);
    h.hopper = true;
    h.tick(600);
    expect(h.model.step).toBe(LAST_STEP);
    expect(h.model.objects.length).toBeLessThan(60);
    expect(h.model.drainEvents().length).toBeLessThanOrEqual(200);
  });

  it('is deterministic for a seed', () => {
    const a = harness(3, 42);
    const b = harness(3, 42);
    a.tick(90);
    b.tick(90);
    expect(a.rows.map((r) => r.question)).toEqual(b.rows.map((r) => r.question));
    expect(a.hurdles.map((o) => [o.at, o.lane])).toEqual(b.hurdles.map((o) => [o.at, o.lane]));
  });
});

describe('Learning Runner hurdles and floating stars', () => {
  it('has hurdles from the very first stage', () => {
    const h = harness(0);
    h.tick(20);
    expect(h.hurdles.length).toBeGreaterThan(0);
  });

  it('keeps hurdles fair: away from gate rows, out of the right lane, spaced so a lane is always clear', () => {
    for (const seed of [1, 7, 99, 1234, 98765]) {
      const h = harness(0, seed);
      h.plan = seed % 2 ? 'right' : 'wrong';
      h.tick(300);
      expect(h.hurdles.length).toBeGreaterThan(20);
      const sorted = [...h.hurdles].sort((a, b) => a.at - b.at);
      for (let i = 1; i < sorted.length; i += 1) expect(sorted[i].at - sorted[i - 1].at).toBeGreaterThanOrEqual(HURDLE_GAP);
      for (const o of h.hurdles) {
        for (const r of h.rows) {
          expect(Math.abs(o.at - r.at)).toBeGreaterThanOrEqual(GATE_CLEAR);
          if (o.at < r.at && o.at > r.at - GATE_AHEAD) expect(o.lane).not.toBe(r.question.correctIndex - 1);
        }
      }
    }
  });

  it('a jump clears a hurdle; running into one is a short slowdown that costs nothing', () => {
    const hop = harness(0);
    hop.hopper = true;
    hop.plan = 'none';
    hop.tick(120);
    expect(count(hop, 'hop')).toBeGreaterThan(0);
    expect(count(hop, 'bump')).toBe(0);

    const bump = harness(0);
    bump.plan = 'none';
    bump.until(() => count(bump, 'bump') === 1, 300);
    const stars = bump.model.stars;
    expect(bump.model.slowT).toBe(BUMP_SLOW_T);
    expect(bump.model.bumps).toBe(1);
    bump.tick(BUMP_SLOW_T * 0.8);
    expect(bump.model.speed).toBeLessThan(RUN_SPEED * 0.75);
    bump.tick(0.3);
    expect(bump.model.slowT).toBe(0);
    expect(bump.model.stars).toBeGreaterThanOrEqual(stars);
  });

  it('floating stars are only collected in the air; ground stars only on the ground in her lane', () => {
    const ground = harness(0, 5);
    ground.plan = 'none';
    ground.tick(200);
    const got = ground.events.filter((e): e is Extract<RunnerEvent, { type: 'star' }> => e.type === 'star');
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((e) => !e.high && e.lane === 0)).toBe(true);

    // Jumping under every floating star in her lane collects them.
    const ports: RunnerPorts = { say: () => 1, stopVoice: () => {}, sound: () => {} };
    const m = new RunnerModel({ seed: 5, step: 0, ports });
    const events: RunnerEvent[] = [];
    for (let i = 0; i < 200 / DT; i += 1) {
      const target = m.objects.find((o) => o.type === 'star' && o.high && !o.got && o.at - m.dist > 0 && o.at - m.dist < 2.9);
      if (target) { m.steerTo(target.lane); m.act('up'); }
      m.update(DT);
      events.push(...m.drainEvents());
    }
    const high = events.filter((e): e is Extract<RunnerEvent, { type: 'star' }> => e.type === 'star' && e.high);
    expect(high.length).toBeGreaterThan(0);
    expect(high.some((e) => e.value === 3)).toBe(true);
    expect(high.every((e) => e.value === 1 || e.value === 3)).toBe(true);
  });
});

describe('Learning Runner session-limit stop', () => {
  it('slows to a stop and nothing new comes; steering and jumping do nothing', () => {
    const h = harness(0);
    h.hopper = true;
    h.tick(30);
    const before = { said: h.said.length, rows: h.rows.length, x: h.model.player.target };
    h.model.rest();
    h.events.length = 0;
    h.tick(4);
    expect(h.model.speed).toBe(0);
    const dist = h.model.dist;
    h.model.steerTo(h.model.player.target === 1 ? -1 : 1);
    h.model.act('left');
    h.model.act('up');
    h.tick(30);
    expect(h.model.dist).toBe(dist);
    expect(h.model.player.target).toBe(before.x);
    expect(h.model.player.jumping).toBe(false);
    expect(h.said.length).toBe(before.said);
    expect(h.rows.length).toBe(before.rows);
    expect(h.events.filter((e) => e.type !== 'land')).toEqual([]);
  });

  it('a model that starts resting never moves', () => {
    const h = harness(0);
    h.model.rest();
    h.tick(20);
    expect(h.model.dist).toBe(0);
    expect(h.events.filter((e) => e.type === 'gate')).toEqual([]);
  });
});

describe('Learning Runner spelling turn', () => {
  const LETTER_STEP = RUNNER_KINDS.indexOf('letter');

  it.each([3, 7, 11, 19, 23])('seed %i: a letter row spells her name in order, then something else', (seed) => {
    const h = harness(LETTER_STEP, seed);
    h.hopper = true;
    h.until(() => h.said.some((k) => k.includes('spelled')));
    h.tick(GATE_EVERY / RUN_SPEED + 1);
    const first = h.rows.findIndex((r) => r.question.spell !== undefined);
    const turn = h.rows.slice(first, first + RUNNER_NAME.length);
    expect(turn.map((r) => r.question.spell)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(turn.map((r) => r.question.answer)).toEqual([...RUNNER_NAME]);
    for (const r of turn) {
      const q = r.question;
      expect(q.kind).toBe('letter');
      expect(q.choices[q.correctIndex]).toBe(q.answer);
      expect(new Set(q.choices).size).toBe(3);
      for (const c of q.choices) expect(RUNNER_LETTERS).toContain(c);
    }
    // "Let's spell your name!" then "Find the K!" as the first row shows.
    const prompts = h.events.filter((e): e is Extract<RunnerEvent, { type: 'prompt' }> => e.type === 'prompt');
    const firstPrompt = prompts.find((p) => p.keys.at(-1) === 'find.letter.K');
    expect(firstPrompt?.keys).toEqual(['intro.letter', 'find.letter.K']);
    // The last letter closes with "You spelled Kennedi!" instead of "Yes! The letter I!".
    const closing = h.said.findIndex((k) => k.includes('spelled'));
    expect(h.said[closing]).toEqual(['spelled']);
    expect(h.said.slice(0, closing).some((k) => k.includes('yes.letter.I'))).toBe(false);
    // The row after the turn is not another spelling turn.
    expect(h.rows[first + RUNNER_NAME.length].question.kind).not.toBe('letter');
    // The lane rule holds through the turn.
    const lanes = h.rows.map((r) => r.question.correctIndex);
    for (let i = 2; i < lanes.length; i += 1) expect(lanes[i - 2] === lanes[i - 1] && lanes[i - 1] === lanes[i]).toBe(false);
  });

  it.each([0, 2])('a wrong letter %i asks the same letter again in a new order with the glow; the turn carries on', (at) => {
    const h = harness(LETTER_STEP, 3);
    h.hopper = true;
    // The row is scheduled before it shows; she only steers once it shows.
    h.until(() => h.model.gate.question.spell === at && !h.model.gate.shown);
    const wrongsBefore = count(h, 'wrong');
    h.plan = 'wrong';
    h.until(() => count(h, 'wrong') === wrongsBefore + 1);
    h.plan = 'right';
    const missed = h.rows.at(-2)!.question;
    const again = h.model.gate;
    expect(missed.spell).toBe(at);
    expect(again.question.spell).toBe(at);
    expect(again.question.answer).toBe(RUNNER_NAME[at]);
    expect(again.hint).toBe(true);
    // The same three letters, in a new order.
    expect([...again.question.choices].sort()).toEqual([...missed.choices].sort());
    expect(again.question.choices).not.toEqual(missed.choices);
    expect(h.said.at(-1)?.[0]).toMatch(/^that\.letter\./);
    h.until(() => h.said.some((k) => k.includes('spelled')));
    const spells = h.rows.map((r) => r.question.spell).filter((x) => x !== undefined);
    const expected = [0, 1, 2, 3, 4, 5, 6];
    expected.splice(at, 0, at);
    expect(spells).toEqual(expected);
    // The repeat row is not a new turn, so no second intro.
    expect(h.said.filter((k) => k.includes('intro.letter'))).toHaveLength(1);
  });

  it('a spelling turn is never followed by another (25 seeds)', () => {
    for (let seed = 100; seed < 125; seed += 1) {
      const h = harness(LETTER_STEP, seed);
      h.hopper = true;
      h.until(() => h.said.some((k) => k.includes('spelled')));
      h.until(() => h.model.gate.question.spell === undefined || h.model.gate.question.spell === 0);
      expect(h.model.gate.question.kind, `seed ${seed}`).not.toBe('letter');
    }
  });

  it('says "Let\'s spell your name!" at the start of every spelling turn', () => {
    const h = harness(LETTER_STEP, 7);
    h.hopper = true;
    h.until(() => h.said.filter((k) => k.includes('spelled')).length === 2, 1500);
    expect(h.said.filter((k) => k.includes('intro.letter')).length).toBe(2);
  });
});

describe('Learning Runner pause', () => {
  it('after a pause, the prompt of the row on the track is said again', () => {
    const h = harness(0);
    h.until(() => h.model.gate.shown);
    const q = h.model.gate.question;
    const before = h.said.length;
    expect(h.model.repeatPrompt()).toBe(true);
    expect(h.said.slice(before)).toEqual([[`find.pic.${q.answer}`]]);
  });

  it('with no row on the track, or in the quiet stop, nothing is said', () => {
    const h = harness(0);
    h.until(() => h.model.gate.shown);
    h.until(() => !h.model.gate.shown);
    let before = h.said.length;
    expect(h.model.repeatPrompt()).toBe(false);
    expect(h.said.length).toBe(before);
    h.until(() => h.model.gate.shown);
    h.model.rest();
    before = h.said.length;
    expect(h.model.repeatPrompt()).toBe(false);
    expect(h.said.length).toBe(before);
  });
});

