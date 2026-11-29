import background from '../../../design-source/addition-garden/garden.svg';
import bear from '../../../design-source/addition-garden/bear.svg';
import apple from '../../../design-source/addition-garden/apple.svg';
import type { SpeechServiceInterface } from '../../types/runtime';
import { APPLE_IDS, countPicnicApple, type AppleId } from './garden-model';
import { answerTakeaway, newTakeaway, PACK_TARGET, packApple, remainingApples } from './takeaway-model';
import './garden.css';

let teardown: (() => void) | undefined;

export function destroyBearTakeaway(): void {
  teardown?.();
  teardown = undefined;
}

export function renderBearTakeaway(parent: HTMLElement, speech: SpeechServiceInterface): void {
  destroyBearTakeaway();
  const controller = new AbortController();
  const { signal } = controller;
  let round = newTakeaway();
  const counted = new Map<number, number>();
  const root = document.createElement('section');
  root.className = 'garden-scene takeaway';
  root.setAttribute('aria-label', 'Bear’s take-away picnic');
  root.style.setProperty('--takeaway-garden', `url("${background}")`);
  root.innerHTML = `
    <section class="garden-picnic-panel takeaway-panel" aria-labelledby="takeaway-title">
      <a class="takeaway-back" href="#math">‹ Math games</a>
      <img class="garden-picnic-bear takeaway-bear" src="${bear}" alt="">
      <h1 id="takeaway-title" tabindex="-1"></h1>
      <p class="takeaway-hint" role="status"></p>
      <div class="garden-count-fruit takeaway-table" role="group" aria-label="Apples on the table">
        ${APPLE_IDS.map((id, slot) => `
          <span class="takeaway-table-slot">
            <button class="garden-count-apple" type="button" data-apple="${id}" aria-label="Pack apple ${slot + 1}">
              <img src="${apple}" alt="" draggable="false">
              <span class="garden-count-number" aria-hidden="true"></span>
            </button>
          </span>`).join('')}
      </div>
      <div class="takeaway-basket" role="group" aria-label="Bear’s basket">
        <div class="takeaway-basket-label">Bear’s basket <strong data-packed></strong></div>
        <div class="takeaway-basket-tray">
          ${Array.from({ length: PACK_TARGET }, () => `<span class="takeaway-basket-slot"><img class="takeaway-packed-apple" src="${apple}" alt="" hidden></span>`).join('')}
        </div>
      </div>
      <div class="takeaway-answers" hidden>
        <div class="garden-equation" aria-live="polite">${APPLE_IDS.length} − ${PACK_TARGET} = <span>?</span></div>
        <div class="garden-answer-row">
          ${[2, 3, 4].map(value => `<button class="garden-action" type="button" data-answer="${value}" aria-label="Answer ${value}">${value}</button>`).join('')}
        </div>
      </div>
      <div class="garden-finish-row takeaway-finish" hidden>
        <button class="garden-action" type="button" data-replay>Play again</button>
      </div>
    </section>`;
  parent.append(root);

  const title = root.querySelector<HTMLElement>('#takeaway-title')!;
  const hint = root.querySelector<HTMLElement>('.takeaway-hint')!;
  const packedLabel = root.querySelector<HTMLElement>('[data-packed]')!;
  const answers = root.querySelector<HTMLElement>('.takeaway-answers')!;
  const choices = root.querySelector<HTMLElement>('.garden-answer-row')!;
  const equationAnswer = root.querySelector<HTMLElement>('.garden-equation span')!;
  const finish = root.querySelector<HTMLElement>('.takeaway-finish')!;
  const basketApples = [...root.querySelectorAll<HTMLImageElement>('.takeaway-packed-apple')];
  const tableApples = [...root.querySelectorAll<HTMLButtonElement>('[data-apple]')];
  const packPrompt = `Pack ${PACK_TARGET} apples for Bear`;
  const countPrompt = 'How many apples are left?';
  const countHint = 'Tap the apples to count, then choose a number.';

  function paint(): void {
    const packing = round.phase === 'packing';
    const complete = round.phase === 'complete';
    const remaining = remainingApples(round);
    title.textContent = packing ? packPrompt : complete ? 'You helped Bear!' : countPrompt;
    hint.textContent = packing
      ? 'Tap an apple to put it in Bear’s basket.'
      : complete ? `${remaining.length} apples are left on the table.` : countHint;
    packedLabel.textContent = `${round.packed.length} of ${PACK_TARGET}`;
    answers.hidden = packing;
    choices.hidden = complete;
    finish.hidden = !complete;
    equationAnswer.textContent = complete ? String(remaining.length) : '?';
    tableApples.forEach((button, slot) => {
      button.hidden = !remaining.includes(APPLE_IDS[slot]!);
      button.setAttribute('aria-label', `${packing ? 'Pack' : 'Count'} apple ${slot + 1}`);
      const number = counted.get(slot);
      button.classList.toggle('is-counted', number !== undefined);
      button.setAttribute('aria-description', number === undefined ? '' : `Counted as ${number}`);
      button.querySelector('.garden-count-number')!.textContent = number === undefined ? '' : String(number);
    });
    basketApples.forEach((image, slot) => { image.hidden = slot >= round.packed.length; });
  }

  function moveToBasket(id: AppleId, button: HTMLButtonElement): void {
    const next = packApple(round, id);
    if (next === round) return;
    const from = button.querySelector('img')!.getBoundingClientRect();
    const destination = basketApples[round.packed.length]!;
    round = next;
    paint();
    const to = destination.getBoundingClientRect();
    destination.style.setProperty('--pack-x', `${from.x + from.width / 2 - to.x - to.width / 2}px`);
    destination.style.setProperty('--pack-y', `${from.y + from.height / 2 - to.y - to.height / 2}px`);
    destination.classList.add('takeaway-packing');
    if (round.phase === 'counting') {
      title.focus();
      void speech.speak(countPrompt);
    } else {
      root.querySelector<HTMLButtonElement>('button[data-apple]:not([hidden])')!.focus();
      void speech.speak('One packed. Pack one more.');
    }
  }

  tableApples.forEach((button, slot) => button.addEventListener('click', () => {
    const id = APPLE_IDS[slot]!;
    if (round.phase === 'packing') {
      moveToBasket(id, button);
    } else {
      const number = countPicnicApple(counted, slot);
      paint();
      void speech.speak(String(number));
    }
  }, { signal }));

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-answer]')) {
    button.addEventListener('click', () => {
      const next = answerTakeaway(round, Number(button.dataset.answer));
      if (next === round) {
        hint.textContent = 'Let’s touch the apples still on the table and count together.';
        void speech.speak(hint.textContent);
        return;
      }
      round = next;
      paint();
      title.focus();
      void speech.speak('Five take away two leaves three. You helped Bear!');
    }, { signal });
  }

  function start(): void {
    round = newTakeaway();
    counted.clear();
    basketApples.forEach(image => image.classList.remove('takeaway-packing'));
    paint();
    title.focus();
    void speech.speak(packPrompt);
  }

  root.querySelector('[data-replay]')!.addEventListener('click', start, { signal });
  teardown = () => {
    controller.abort();
    speech.stop();
    root.remove();
  };
  start();
}
