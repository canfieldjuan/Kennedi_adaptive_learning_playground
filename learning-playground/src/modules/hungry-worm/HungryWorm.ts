import meadowUrl from '../../../design-source/hungry-worm/meadow.webp';
import type { AudioServiceInterface } from '../../types/runtime';
import { drawArena } from './worm-art';
import { bossPose, roundSeconds } from './worm-round';
import { tierFor, tierRules, visibleBody } from './worm-model';
import type { Point } from './worm-model';
import { cameraBounds, cameraView, easeZoom, screenDirection, turnToward, unitDirection, zoomTarget } from './worm-motion';
import { tileAt, tileKey } from './meadow-geometry';
import { advanceMeadow, startMeadow } from './worm-meadow';
import './hungry-worm.css';

const keyDirection = new Map<string, Point>([
  ['arrowup', { x: 0, y: -1 }], ['w', { x: 0, y: -1 }],
  ['arrowdown', { x: 0, y: 1 }], ['s', { x: 0, y: 1 }],
  ['arrowleft', { x: -1, y: 0 }], ['a', { x: -1, y: 0 }],
  ['arrowright', { x: 1, y: 0 }], ['d', { x: 1, y: 0 }],
]);

type PlayPhase = 'ready' | 'playing' | 'paused';

function countdownLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

let dispose: (() => void) | undefined;

export function destroyHungryWorm(): void {
  dispose?.();
  dispose = undefined;
}

