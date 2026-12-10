/**
 * Learning Runner model: one run, DOM-free and deterministic for a seed.
 *
 * She runs down three lanes collecting stars. About every 15 s the runner
 * stops in front of three walls and the voice asks a question; she picks a
 * wall. A wrong wall dims and she tries again; nothing is ever taken away.
 * After five right answers the run celebrates and finishes.
 *
 * The screen owns drawing, input and sound. It advances the model with
 * `update(dt)`, forwards input with `act` and `choose`, and plays what the
 * model asks for through `ports` and the drained events.
 */

import { nextLadderStep } from './runner-ladder';
import { generateQuestion, introKeyFor, lineKeyFor, RUNNER_KINDS, type RunnerQuestion } from './runner-questions';
import type { RunnerLineKey } from './runner-lines';

// Track units and seconds.
export const SPAWN_AHEAD = 60;
export const RUN_SPEED = 8;
export const FIRST_STOP = 6;
export const STOP_EVERY = 14;
/** A stop waits until no unresolved block is this close ahead. */
export const STOP_CLEAR = 16;
/** A block must pass her at least this long before the next stop is due. */
export const BLOCK_STOP_MARGIN = 1.5;
export const APPROACH_T = 1.1;
export const GO_T = 0.45;
export const BOUNCE_T = 0.6;
export const DONE_T = 0.9;
/** Help while she thinks: the prompt repeats at 8 s, then every 12 s; the right wall glows at 16 s. */
export const REPEAT_FIRST = 8;
export const REPEAT_EVERY = 12;
export const HINT_AT = 16;
export const BUMP_SLOW_T = 1;
export const STOPS_PER_RUN = 5;
/** Least time the finish celebration lasts before the finish screen. */
export const CELEBRATE_T = 2.6;
const GRAVITY = 12;
const JUMP_V = 4.3;
/** Height that clears a block or reaches a floating star. */
const CLEAR_H = 0.35;

export type RunnerSound = 'start' | 'lane' | 'jump' | 'land' | 'star' | 'go' | 'right' | 'boing' | 'hop' | 'level';

export interface RunnerPorts {
  /** Say these lines in order, cutting off anything still playing. Returns how long they take, in seconds. */
  say(keys: readonly RunnerLineKey[]): number;
  stopVoice(): void;
  sound(id: RunnerSound): void;
}

export type RunnerEvent =
  | { type: 'stop'; question: RunnerQuestion }
  | { type: 'prompt'; keys: RunnerLineKey[] }
  | { type: 'repeat' }
  | { type: 'hint' }
  | { type: 'pick'; wall: number }
  | { type: 'refused'; wall: number }
  | { type: 'right'; wall: number }
  | { type: 'wrong'; wall: number; keys: RunnerLineKey[] }
  | { type: 'star'; lane: number; high: boolean; value: number }
  | { type: 'bump'; lane: number }
  | { type: 'hop'; lane: number }
  | { type: 'land' }
  | { type: 'celebrate' }
  | { type: 'finished' };

export type WallState = 'idle' | 'out' | 'gone' | 'leave';
export type StopPhase = 'approach' | 'ready' | 'going' | 'bounce' | 'done';
export type RunPhase = 'running' | 'celebrating' | 'finished';

export interface RunnerStop {
  question: RunnerQuestion;
  phase: StopPhase;
  /** Seconds in the current phase. */
  t: number;
  pick: number;
  /** Seconds she has been thinking since the prompt ended (resets after a wrong pick). */
  waitT: number;
  promptEndsAt: number;
  nextRepeat: number;
  hint: boolean;
  walls: [WallState, WallState, WallState];
}

export interface RunnerObject {
  type: 'star' | 'block';
  /** Track distance where it sits. */
  at: number;
  lane: -1 | 0 | 1;
  high: boolean;
  got: boolean;
  resolved: boolean;
  /** Seconds since it started fading out (0 = not fading). */
  fade: number;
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
  /** Ladder step this run starts at. */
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
  readonly step: number;
  readonly player: RunnerPlayer = { x: 0, target: 0, h: 0, vy: 0, jumping: false };
  phase: RunPhase = 'running';
  /** Stars this run: one per right answer plus the ones she runs into. Not stored. */
  stars = 0;
  right = 0;
  wrongs = 0;
  bumps = 0;
  /** Seconds of bump slowdown left. */
  slowT = 0;
  t = 0;
  dist = 0;
  speed = 0;
  stop: RunnerStop | null = null;
  objects: RunnerObject[] = [];

  private readonly random: () => number;
  private readonly ports: RunnerPorts;
  private readonly introduced = new Set<string>();
  private readonly recentLanes: number[] = [];
  private previous: RunnerQuestion | null = null;
  private runT = 0;
  private nextStopIn = FIRST_STOP;
  private starIn = 0.5;
  private blockIn = 3;
  private finishAt = Infinity;
  private events: RunnerEvent[] = [];

