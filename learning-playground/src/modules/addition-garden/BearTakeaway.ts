import background from '../../../design-source/addition-garden/garden.svg';
import bear from '../../../design-source/addition-garden/bear.svg';
import apple from '../../../design-source/addition-garden/apple.svg';
import type { SpeechServiceInterface } from '../../types/runtime';
import { countPicnicApple } from './garden-model';
import {
  answerTakeaway, newTakeaway, packApple, remainingApples, replayTakeaway, tableSlots,
  takeawayChoices, takeawayPhase, takeawayPlan, type TakeawayApple, type TakeawayRound,
} from './takeaway-model';
import './garden.css';

let teardown: (() => void) | undefined;

export function destroyBearTakeaway(): void {
  teardown?.();
  teardown = undefined;
}

export function renderBearTakeaway(parent: HTMLElement, speech: SpeechServiceInterface): void {
  destroyBearTakeaway();
  let boardEvents: AbortController | undefined;
  const root = document.createElement('section');
  root.className = 'garden-scene takeaway';
  root.setAttribute('aria-label', 'Bear’s take-away picnic');
  root.style.setProperty('--takeaway-garden', `url("${background}")`);
  parent.append(root);

  function showRound(initial: TakeawayRound): void {
    boardEvents?.abort();
    boardEvents = new AbortController();
    const { signal } = boardEvents;
    let round = initial;
    const { total, pack } = takeawayPlan(round);
    const slots = tableSlots(round);
    const counted = new Map<number, number>();
    root.innerHTML = `
      <section class="garden-picnic-panel takeaway-panel" aria-labelledby="takeaway-title">
        <a class="takeaway-back" href="#math">‹ Math games</a>
        <img class="garden-picnic-bear takeaway-bear" src="${bear}" alt="">
        <h1 id="takeaway-title" tabindex="-1"></h1>
        <p class="takeaway-hint" role="status"></p>
        <div class="garden-count-fruit takeaway-table" style="--takeaway-columns: ${total}" role="group" aria-label="Apples on the table">
          ${slots.map((id, slot) => `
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
            ${Array.from({ length: pack }, () => `<span class="takeaway-basket-slot"><img class="takeaway-packed-apple" src="${apple}" alt="" hidden></span>`).join('')}
          </div>
        </div>
        <div class="takeaway-answers" hidden>
          <div class="garden-equation" aria-live="polite">${total} − ${pack} = <span>?</span></div>
          <div class="garden-answer-row">
            ${takeawayChoices(round).map(value => `<button class="garden-action" type="button" data-answer="${value}" aria-label="Answer ${value}">${value}</button>`).join('')}
          </div>
        </div>
        <div class="garden-finish-row takeaway-finish" hidden>
          <button class="garden-action" type="button" data-replay>Play again</button>
        </div>
      </section>`;

    const title = root.querySelector<HTMLElement>('#takeaway-title')!;
    const hint = root.querySelector<HTMLElement>('.takeaway-hint')!;
    const packedLabel = root.querySelector<HTMLElement>('[data-packed]')!;
    const answers = root.querySelector<HTMLElement>('.takeaway-answers')!;
    const choices = root.querySelector<HTMLElement>('.garden-answer-row')!;
    const equationAnswer = root.querySelector<HTMLElement>('.garden-equation span')!;
    const finish = root.querySelector<HTMLElement>('.takeaway-finish')!;
    const basketApples = [...root.querySelectorAll<HTMLImageElement>('.takeaway-packed-apple')];
    const tableApples = [...root.querySelectorAll<HTMLButtonElement>('[data-apple]')];
    const packPrompt = `Pack ${pack} ${pack === 1 ? 'apple' : 'apples'} for Bear`;
    const countPrompt = 'How many apples are left?';
    const countHint = 'Tap the apples to count, then choose a number.';

    function paint(): void {
      const phase = takeawayPhase(round);
      const packing = phase === 'packing';
      const complete = phase === 'complete';
      const remaining = remainingApples(round);
      title.textContent = packing ? packPrompt : complete ? 'You helped Bear!' : countPrompt;
      hint.textContent = packing
        ? 'Tap an apple to put it in Bear’s basket.'
        : complete ? `${remaining.length} apples are left on the table.` : countHint;
      packedLabel.textContent = `${round.packed.length} of ${pack}`;
      answers.hidden = packing;
      choices.hidden = complete;
      finish.hidden = !complete;
      equationAnswer.textContent = complete ? String(remaining.length) : '?';
      tableApples.forEach((button, slot) => {
        button.hidden = !remaining.includes(slots[slot]!);
        button.setAttribute('aria-label', `${packing ? 'Pack' : 'Count'} apple ${slot + 1}`);
        const number = counted.get(slot);
        button.classList.toggle('is-counted', number !== undefined);
        button.setAttribute('aria-description', number === undefined ? '' : `Counted as ${number}`);
        button.querySelector('.garden-count-number')!.textContent = number === undefined ? '' : String(number);
      });
      basketApples.forEach((image, slot) => { image.hidden = slot >= round.packed.length; });
    }

    function moveToBasket(id: TakeawayApple, button: HTMLButtonElement): void {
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
      if (takeawayPhase(round) === 'counting') {
        title.focus();
        void speech.speak(countPrompt);
      } else {
        root.querySelector<HTMLButtonElement>('button[data-apple]:not([hidden])')!.focus();
        const leftToPack = pack - round.packed.length;
        void speech.speak(`Pack ${leftToPack} more ${leftToPack === 1 ? 'apple' : 'apples'}.`);
      }
    }

    tableApples.forEach((button, slot) => button.addEventListener('click', () => {
      const id = slots[slot]!;
      if (takeawayPhase(round) === 'packing') {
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
        void speech.speak(`${total} take away ${pack} leaves ${remainingApples(round).length}. You helped Bear!`);
      }, { signal });
    }

    root.querySelector('[data-replay]')!.addEventListener('click', () => showRound(replayTakeaway(round)), { signal });
    paint();
    title.focus();
    void speech.speak(packPrompt);
  }

  teardown = () => {
    boardEvents?.abort();
    speech.stop();
    root.remove();
  };
  showRound(newTakeaway());
}
