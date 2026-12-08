import meadowUrl from '../../../design-source/hungry-worm/meadow.webp';
import type { AudioServiceInterface } from '../../types/runtime';
import { drawArena } from './worm-art';
import { advanceArena, startArena, tierFor, tierRules, visibleBody } from './worm-model';
import type { Point } from './worm-model';
import './hungry-worm.css';

const keyDirection = new Map<string, Point>([
  ['arrowup', { x: 0, y: -1 }], ['w', { x: 0, y: -1 }],
  ['arrowdown', { x: 0, y: 1 }], ['s', { x: 0, y: 1 }],
  ['arrowleft', { x: -1, y: 0 }], ['a', { x: -1, y: 0 }],
  ['arrowright', { x: 1, y: 0 }], ['d', { x: 1, y: 0 }],
]);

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
        <div class="worm-stick" aria-hidden="true"><span></span></div>
        <div class="worm-boing" role="status"></div>
      </div>
      <footer class="worm-help" id="worm-controls">
        <span>Arrow keys or drag to steer.</span>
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
  let state = startArena();
  let size = { width: 1, height: 1 };
  let previousFrame: number | undefined;
  let frame = 0;

  const observer = new ResizeObserver(() => {
    size = { width: arena.clientWidth, height: arena.clientHeight };
    const pixelRatio = window.devicePixelRatio;
    canvas.width = Math.round(size.width * pixelRatio);
    canvas.height = Math.round(size.height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  });
  observer.observe(arena);

  function releasePointer(): void {
    pointer = undefined;
    stick.classList.remove('worm-stick--held');
  }

  function clearInput(): void {
    held.clear();
    releasePointer();
    previousFrame = undefined;
  }

  arena.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (keyDirection.has(key)) {
      event.preventDefault();
      held.add(key);
    }
  }, { signal });
  window.addEventListener('keyup', event => held.delete(event.key.toLowerCase()), { signal });
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', clearInput, { signal });

  arena.addEventListener('pointerdown', event => {
    if (pointer || event.button !== 0) return;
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
    if (pointer?.id !== event.pointerId) return;
    const x = event.clientX - pointer.origin.x;
    const y = event.clientY - pointer.origin.y;
    const distance = Math.hypot(x, y);
    pointer.vector = distance >= 6 ? { x, y } : { x: 0, y: 0 };
    const displayScale = distance > 23 ? 23 / distance : 1;
    stick.style.setProperty('--thumb-x', `${x * displayScale}px`);
    stick.style.setProperty('--thumb-y', `${y * displayScale}px`);
  }, { signal });
  arena.addEventListener('lostpointercapture', event => {
    if (pointer?.id === event.pointerId) releasePointer();
  }, { signal });

  function paint(now: number): void {
    const input = pointer?.vector ?? Array.from(held).reduce((sum, key) => {
      const step = keyDirection.get(key)!;
      return { x: sum.x + step.x, y: sum.y + step.y };
    }, { x: 0, y: 0 });
    const dt = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, 0.05);
    previousFrame = now;
    const previous = state;
    state = advanceArena(state, input, dt);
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
      if (tierFor(previous.growthPoints) !== tierFor(state.growthPoints)) cue.textContent = tier.cue;
    }
    arena.dataset.tier = tier.name;
    arena.dataset.bugs = String(state.bugs.length);
    arena.dataset.tinyWorms = String(state.rivals.filter(rival => rival.tier === 1).length);
    arena.dataset.x = String(Math.round(state.body[0].x));
    arena.dataset.y = String(Math.round(state.body[0].y));
    arena.dataset.snacks = String(state.growthPoints);
    arena.dataset.length = String(visibleBody(state).length);
    drawArena(ctx!, state, size.width, size.height, meadow, motion.matches);
    frame = requestAnimationFrame(paint);
  }
  dispose = () => {
    cancelAnimationFrame(frame);
    controller.abort();
    observer.disconnect();
  };
  arena.focus({ preventScroll: true });
  frame = requestAnimationFrame(paint);
}