  constructor(options: RunnerOptions) {
    this.random = mulberry32(options.seed);
    this.ports = options.ports;
    this.step = Math.max(0, Math.min(RUNNER_KINDS.length - 1, Math.floor(options.step)));
    this.ports.sound('start');
    this.ports.say(['start']);
  }

  /** Ladder step to store once the run has finished. */
  get nextStep(): number {
    return nextLadderStep(this.step);
  }

  drainEvents(): RunnerEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Left/right steer; up jumps while running, or picks the wall in her lane at a stop. */
  act(action: RunnerAction): void {
    if (this.phase === 'finished') return;
    const s = this.stop;
    if (s && s.phase !== 'ready' && s.phase !== 'bounce') return;
    if (action === 'left' || action === 'right') {
      const target = laneOf(this.player.target + (action === 'left' ? -1 : 1));
      if (target !== this.player.target) {
        this.player.target = target;
        this.ports.sound('lane');
      }
      return;
    }
    if (s) {
      if (s.phase === 'ready') this.choose(this.player.target + 1);
      return;
    }
    this.jump(JUMP_V, 'jump');
  }

  /** She picked wall `wall` (0..2). Only counts while the walls are ready and that wall is still in play. */
  choose(wall: number): boolean {
    const s = this.stop;
    if (this.phase === 'finished' || !s || s.phase !== 'ready' || !Number.isInteger(wall) || wall < 0 || wall > 2) {
      return false;
    }
    if (s.walls[wall] !== 'idle') {
      this.emit({ type: 'refused', wall });
      return false;
    }
    s.pick = wall;
    s.phase = 'going';
    s.t = 0;
    this.player.target = laneOf(wall - 1);
    this.jump(JUMP_V * 0.7, null);
    this.ports.stopVoice();
    this.ports.sound('go');
    this.emit({ type: 'pick', wall });
    return true;
  }

  update(dt: number): void {
    this.t += dt;
    this.movePlayer(dt);

    if (this.phase === 'running') {
      if (this.stop) this.stopStep(dt);
      else this.spawnStep(dt);
    } else if (this.phase === 'celebrating' && this.t >= this.finishAt) {
      this.phase = 'finished';
      this.emit({ type: 'finished' });
    }

    let target = this.phase === 'running' ? RUN_SPEED : this.phase === 'celebrating' ? RUN_SPEED / 2 : 0;
    if (this.stop && this.stop.phase !== 'done') target = 0;
    if (this.slowT > 0) {
      this.slowT = Math.max(0, this.slowT - dt);
      target *= 0.5;
    }
    this.speed += (target - this.speed) * (1 - Math.exp(-dt * (this.stop ? 5 : 2.5)));
    if (target === 0 && this.speed < 0.05) this.speed = 0;
    this.dist += this.speed * dt;

    if (this.phase === 'running' && !this.stop) this.collide();

    for (const o of this.objects) if (o.fade > 0) o.fade += dt;
    this.objects = this.objects.filter((o) => o.at - this.dist > -4 && !o.got && !(o.fade > 0.4));
  }

