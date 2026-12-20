/**
 * The break screen: shown in place of any game once the parent's session
 * limit is reached (contract: docs/work-contracts/session-limit-every-game.md).
 * One calm message and one big Home button; no other way out of it.
 */
import './break-screen.css';

let root: HTMLElement | null = null;

export function renderBreakScreen(container: HTMLElement): void {
  destroyBreakScreen();
  root = document.createElement('main');
  root.className = 'break-screen';
  root.setAttribute('aria-label', 'Time for a break');
  root.innerHTML = `
    <div class="break-screen__moon" aria-hidden="true">🌙</div>
    <h1 class="break-screen__title">Time for a break!</h1>
    <p class="break-screen__text">You did great today.</p>
    <a class="break-screen__home" href="#home">Home</a>`;
  container.appendChild(root);
  root.querySelector<HTMLElement>('.break-screen__home')?.focus();
}

export function destroyBreakScreen(): void {
  root?.remove();
  root = null;
}
