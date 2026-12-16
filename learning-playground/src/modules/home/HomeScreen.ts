/**
 * Home Screen — the child's main landing.
 * Shows four large activity icons and a row of game links.
 * Icon-first. No reading required. Speech on tap.
 */

import type { SpeechServiceInterface } from '../../types/runtime';
import { createCafeBackdrop } from './cafe-scene';
import { HOME_CARD_ICONS } from './home-icons';
import './home-snakes.css';

let _container: HTMLElement | null = null;

interface HomeOption {
  id: string;
  label: string;
  color: string;
  speechLabel: string;
  route: string;
}

const HOME_OPTIONS: HomeOption[] = [
  {
    id: 'home-words',
    label: 'Words',
    color: 'pink',
    speechLabel: 'Words',
    route: '#activity/phonics-find-b',
  },
  {
    id: 'home-cafe',
    label: 'Cafe',
    color: 'blue',
    speechLabel: 'Bear Cafe',
    route: '#activity/kennedis-orders-banana-001',
  },
  {
    id: 'home-math',
    label: 'Math',
    color: 'green',
    speechLabel: 'Math',
    route: '#math',
  },
  {
    id: 'home-art',
    label: 'Art',
    color: 'orange',
    speechLabel: 'Art',
    route: '#activity/art-studio-free-decorate',
  },
];

export function renderHomeScreen(
  parent: HTMLElement,
  speech: SpeechServiceInterface
): void {
  _container = document.createElement('div');
  _container.className = 'child-container';
  _container.id = 'home-screen';

  // Cafe environment backdrop (softened, behind the cards).
  _container.appendChild(createCafeBackdrop());

  // Greeting
  const greeting = document.createElement('h1');
  greeting.className = 'home-greeting';
  greeting.textContent = "Let's play!";
  _container.appendChild(greeting);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'home-grid';
  grid.setAttribute('role', 'navigation');
  grid.setAttribute('aria-label', 'Activities');

  for (const option of HOME_OPTIONS) {
    const card = document.createElement('button');
    card.className = 'home-card';
    card.id = option.id;
    card.dataset.color = option.color;
    card.setAttribute('aria-label', option.label);
    card.setAttribute('role', 'link');

    // Illustrated icon in the arc standard (visual arc stage 6) — the cafe
    // and math icons are the games' own art, so the card previews the game.
    const icon = document.createElement('span');
    icon.className = 'home-card__icon';
    icon.innerHTML = HOME_CARD_ICONS[option.id] ?? '';
    icon.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'home-card__label';
    label.textContent = option.label;

    card.appendChild(icon);
    card.appendChild(label);

    card.addEventListener('click', async () => {
      card.disabled = true;
      await Promise.all([
        speech.speak(option.speechLabel),
        wait(350),
      ]);
      window.location.hash = option.route;
    });

    grid.appendChild(card);
  }

  _container.appendChild(grid);

  const games = document.createElement('div');
  games.className = 'home-games';
  const worm = document.createElement('a');
  worm.className = 'home-worm';
  worm.setAttribute('href', '#hungry-worm');
  worm.innerHTML = '<span class="home-worm__icon" aria-hidden="true"></span>Hungry Worm';
  const runner = document.createElement('a');
  runner.className = 'home-runner';
  runner.setAttribute('href', '#learning-runner');
  runner.innerHTML = '<span class="home-runner__icon" aria-hidden="true"></span>Learning Runner';
  // Sparkle Snakes is a standalone page in public/sparkle-snakes/, outside the app's runtime.
  const snakes = document.createElement('a');
  snakes.className = 'home-snakes';
  snakes.setAttribute('href', 'sparkle-snakes/index.html');
  snakes.innerHTML = '<span class="home-snakes__icon" aria-hidden="true"></span>Sparkle Snakes';
  games.appendChild(worm);
  games.appendChild(runner);
  games.appendChild(snakes);
  _container.appendChild(games);

  // Parent access stays outside the child choices.
  const parentGate = document.createElement('button');
  parentGate.className = 'parent-gate-hint';
  parentGate.id = 'parent-gate-trigger';
  parentGate.textContent = 'Parent';
  parentGate.setAttribute('aria-label', 'Open parent check');
  parentGate.title = 'Parent tools';

  parentGate.addEventListener('click', () => {
    window.location.hash = '#parent';
  });

  _container.appendChild(parentGate);
  parent.appendChild(_container);
}

export function destroyHomeScreen(): void {
  if (_container) {
    _container.remove();
    _container = null;
  }
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
