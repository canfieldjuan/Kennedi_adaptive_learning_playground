/**
 * Learning Runner screen: canvas, controls and voice. The run goes on until Home.
 * Rules live in runner-model.ts; drawing in runner-art.ts.
 *
 * Voice goes through the app's speech service (the parent's voice choice and
 * speech switch apply); sounds go through the app's audio service.
 */

import type { AudioServiceInterface, SpeechServiceInterface } from '../../types/runtime';
import { choiceLabel, RunnerView, type Rect } from './runner-art';
import { readLadderStep, saveLadderStep } from './runner-ladder';
import { RUNNER_LINES, type RunnerLineKey } from './runner-lines';
import { RunnerModel, type RunnerAction, type RunnerPorts, type RunnerSound } from './runner-model';
import './learning-runner.css';

const STEP = 1 / 60;
const MAX_STEPS = 5;
const LINE_GAP = 0.25;
const KEYS: Record<string, RunnerAction> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', Space: 'up', Enter: 'up',
};
/** The app has two child-safe cues; the rest of the runner's sounds stay silent for now. */
const SOUND_CUES: Partial<Record<RunnerSound, string>> = {
  right: 'soft_chime',
  boing: 'soft_boing',
};

/** Seconds a line takes to say, estimated from its length. */
export function estimateLineSeconds(text: string): number {
  return Math.max(0.6, text.length * 0.075);
}

interface RunnerDebug {
  advance(seconds: number): void;
  model(): RunnerModel;
  /** Where the gates of the row ahead were last drawn. */
  gateRects(): Array<Rect | null>;
  /** Stop real-time stepping (drawing and input still work); tests then move time with advance(). */
  freeze(on: boolean): void;
}

let dispose: (() => void) | undefined;
let shownModel: RunnerModel | undefined;

export function destroyLearningRunner(): void {
  dispose?.();
  dispose = undefined;
  shownModel = undefined;
}

/** Whether the runner on screen has come to its quiet stop. Resting is not play, for the session clock. */
export function isLearningRunnerResting(): boolean {
  return shownModel?.resting ?? false;
}

