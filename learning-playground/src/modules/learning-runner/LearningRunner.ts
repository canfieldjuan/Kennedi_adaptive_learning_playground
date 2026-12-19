/**
 * Learning Runner screen: canvas, controls, voice and the finish screen.
 * Rules live in runner-model.ts; drawing in runner-art.ts.
 *
 * Voice goes through the app's speech service (the parent's voice choice and
 * speech switch apply); sounds go through the app's audio service.
 */

import type { AudioServiceInterface, SpeechServiceInterface } from '../../types/runtime';
import { choiceLabel, RunnerView, type Rect } from './runner-art';
import { readLadderStep, saveLadderStep } from './runner-ladder';
import { RUNNER_LINES, type RunnerLineKey } from './runner-lines';
import { RunnerModel, type RunnerAction, type RunnerPorts, type RunnerSound } from './runner-stops-model';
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
  level: 'soft_chime',
  boing: 'soft_boing',
};

/** Seconds a line takes to say, estimated from its length. */
export function estimateLineSeconds(text: string): number {
  return Math.max(0.6, text.length * 0.075);
}

interface RunnerDebug {
  advance(seconds: number): void;
  model(): RunnerModel;
}

let dispose: (() => void) | undefined;

export function destroyLearningRunner(): void {
  dispose?.();
  dispose = undefined;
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
  audio: AudioServiceInterface
): void {
  const game = document.createElement('main');
  game.className = 'runner-game';
  game.setAttribute('aria-label', 'Learning Runner');
  game.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <a class="runner-home" href="#home">Home</a>
    <div class="runner-walls" role="group" aria-label="Walls"></div>
    <button class="runner-btn runner-btn--left" type="button" aria-label="Left"><span aria-hidden="true"></span></button>
    <button class="runner-btn runner-btn--right" type="button" aria-label="Right"><span aria-hidden="true"></span></button>
    <button class="runner-btn runner-btn--go" type="button" aria-label="Jump"><span aria-hidden="true"></span></button>
    <div class="runner-status" role="status"></div>
    <div class="runner-finish" hidden>
      <p class="runner-finish__title">Five stars!</p>
      <button class="runner-finish__again" type="button">Run again</button>
      <a class="runner-finish__home" href="#home">Home</a>
    </div>`;
  parent.appendChild(game);

  const canvas = game.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const wallBox = game.querySelector<HTMLElement>('.runner-walls')!;
  const left = game.querySelector<HTMLButtonElement>('.runner-btn--left')!;
  const right = game.querySelector<HTMLButtonElement>('.runner-btn--right')!;
  const go = game.querySelector<HTMLButtonElement>('.runner-btn--go')!;
  const home = game.querySelector<HTMLElement>('.runner-home')!;
  const status = game.querySelector<HTMLElement>('.runner-status')!;
  const finish = game.querySelector<HTMLElement>('.runner-finish')!;
  const again = game.querySelector<HTMLButtonElement>('.runner-finish__again')!;
  const walls = [0, 1, 2].map((i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'runner-wall';
    b.dataset.wall = String(i);
    wallBox.appendChild(b);
    return b;
  });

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

  let model = new RunnerModel({ seed: seedFromUrl(), step: readLadderStep(ladderStore), ports });
  let saved = false;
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
    walls.forEach((b, i) => place(b, L.walls[i]));
    place(left, L.buttons.left);
    place(right, L.buttons.right);
    place(go, L.buttons.go);
    place(home, L.home);
  }
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(game);

  function sync(): void {
    const s = model.stop;
    const picking = s !== null && (s.phase === 'ready' || s.phase === 'bounce');
    wallBox.hidden = s === null;
    walls.forEach((b, i) => {
      if (!s) return;
      b.setAttribute('aria-label', choiceLabel(s.question.kind, s.question.choices[i]));
      b.disabled = !picking || s.walls[i] !== 'idle';
      b.dataset.state = s.walls[i];
    });
    go.setAttribute('aria-label', s ? 'Go' : 'Jump');
    finish.hidden = model.phase !== 'finished';
    const d = game.dataset;
    d.phase = model.phase;
    d.stop = s ? s.phase : 'none';
    d.step = String(model.step);
    d.right = String(model.right);
    d.stars = String(model.stars);
    d.wrongs = String(model.wrongs);
    d.bumps = String(model.bumps);
    d.lane = String(model.player.target);
    d.answer = s ? String(s.question.correctIndex) : '';
    d.kind = s ? s.question.kind : '';
    d.hint = s?.hint ? 'true' : 'false';
  }

  function step(dt: number): void {
    model.update(dt);
    view.tick(dt, model);
    for (const e of model.drainEvents()) {
      view.onEvent(e, model);
      if (e.type === 'wrong' || e.type === 'bump') status.textContent = 'Boing!';
      else if (e.type === 'right') status.textContent = 'Yes!';
      else if (e.type === 'finished' && !saved) {
        saved = true;
        saveLadderStep(ladderStore, model.nextStep);
      }
    }
  }

  let paused = document.hidden;
  let last: number | undefined;
  let acc = 0;
  let frame = 0;
  function loop(now: number): void {
    if (last !== undefined && !paused) {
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
    if (!paused) model.act(action);
  }
  left.addEventListener('click', () => act('left'), { signal });
  right.addEventListener('click', () => act('right'), { signal });
  go.addEventListener('click', () => act('up'), { signal });
  walls.forEach((b, i) => b.addEventListener('click', () => { if (!paused) model.choose(i); }, { signal }));
  again.addEventListener('click', () => {
    model = new RunnerModel({ seed: seedFromUrl(), step: readLadderStep(ladderStore), ports });
    saved = false;
    status.textContent = '';
    view.resize(width, height, dpr);
  }, { signal });

  window.addEventListener('keydown', (event) => {
    const action = KEYS[event.code];
    if (!action) return;
    // Enter and Space keep their own meaning on a focused link or button.
    const target = event.target instanceof Element ? event.target : null;
    if ((event.code === 'Space' || event.code === 'Enter') && target?.closest('a[href], button')) return;
    event.preventDefault();
    if (!event.repeat) act(action);
  }, { signal });

  // Swipe or tap on the track while running: left/right of the runner steers, on it jumps.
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
    if (!pointer.done && !model.stop) {
      const runnerX = width / 2 + model.player.x * view.layout.laneW * 0.78;
      act(pointer.x < runnerX - 40 ? 'left' : pointer.x > runnerX + 40 ? 'right' : 'up');
    }
    pointer = null;
  }, { signal });
  canvas.addEventListener('pointercancel', () => { pointer = null; }, { signal });

  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    acc = 0;
    if (paused) ports.stopVoice();
  }, { signal });

  if (import.meta.env.DEV) {
    const debug: RunnerDebug = {
      advance(seconds: number) { for (let i = 0; i < Math.round(seconds / STEP); i += 1) step(STEP); },
      model: () => model,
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
