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
  const lagoon = document.createElement('a');
  lagoon.className = 'home-snakes home-snakes--3d';
  lagoon.setAttribute('href', 'prototype/index.html');
  lagoon.innerHTML = `
    <svg aria-hidden="true" width="43" height="40" viewBox="0 0 48 44">
      <path fill="#ffd65d" stroke="#153759" stroke-width="2" stroke-linejoin="round"
        d="M10 22 4 6Q17 9 18 17M27 17Q30 9 41 6L36 23"/>
      <path fill="#00c5ac" stroke="#153759" stroke-width="2"
        d="M4 26Q4 10 22 10T40 26Q40 40 22 40T4 26Z"/>
      <ellipse cx="22" cy="32" rx="13" ry="7" fill="#acffde"/>
      <path fill="#fff" d="m22 11 2 5-2 4-2-4Z"/>
      <g fill="#212051" stroke="#fff" stroke-width="2">
        <ellipse cx="12" cy="23" rx="5" ry="6"/><ellipse cx="32" cy="23" rx="5" ry="6"/>
      </g>
      <g fill="white"><circle cx="13" cy="21" r="1.7"/><circle cx="33" cy="21" r="1.7"/></g>
      <path d="M18 33q4 4 8 0" stroke="#174057" stroke-width="2" stroke-linecap="round" fill="none"/>
      <path fill="#ffda47" d="m43 22 1.5 5L48 29l-3.5 1.5L43 36l-2-5.5-4-1.5 4-2Z"/>
    </svg>
    Sparkle Snakes <strong>3D</strong>`;
  games.appendChild(worm);
  games.appendChild(runner);
  games.appendChild(snakes);
  games.appendChild(lagoon);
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