function place(el: HTMLElement, r: Rect): void {
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.w}px`;
  el.style.height = `${r.h}px`;
}

/** localStorage, or nothing when the browser blocks it (the ladder then starts at 0). */
const ladderStore = {
  getItem(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  setItem(key: string, value: string): void {
    try { window.localStorage.setItem(key, value); } catch { /* blocked: nothing saved */ }
  },
};

function seedFromUrl(): number {
  const raw = new URLSearchParams(window.location.search).get('seed');
  return raw !== null && /^\d+$/.test(raw) ? Number(raw) >>> 0 : (Math.random() * 4294967296) >>> 0;
}

export function renderLearningRunner(
  parent: HTMLElement,
  speech: SpeechServiceInterface,
  audio: AudioServiceInterface,
  /** True once the parent session limit is reached; the runner then slows to a quiet stop. */
  sessionOver: () => boolean = () => false
): void {
  const game = document.createElement('main');
  game.className = 'runner-game';
  game.setAttribute('aria-label', 'Learning Runner');
  game.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="runner-paused" hidden>
      <button class="runner-play" type="button" aria-label="Play"><span aria-hidden="true"></span></button>
    </div>
    <a class="runner-home" href="#home">Home</a>
    <button class="runner-pause" type="button" aria-label="Pause" aria-pressed="false"><span aria-hidden="true"></span></button>
    <button class="runner-btn runner-btn--left" type="button" aria-label="Left"><span aria-hidden="true"></span></button>
    <button class="runner-btn runner-btn--right" type="button" aria-label="Right"><span aria-hidden="true"></span></button>
    <button class="runner-btn runner-btn--go" type="button" aria-label="Jump"><span aria-hidden="true"></span></button>
    <div class="runner-status" role="status"></div>`;
  parent.appendChild(game);

  const canvas = game.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const left = game.querySelector<HTMLButtonElement>('.runner-btn--left')!;
  const right = game.querySelector<HTMLButtonElement>('.runner-btn--right')!;
  const go = game.querySelector<HTMLButtonElement>('.runner-btn--go')!;
  const home = game.querySelector<HTMLElement>('.runner-home')!;
  const pauseButton = game.querySelector<HTMLButtonElement>('.runner-pause')!;
  const pausedLayer = game.querySelector<HTMLElement>('.runner-paused')!;
  const play = game.querySelector<HTMLButtonElement>('.runner-play')!;
  const status = game.querySelector<HTMLElement>('.runner-status')!;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const controller = new AbortController();
  const { signal } = controller;
  let disposed = false;
  let voiceSeq = 0;

  const ports: RunnerPorts = {
    say(keys: readonly RunnerLineKey[]): number {
      const texts = keys.map((k) => RUNNER_LINES[k]);
      const id = ++voiceSeq;
      speech.stop();
      void (async () => {
        for (const text of texts) {
          if (disposed || id !== voiceSeq) return;
          await speech.speak(text);
        }
      })();
      return texts.reduce((sum, t) => sum + estimateLineSeconds(t), 0) + LINE_GAP * (texts.length - 1);
    },
    stopVoice(): void {
      voiceSeq += 1;
      speech.stop();
    },
    sound(id: RunnerSound): void {
      const cue = SOUND_CUES[id];
      if (cue) audio.play(cue);
    },
  };

  const model = new RunnerModel({ seed: seedFromUrl(), step: readLadderStep(ladderStore), ports });
  shownModel = model;
  let width = game.clientWidth || window.innerWidth;
  let height = game.clientHeight || window.innerHeight;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  const view = new RunnerView(ctx, dpr, width, height, reducedMotion);

  function fit(): void {
    width = game.clientWidth || window.innerWidth;
    height = game.clientHeight || window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    view.resize(width, height, dpr);
    const L = view.layout;
    place(left, L.buttons.left);
    place(right, L.buttons.right);
    place(go, L.buttons.go);
    place(home, L.home);
    place(pauseButton, L.pause);
  }
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(game);

  function rest(): void {
    model.rest();
    view.rest();
    for (const b of [left, right, go, pauseButton]) b.hidden = true;
    status.textContent = 'Time for a break';
  }

  function sync(): void {
    if (!model.resting && sessionOver()) rest();
    const g = model.gate;
    const d = game.dataset;
    d.scene = view.scene;
    d.resting = String(model.resting);
    d.paused = String(userPaused);
    const ahead = g.shown && !model.resting;
    d.gate = ahead ? String(Math.max(0, Math.round(g.at - model.dist))) : 'none';
    d.step = String(model.step);
    d.right = String(model.right);
    d.stars = String(model.stars);
    d.wrongs = String(model.wrongs);
    d.bumps = String(model.bumps);
    d.lane = String(model.player.target);
    d.answer = ahead ? String(g.question.correctIndex) : '';
    d.kind = ahead ? g.question.kind : '';
    d.hint = ahead && g.hint ? 'true' : 'false';
    d.spell = ahead && g.question.spell !== undefined ? String(g.question.spell) : '';
  }

  function step(dt: number): void {
    model.update(dt);
    view.tick(dt, model);
    for (const e of model.drainEvents()) {
      view.onEvent(e, model);
      if (e.type === 'gate') {
        const q = e.question;
        status.textContent = `Find ${choiceLabel(q.kind, q.answer)}`;
      } else if (e.type === 'wrong' || e.type === 'bump') status.textContent = 'Boing!';
      else if (e.type === 'right') status.textContent = 'Yes!';
      else if (e.type === 'stage') saveLadderStep(ladderStore, e.step);
    }
  }

  // Two ways to pause: the tab is hidden, or she tapped Pause. Coming back to
  // the tab does not undo her own pause.
  let hiddenTab = document.hidden;
  let userPaused = false;
  const paused = (): boolean => hiddenTab || userPaused;
  let frozen = false;
  let last: number | undefined;
  let acc = 0;
  let frame = 0;
  function loop(now: number): void {
    if (last !== undefined && !paused() && !frozen) {
      acc += Math.min((now - last) / 1000, 0.1);
      let n = 0;
      while (acc >= STEP && n < MAX_STEPS) { step(STEP); acc -= STEP; n += 1; }
      if (n === MAX_STEPS) acc = 0;
    }
    last = now;
    sync();
    view.draw(model);
    frame = requestAnimationFrame(loop);
  }

  function act(action: RunnerAction): void {
    if (!paused()) model.act(action);
  }

  /** Her own pause: everything stops where it is until she taps Play. */
  function setPaused(on: boolean): void {
    if (on === userPaused || (on && model.resting)) return;
    userPaused = on;
    acc = 0;
    pauseButton.setAttribute('aria-pressed', String(on));
    pausedLayer.hidden = !on;
    for (const b of [left, right, go]) b.hidden = on || model.resting;
    if (on) {
      ports.stopVoice();
      status.textContent = 'Paused';
      play.focus();
    } else {
      // Say what to look for again, so she knows where she was.
      if (model.repeatPrompt()) {
        const q = model.gate.question;
        status.textContent = `Find ${choiceLabel(q.kind, q.answer)}`;
      } else if (!model.resting) status.textContent = '';
      pauseButton.focus();
    }
  }
  pauseButton.addEventListener('click', () => setPaused(!userPaused), { signal });
  play.addEventListener('click', () => setPaused(false), { signal });
  left.addEventListener('click', () => act('left'), { signal });
  right.addEventListener('click', () => act('right'), { signal });
  go.addEventListener('click', () => act('up'), { signal });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyP' || event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) setPaused(!userPaused);
      return;
    }
    const action = KEYS[event.code];
    if (!action) return;
    // Enter and Space keep their own meaning on a focused link or button.
    const target = event.target instanceof Element ? event.target : null;
    if ((event.code === 'Space' || event.code === 'Enter') && target?.closest('a[href], button')) return;
    event.preventDefault();
    if (!event.repeat) act(action);
  }, { signal });

  // Swipe to steer or jump. A tap on the runner jumps; a tap on a gate or a
  // lane steers there (a tap on her own lane jumps too).
  let pointer: { id: number; x: number; y: number; done: boolean } | null = null;
  canvas.addEventListener('pointerdown', (event) => {
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, done: false };
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointer || pointer.id !== event.pointerId || pointer.done) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 28) return;
    pointer.done = true;
    if (Math.abs(dx) > Math.abs(dy)) act(dx < 0 ? 'left' : 'right');
    else if (dy < 0) act('up');
  }, { signal });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!pointer.done && !paused()) {
      const rect = game.getBoundingClientRect();
      const x = pointer.x - rect.left;
      const y = pointer.y - rect.top;
      const r = view.runnerRect(model);
      const onRunner = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      const lane = onRunner ? null : view.laneAt(model, x, y);
      if (onRunner || lane === model.player.target) act('up');
      else if (lane !== null) model.steerTo(lane);
    }
    pointer = null;
  }, { signal });
  canvas.addEventListener('pointercancel', () => { pointer = null; }, { signal });

  document.addEventListener('visibilitychange', () => {
    hiddenTab = document.hidden;
    acc = 0;
    if (hiddenTab) ports.stopVoice();
  }, { signal });

  if (import.meta.env.DEV) {
    const debug: RunnerDebug = {
      advance(seconds: number) { for (let i = 0; i < Math.round(seconds / STEP); i += 1) step(STEP); },
      model: () => model,
      gateRects: () => view.gateRects,
      freeze: (on: boolean) => { frozen = on; acc = 0; },
    };
    (window as unknown as { __learningRunner?: RunnerDebug }).__learningRunner = debug;
  }

  dispose = () => {
    disposed = true;
    cancelAnimationFrame(frame);
    controller.abort();
    observer.disconnect();
    voiceSeq += 1;
    speech.stop();
    if (import.meta.env.DEV) delete (window as unknown as { __learningRunner?: RunnerDebug }).__learningRunner;
  };
  sync();
  frame = requestAnimationFrame(loop);
}
