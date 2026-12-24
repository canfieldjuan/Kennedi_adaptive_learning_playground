/**
 * Learning Runner model: DOM-free and deterministic for a seed.
 *
 * She runs down three lanes and never stops for a question. About every 15 s
 * a row of three gates comes toward her and the voice asks a question; the
 * lane she is in when she crosses the row is her answer. A wrong gate pops and
 * the same question comes back on the next row with the right gate glowing.
 * Soft hurdles can be jumped or dodged; some stars float and need a jump.
 * Every five right gates move her up one stage. There is no finish: the run
 * goes on until the screen is closed.
 *
 * The screen owns drawing, input and sound. It advances the model with
 * `update(dt)`, forwards input with `act` and `steerTo`, and plays what the
 * model asks for through `ports` and the drained events.
 */

import { nextLadderStep } from './runner-ladder';
import { generateQuestion, introKeyFor, lineKeyFor, repeatQuestion, RUNNER_KINDS, RUNNER_NAME, spellingQuestion, type RunnerQuestion } from './runner-questions';
import type { RunnerLineKey } from './runner-lines';

// Track units and seconds.
export const SPAWN_AHEAD = 60;
export const RUN_SPEED = 8;
/** Track distance from the start to the first gate row, and between rows (about 15 s of running). */
export const FIRST_GATE = 56;
export const GATE_EVERY = 120;
/** A gate row appears this far ahead of her (about 6 s at full speed). */
export const GATE_AHEAD = 48;
/** No hurdle within this much track (1.5 s of running) before or after a gate row. */
export const GATE_CLEAR = 12;
/** Least track between two hurdles, so there is always time to land and a clear lane. */
export const HURDLE_GAP = 14;
export const BUMP_SLOW_T = 1;
/** Right gates per stage. */
export const RIGHTS_PER_STAGE = 5;
const GRAVITY = 12;
const JUMP_V = 4.3;
/** Highest a jump lifts her feet, in track units. */
export const JUMP_TOP = (JUMP_V * JUMP_V) / (2 * GRAVITY);
/** Height that clears a hurdle or reaches a floating star. */
export const CLEAR_H = 0.35;

export type RunnerSound = 'start' | 'lane' | 'jump' | 'land' | 'star' | 'right' | 'boing' | 'hop';

export interface RunnerPorts {
  /** Say these lines in order, cutting off anything still playing. Returns how long they take, in seconds. */
  say(keys: readonly RunnerLineKey[]): number;
  stopVoice(): void;
  sound(id: RunnerSound): void;
}

export type RunnerEvent =
  | { type: 'gate'; question: RunnerQuestion; hint: boolean }
  | { type: 'prompt'; keys: RunnerLineKey[] }
  | { type: 'right'; gate: number }
  | { type: 'wrong'; gate: number; keys: RunnerLineKey[] }
  | { type: 'stage'; step: number }
  | { type: 'star'; lane: number; high: boolean; value: number }
  | { type: 'bump'; lane: number }
  | { type: 'hop'; lane: number }
  | { type: 'land' };

export interface RunnerGateRow {
  question: RunnerQuestion;
  /** Track distance where the row stands. */
  at: number;
  /** The right gate glows: this row repeats a question she missed. */
  hint: boolean;
  /** True once the row is on the track (the prompt has been said). */
  shown: boolean;
  /** Gate she ran through, once she has crossed the row. */
  crossed: number | null;
}

export interface RunnerObject {
  type: 'star' | 'hurdle';
  /** Track distance where it sits. */
  at: number;
  lane: -1 | 0 | 1;
  /** Floats at jump height: only collected while she is in the air. */
  high: boolean;
  /** A big sparkle star (worth 3). */
  big: boolean;
  got: boolean;
  resolved: boolean;
}

export interface RunnerPlayer {
  /** Lane position, -1..1, easing toward `target`. */
  x: number;
  target: -1 | 0 | 1;
  h: number;
  vy: number;
  jumping: boolean;
}

export type RunnerAction = 'left' | 'right' | 'up';

export interface RunnerOptions {
  seed: number;
  /** Ladder step (stage) this visit starts at. */
  step: number;
  ports: RunnerPorts;
}

const MAX_EVENTS = 200;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function laneOf(value: number): -1 | 0 | 1 {
  return Math.max(-1, Math.min(1, Math.round(value))) as -1 | 0 | 1;
}

export class RunnerModel {
  readonly player: RunnerPlayer = { x: 0, target: 0, h: 0, vy: 0, jumping: false };
  /** Current stage (ladder step); moves up every five right gates. */
  step: number;
  /** Stars this visit: one per right gate plus the ones she collects. Not stored. */
  stars = 0;
  right = 0;
  wrongs = 0;
  bumps = 0;
  /** Seconds of bump slowdown left. */
  slowT = 0;
  /** The parent session limit was reached: she slows to a stop and nothing new comes. */
  resting = false;
  t = 0;
  dist = 0;
  speed = 0;
  /** The next gate row, scheduled ahead of time so hurdles can keep clear of it. */
  gate: RunnerGateRow;
  objects: RunnerObject[] = [];