export function renderHungryWorm(parent: HTMLElement, audio: AudioServiceInterface): void {
  const game = document.createElement('main');
  game.className = 'worm-game';
  game.innerHTML = `
    <div class="worm-shell">
      <header class="worm-header">
        <a class="worm-back" href="#home"><span aria-hidden="true">←</span> Playground</a>
        <h1>Hungry Worm</h1>
        <div class="worm-count"><i aria-hidden="true"></i><span>Tiny · 0 snacks</span></div>
      </header>
      <div class="worm-arena" role="group" aria-label="Hungry Worm arena" aria-describedby="worm-controls" tabindex="0">
        <canvas aria-hidden="true"></canvas>
        <div class="worm-round">
          <span class="worm-round-label">Boss in</span>
          <strong class="worm-round-time" role="timer" aria-label="Time until the boss">${countdownLabel(roundSeconds)}</strong>
        </div>
        <div class="worm-stick" aria-hidden="true"><span></span></div>
        <button class="worm-pause" type="button" hidden>Pause</button>
        <div class="worm-boing" role="status"></div>
      </div>
      <footer class="worm-help" id="worm-controls">
        <span>Drag, move the mouse, or use arrow keys.</span>
        <span><i class="worm-dot worm-dot--big"></i>Red glow means a bonk.</span>
        <span class="worm-prey-cue" aria-live="polite">Fruit first.</span>
      </footer>
    </div>`;
  parent.appendChild(game);

  const arena = game.querySelector<HTMLElement>('.worm-arena')!;
  const canvas = arena.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const stick = arena.querySelector<HTMLElement>('.worm-stick')!;
  const pause = arena.querySelector<HTMLButtonElement>('.worm-pause')!;
  const roundLabel = arena.querySelector<HTMLElement>('.worm-round-label')!;
  const roundTime = arena.querySelector<HTMLElement>('.worm-round-time')!;
  const status = arena.querySelector<HTMLElement>('.worm-boing')!;
  const count = game.querySelector<HTMLElement>('.worm-count span')!;
  const cue = game.querySelector<HTMLElement>('.worm-prey-cue')!;
  const meadow = new Image();
  meadow.src = meadowUrl;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  const held = new Set<string>();
  let pointer: { id: number; origin: Point; vector: Point } | undefined;
  let mouse: Point | undefined;
  let phase: PlayPhase = 'ready';
  let meadowState = startMeadow();
  let size = { width: arena.clientWidth, height: arena.clientHeight };
  let zoom = zoomTarget(size.width, meadowState.arena.growthPoints, motion.matches);
  let previousFrame: number | undefined;
  let frame = 0;

  function fitCanvas(): void {
    const width = arena.clientWidth;
    const height = arena.clientHeight;
    if (width !== size.width) zoom *= zoomTarget(width, 0, false) / zoomTarget(size.width, 0, false);
    size = { width, height };
    const pixelRatio = window.devicePixelRatio;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  fitCanvas();
  const observer = new ResizeObserver(fitCanvas);
  observer.observe(arena);

  function releasePointer(): void {
    pointer = undefined;
    stick.classList.remove('worm-stick--held');
  }

  function setPhase(next: PlayPhase): void {
    phase = next;
    pause.hidden = phase === 'ready';
    pause.textContent = phase === 'paused' ? 'Resume' : 'Pause';
    arena.dataset.phase = phase;
  }

  function pausePlay(): void {
    held.clear();
    mouse = undefined;
    if (pointer && arena.hasPointerCapture(pointer.id)) arena.releasePointerCapture(pointer.id);
    releasePointer();
    previousFrame = undefined;
    if (phase === 'playing') setPhase('paused');
  }

  pause.addEventListener('click', () => {
    if (phase === 'playing') {
      pausePlay();
    } else if (phase === 'paused') {
      previousFrame = undefined;
      setPhase('playing');
      arena.focus({ preventScroll: true });
    }
  }, { signal });

  arena.addEventListener('keydown', event => {
    if (event.target !== arena || phase === 'paused') return;
    const key = event.key.toLowerCase();
    if (keyDirection.has(key)) {
      event.preventDefault();
      held.add(key);
    } else if (event.key === 'Escape' && phase === 'playing') {
      pausePlay();
      pause.focus({ preventScroll: true });
    }
  }, { signal });
  window.addEventListener('keyup', event => held.delete(event.key.toLowerCase()), { signal });
  window.addEventListener('blur', pausePlay, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pausePlay();
  }, { signal });

  arena.addEventListener('pointerdown', event => {
    if (phase === 'paused' || event.target !== canvas || pointer || event.button !== 0 || event.pointerType === 'mouse') return;
    mouse = undefined;
    arena.focus({ preventScroll: true });
    arena.setPointerCapture(event.pointerId);
    pointer = {
      id: event.pointerId,
      origin: { x: event.clientX, y: event.clientY },
      vector: { x: 0, y: 0 },
    };
    const box = arena.getBoundingClientRect();
    stick.style.setProperty('--stick-x', `${event.clientX - box.left}px`);
    stick.style.setProperty('--stick-y', `${event.clientY - box.top}px`);
    stick.style.setProperty('--thumb-x', '0px');
    stick.style.setProperty('--thumb-y', '0px');
    stick.classList.add('worm-stick--held');
  }, { signal });
  arena.addEventListener('pointermove', event => {
    if (phase === 'paused') return;
    if (event.pointerType === 'mouse') {
      mouse = event.target === canvas ? { x: event.offsetX, y: event.offsetY } : undefined;
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    const x = event.clientX - pointer.origin.x;
    const y = event.clientY - pointer.origin.y;
    const distance = Math.hypot(x, y);
    pointer.vector = distance >= 6 ? { x, y } : { x: 0, y: 0 };
    const displayScale = distance > 23 ? 23 / distance : 1;
    stick.style.setProperty('--thumb-x', `${x * displayScale}px`);
    stick.style.setProperty('--thumb-y', `${y * displayScale}px`);
  }, { signal });
  arena.addEventListener('pointerleave', () => { mouse = undefined; }, { signal });
  arena.addEventListener('lostpointercapture', event => {
    if (pointer?.id === event.pointerId) releasePointer();
  }, { signal });

  function steeringTarget(): Point | undefined {
    if (pointer) return unitDirection(pointer.vector);
    if (held.size) {
      return unitDirection(Array.from(held).reduce((sum, key) => {
        const step = keyDirection.get(key)!;
        return { x: sum.x + step.x, y: sum.y + step.y };
      }, { x: 0, y: 0 }));
    }
    const head = meadowState.arena.body[0];
    return mouse ? screenDirection(cameraView(size.width, size.height, head, zoom), mouse, head) : undefined;
  }

  function paint(now: number): void {
    const dt = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, 0.05);
    previousFrame = now;
    const previous = meadowState.arena;
    const target = steeringTarget();
    if (phase === 'ready' && target) {
      meadowState = { ...meadowState, arena: { ...previous, heading: target } };
      setPhase('playing');
    }
    if (phase === 'playing') {
      const current = meadowState.arena;
      const heading = turnToward(current.heading, target, tierFor(current.growthPoints), dt);
      const view = cameraView(size.width, size.height, current.body[0], zoom);
      meadowState = advanceMeadow(meadowState, heading, dt, cameraBounds(view));
      zoom = easeZoom(zoom, zoomTarget(size.width, meadowState.arena.growthPoints, motion.matches), dt);
    }
    const state = meadowState.arena;
    if (state.touching && !previous.touching && previous.tuckedFor === 0) {
      audio.play('soft_boing');
      status.textContent = 'Boing!';
      status.classList.remove('worm-boing--bump');
      void status.offsetWidth;
      status.classList.add('worm-boing--bump');
    }
    if (state.tuckedFor === 0 && previous.tuckedFor > 0) {
      status.textContent = '';
      status.classList.remove('worm-boing--bump');
    }
    const tier = tierRules[tierFor(state.growthPoints)];
    if (state.growthPoints !== previous.growthPoints) {
      const countLabel = state.growthPoints === 1 ? 'snack' : 'snacks';
      count.textContent = `${tier.name} · ${state.growthPoints} ${countLabel}`;
    }
    const pursuit = state.pursuit;
    const round = state.round;
    const countdown = round.phase === 'countdown';
    const seconds = countdown ? Math.max(0, Math.ceil(round.endsAt - state.clock)) : 0;
    const label = countdown ? 'Boss in' : 'Boss nearby';
    if (roundLabel.textContent !== label) roundLabel.textContent = label;
    roundTime.hidden = !countdown;
    if (countdown) {
      const value = countdownLabel(seconds);
      if (roundTime.textContent !== value) roundTime.textContent = value;
    }
    const roundCue = countdown
      ? round.number > 1 && seconds >= roundSeconds - 1 ? 'Boss cleared!' : tier.cue
      : round.formation.length === 1 ? 'Last bite!' : 'Nibble the glowing tail.';
    const message = pursuit.phase === 'warning' ? 'Heads up!'
      : pursuit.phase === 'chasing' ? 'Steer away!' : roundCue;
    if (cue.textContent !== message) cue.textContent = message;
    arena.dataset.pursuit = pursuit.phase === 'resting' ? pursuit.phase : `${pursuit.phase}:${pursuit.rivalId}`;
    arena.dataset.round = String(round.number);
    arena.dataset.roundPhase = round.phase;
    if (round.phase === 'boss') {
      const target = bossPose(round, state.clock)[round.formation.length - 1];
      arena.dataset.bossTarget = `${Math.round(target.x)}:${Math.round(target.y)}`;
      arena.dataset.bossPieces = String(round.formation.length);
    } else {
      delete arena.dataset.bossTarget;
      delete arena.dataset.bossPieces;
    }
    arena.dataset.tier = tier.name;
    arena.dataset.bugSites = state.bugs.map(({ x, y }) => `${x}:${y}`).join(' ');
    arena.dataset.rivals = state.rivals.map(rival => rival.id).join(' ');
    arena.dataset.bite = state.bite ? `${state.bite.kind}:${state.bite.id}` : '';
    arena.dataset.meadowTile = tileKey(tileAt(state.body[0]));
    arena.dataset.x = String(Math.round(state.body[0].x));
    arena.dataset.y = String(Math.round(state.body[0].y));
    arena.dataset.snacks = String(state.growthPoints);
    arena.dataset.length = String(visibleBody(state).length);
    arena.dataset.clock = String(state.clock);
    arena.dataset.zoom = zoom.toFixed(4);
    drawArena(ctx!, state, cameraView(size.width, size.height, state.body[0], zoom), meadow, motion.matches);
    frame = requestAnimationFrame(paint);
  }
  dispose = () => {
    cancelAnimationFrame(frame);
    controller.abort();
    observer.disconnect();
  };
  setPhase('ready');
  arena.focus({ preventScroll: true });
  frame = requestAnimationFrame(paint);
}