  private emit(event: RunnerEvent): void {
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  private jump(velocity: number, sound: RunnerSound | null): void {
    const p = this.player;
    if (p.jumping) return;
    p.jumping = true;
    p.vy = velocity;
    if (sound) this.ports.sound(sound);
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

  private beginStop(): void {
    const question = generateQuestion(this.step, this.random, this.recentLanes, this.previous);
    this.recentLanes.push(question.correctIndex);
    if (this.recentLanes.length > 2) this.recentLanes.shift();
    this.previous = question;
    this.stop = {
      question,
      phase: 'approach',
      t: 0,
      pick: -1,
      waitT: 0,
      promptEndsAt: Infinity,
      nextRepeat: REPEAT_FIRST,
      hint: false,
      walls: ['idle', 'idle', 'idle'],
    };
    // Clear the stage: far stars would otherwise show through the walls.
    for (const o of this.objects) if (o.type === 'star' && o.fade === 0) o.fade = 0.001;
    this.emit({ type: 'stop', question });
  }

  private stopStep(dt: number): void {
    const s = this.stop as RunnerStop;
    const q = s.question;
    s.t += dt;
    if (s.phase === 'approach') {
      if (s.t < APPROACH_T) return;
      s.phase = 'ready';
      s.t = 0;
      const keys: RunnerLineKey[] = [];
      if (q.kind === RUNNER_KINDS[this.step] && !this.introduced.has(q.kind)) {
        keys.push(introKeyFor(q.kind));
        this.introduced.add(q.kind);
      }
      keys.push(lineKeyFor(q.kind, 'find', q.answer));
      s.promptEndsAt = this.t + this.ports.say(keys);
      this.emit({ type: 'prompt', keys });
    } else if (s.phase === 'ready' || s.phase === 'bounce') {
      if (s.phase === 'bounce' && s.t >= BOUNCE_T) {
        s.phase = 'ready';
        s.t = 0;
      }
      if (this.t < s.promptEndsAt) return;
      s.waitT += dt;
      if (s.waitT >= HINT_AT && !s.hint) {
        s.hint = true;
        this.emit({ type: 'hint' });
      }
      if (s.waitT >= s.nextRepeat) {
        this.ports.say([lineKeyFor(q.kind, 'find', q.answer)]);
        s.nextRepeat += REPEAT_EVERY;
        this.emit({ type: 'repeat' });
      }
    } else if (s.phase === 'going') {
      if (s.t >= GO_T) this.resolvePick(s);
    } else if (s.t >= DONE_T) {
      this.stop = null;
      if (this.right >= STOPS_PER_RUN) {
        this.phase = 'celebrating';
        return;
      }
      this.runT = 0;
      this.nextStopIn = STOP_EVERY + this.random() * 2;
    }
  }

  private resolvePick(s: RunnerStop): void {
    const q = s.question;
    const wall = s.pick;
    if (wall === q.correctIndex) {
      s.walls = s.walls.map((_, i) => (i === wall ? 'gone' : 'leave')) as RunnerStop['walls'];
      this.right += 1;
      this.stars += 1;
      this.ports.sound('right');
      const keys: RunnerLineKey[] = [lineKeyFor(q.kind, 'yes', q.answer)];
      if (this.right >= STOPS_PER_RUN) {
        keys.push('five');
        this.ports.sound('level');
        this.emit({ type: 'celebrate' });
      }
      const sayT = this.ports.say(keys);
      if (this.right >= STOPS_PER_RUN) this.finishAt = this.t + Math.max(CELEBRATE_T, sayT);
      this.emit({ type: 'right', wall });
      s.phase = 'done';
      s.t = 0;
      return;
    }
    s.walls[wall] = 'out';
    this.wrongs += 1;
    this.ports.sound('boing');
    const keys = [lineKeyFor(q.kind, 'that', q.choices[wall]), lineKeyFor(q.kind, 'find', q.answer)];
    s.promptEndsAt = this.t + this.ports.say(keys);
    s.waitT = 0;
    s.nextRepeat = REPEAT_FIRST;
    this.emit({ type: 'wrong', wall, keys });
    s.phase = 'bounce';
    s.t = 0;
  }

  private clearOf(at: number, gap: number, type: RunnerObject['type']): boolean {
    return !this.objects.some((o) => o.type === type && Math.abs(o.at - at) < gap);
  }

  private addObject(type: RunnerObject['type'], at: number, lane: -1 | 0 | 1, high = false): void {
    this.objects.push({ type, at, lane, high, got: false, resolved: false, fade: 0 });
  }

  private spawnStep(dt: number): void {
    this.runT += dt;
    const blockNear = this.objects.some(
      (o) => o.type === 'block' && !o.resolved && o.at - this.dist > -1 && o.at - this.dist < STOP_CLEAR
    );
    if (this.runT >= this.nextStopIn && !blockNear) {
      this.beginStop();
      return;
    }
    const at = this.dist + SPAWN_AHEAD;
    const travel = SPAWN_AHEAD / RUN_SPEED;
    if (this.step >= 2) {
      this.blockIn -= dt;
      if (this.blockIn <= 0) {
        // Only blocks that will have passed her well before the next stop.
        if (
          this.runT + travel < this.nextStopIn - BLOCK_STOP_MARGIN &&
          this.clearOf(at, 12, 'block') &&
          this.clearOf(at, 5, 'star')
        ) {
          this.addObject('block', at, laneOf(Math.floor(this.random() * 3) - 1));
          this.blockIn = 3.5 + this.random() * 1.5;
        } else {
          this.blockIn = 0.4;
        }
      }
    }
    this.starIn -= dt;
    if (this.starIn <= 0) {
      if (this.clearOf(at, 7, 'block') && this.clearOf(at + 2.4, 7, 'block')) {
        const lane = laneOf(Math.floor(this.random() * 3) - 1);
        if (this.step >= 1 && this.random() < 0.25) {
          this.addObject('star', at + 2, lane, true);
        } else {
          for (let i = 0; i < 4; i += 1) this.addObject('star', at + i * 1.6, lane);
        }
        this.starIn = 1.6 + this.random();
      } else {
        this.starIn = 0.4;
      }
    }
  }

  private collide(): void {
    const p = this.player;
    for (const o of this.objects) {
      const z = o.at - this.dist;
      if (o.type === 'block') {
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
      } else if (!o.got && o.fade === 0 && z <= 0.3 && z > -1.5) {
        const reach = o.high ? p.h > CLEAR_H : p.h < 1.0;
        if (Math.abs(o.lane - p.x) < 0.5 && reach) {
          o.got = true;
          const value = o.high ? 3 : 1;
          this.stars += value;
          this.ports.sound('star');
          this.emit({ type: 'star', lane: o.lane, high: o.high, value });
        }
      }
    }
  }
}