  private readonly random: () => number;
  private readonly ports: RunnerPorts;
  private readonly introduced = new Set<string>();
  private readonly recentLanes: number[] = [];
  private previous: RunnerQuestion | null = null;
  /** The letter of her name the spelling turn is on, or null outside a turn. */
  private spellAt: number | null = null;
  /** The last turn was a spelling turn, so the next row is something else. */
  private justSpelled = false;
  private rightsThisStage = 0;
  /** Track distance up to which stars and hurdles have been placed. */
  private placedTo = 0;
  private events: RunnerEvent[] = [];

  constructor(options: RunnerOptions) {
    this.random = mulberry32(options.seed);
    this.ports = options.ports;
    this.step = Math.max(0, Math.min(RUNNER_KINDS.length - 1, Math.floor(options.step)));
    this.gate = this.scheduleGate(FIRST_GATE, null);
    this.placedTo = 4;
    this.ports.sound('start');
    this.ports.say(['start']);
  }

  drainEvents(): RunnerEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** The parent session limit was reached: slow to a quiet stop. No new rows, prompts, stars or hurdles. */
  rest(): void {
    this.resting = true;
  }

  /** After a pause: say the prompt of the row on the track again, if there is one. Returns whether it did. */
  repeatPrompt(): boolean {
    const g = this.gate;
    if (this.resting || !g.shown) return false;
    const keys = [lineKeyFor(g.question.kind, 'find', g.question.answer)];
    this.ports.say(keys);
    this.emit({ type: 'prompt', keys });
    return true;
  }

  /** Left/right steer one lane; up jumps. */
  act(action: RunnerAction): void {
    if (this.resting) return;
    if (action === 'up') {
      this.jump();
      return;
    }
    this.steerTo(laneOf(this.player.target + (action === 'left' ? -1 : 1)));
  }

  /** Steer straight to a lane (a tap on a gate or a lane). */
  steerTo(lane: number): void {
    if (this.resting || !Number.isInteger(lane) || lane < -1 || lane > 1) return;
    const target = lane as -1 | 0 | 1;
    if (target === this.player.target) return;
    this.player.target = target;
    this.ports.sound('lane');
  }

  update(dt: number): void {
    this.t += dt;
    this.movePlayer(dt);

    let target = this.resting ? 0 : RUN_SPEED;
    if (this.slowT > 0) {
      this.slowT = Math.max(0, this.slowT - dt);
      target *= 0.5;
    }
    this.speed += (target - this.speed) * (1 - Math.exp(-dt * 2.5));
    if (this.resting && this.speed < 0.05) this.speed = 0;
    this.dist += this.speed * dt;
    if (this.resting) return;

    this.showGate();
    this.place();
    this.collide();
    this.crossGate();

    this.objects = this.objects.filter((o) => o.at - this.dist > -4 && !o.got);
  }

  private emit(event: RunnerEvent): void {
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  private jump(): void {
    const p = this.player;
    if (p.jumping) return;
    p.jumping = true;
    p.vy = JUMP_V;
    this.ports.sound('jump');
  }

  private movePlayer(dt: number): void {
    const p = this.player;
    p.x += (p.target - p.x) * (1 - Math.exp(-dt * 13));
    if (!p.jumping) return;
    p.vy -= GRAVITY * dt;
    p.h += p.vy * dt;
    if (p.h <= 0) {
      p.h = 0;
      p.vy = 0;
      p.jumping = false;
      this.ports.sound('land');
      this.emit({ type: 'land' });
    }
  }

  /** Pick the next row's question now, so the track ahead of it can be kept fair. */
  private scheduleGate(at: number, repeat: RunnerQuestion | null): RunnerGateRow {
    let question: RunnerQuestion;
    if (repeat) {
      // Same answer and choices, new order, so she has to look again.
      question = repeatQuestion(repeat, this.random, this.recentLanes);
    } else if (this.spellAt !== null) {
      question = spellingQuestion(this.spellAt, this.random, this.recentLanes);
    } else {
      question = generateQuestion(this.step, this.random, this.recentLanes, this.previous, this.justSpelled ? 'letter' : undefined);
      this.justSpelled = false;
      if (question.kind === 'letter') {
        // A letter row starts a spelling turn: her name, in order.
        this.spellAt = 0;
        question = spellingQuestion(0, this.random, this.recentLanes);
      }
      this.previous = question;
    }
    this.recentLanes.push(question.correctIndex);
    if (this.recentLanes.length > 2) this.recentLanes.shift();
    return { question, at, hint: repeat !== null, shown: false, crossed: null };
  }

  private showGate(): void {
    const g = this.gate;
    if (g.shown || g.at - this.dist > GATE_AHEAD) return;
    g.shown = true;
    const q = g.question;
    const keys: RunnerLineKey[] = [];
    if (q.spell === 0 && !g.hint) {
      // Every spelling turn starts with "Let's spell your name!".
      keys.push(introKeyFor('letter'));
    } else if (q.kind !== 'letter' && q.kind === RUNNER_KINDS[this.step] && !this.introduced.has(q.kind)) {
      keys.push(introKeyFor(q.kind));
      this.introduced.add(q.kind);
    }
    keys.push(lineKeyFor(q.kind, 'find', q.answer));
    this.ports.say(keys);
    this.emit({ type: 'gate', question: q, hint: g.hint });
    this.emit({ type: 'prompt', keys });
  }

  private crossGate(): void {
    const g = this.gate;
    if (g.at - this.dist > 0) return;
    const q = g.question;
    const gate = laneOf(this.player.x) + 1;
    g.crossed = gate;
    let repeat: RunnerQuestion | null = null;
    if (gate === q.correctIndex) {
      this.right += 1;
      this.stars += 1;
      this.ports.sound('right');
      const last = q.spell === RUNNER_NAME.length - 1;
      this.ports.say([last ? 'spelled' : lineKeyFor(q.kind, 'yes', q.answer)]);
      if (q.spell !== undefined) {
        this.spellAt = last ? null : q.spell + 1;
        this.justSpelled = last;
      }
      this.emit({ type: 'right', gate });
      this.rightsThisStage += 1;
      if (this.rightsThisStage >= RIGHTS_PER_STAGE) {
        this.rightsThisStage = 0;
        const next = nextLadderStep(this.step);
        if (next !== this.step) {
          this.step = next;
          this.emit({ type: 'stage', step: next });
        }
      }
    } else {
      this.wrongs += 1;
      this.ports.sound('boing');
      const keys = [lineKeyFor(q.kind, 'that', q.choices[gate as 0 | 1 | 2])];
      this.ports.say(keys);
      this.emit({ type: 'wrong', gate, keys });
      repeat = q;
    }
    this.gate = this.scheduleGate(g.at + GATE_EVERY, repeat);
  }

  private hurdleFits(at: number, lane: -1 | 0 | 1): boolean {
    const g = this.gate;
    if (Math.abs(at - g.at) < GATE_CLEAR) return false;
    // Keep the right gate's lane open all the way in.
    if (at < g.at && at > g.at - GATE_AHEAD && lane === g.question.correctIndex - 1) return false;
    // The row after this one is placed GATE_EVERY on; keep clear of it too.
    if (Math.abs(at - (g.at + GATE_EVERY)) < GATE_CLEAR) return false;
    return !this.objects.some(
      (o) => (o.type === 'hurdle' && Math.abs(o.at - at) < HURDLE_GAP) || (o.type === 'star' && Math.abs(o.at - at) < 3)
    );
  }

  /** Lay stars and hurdles along the track up to SPAWN_AHEAD in front of her. */
  private place(): void {
    const horizon = this.dist + SPAWN_AHEAD;
    while (this.placedTo < horizon) {
      const at = this.placedTo;
      const lane = laneOf(Math.floor(this.random() * 3) - 1);
      const roll = this.random();
      let used = 6 + this.random() * 6;
      if (roll < 0.35 && this.hurdleFits(at, lane)) {
        this.add('hurdle', at, lane);
      } else if (roll < 0.6 && Math.abs(at + 1 - this.gate.at) > 6) {
        // Something to jump for: a floating star, now and then a big one.
        this.add('star', at + 1, lane, true, this.random() < 0.3);
      } else if (Math.abs(at - this.gate.at) > 8 && Math.abs(at + 5 - this.gate.at) > 8) {
        for (let i = 0; i < 4; i += 1) this.add('star', at + i * 1.6, lane);
        used = Math.max(used, 8);
      }
      this.placedTo += used;
    }
  }

  private add(type: RunnerObject['type'], at: number, lane: -1 | 0 | 1, high = false, big = false): void {
    if (type === 'star' && this.objects.some((o) => o.type === 'hurdle' && o.lane === lane && Math.abs(o.at - at) < 3)) return;
    this.objects.push({ type, at, lane, high, big, got: false, resolved: false });
  }

  private collide(): void {
    const p = this.player;
    for (const o of this.objects) {
      const z = o.at - this.dist;
      if (o.type === 'hurdle') {
        if (o.resolved || z > 0) continue;
        o.resolved = true;
        if (Math.abs(o.lane - p.x) >= 0.6) continue;
        if (p.h > CLEAR_H) {
          this.ports.sound('hop');
          this.emit({ type: 'hop', lane: o.lane });
        } else {
          this.bumps += 1;
          this.slowT = BUMP_SLOW_T;
          this.ports.sound('boing');
          this.emit({ type: 'bump', lane: o.lane });
        }
      } else if (!o.got && z <= 0.3 && z > -1.5) {
        const reach = o.high ? p.h > CLEAR_H : p.h < 1.0;
        if (Math.abs(o.lane - p.x) < 0.5 && reach) {
          o.got = true;
          const value = o.big ? 3 : 1;
          this.stars += value;
          this.ports.sound('star');
          this.emit({ type: 'star', lane: o.lane, high: o.high, value });
        }
      }
    }
  }
}
