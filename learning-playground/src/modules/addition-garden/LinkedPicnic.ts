import background from '../../../design-source/addition-garden/garden.svg';
import bear from '../../../design-source/addition-garden/bear.svg';
import apple from '../../../design-source/addition-garden/apple.svg';
import type { SpeechServiceInterface } from '../../types/runtime';
import { countPicnicApple, type AppleId } from './garden-model';
import {
  answerLinkedPicnic, isOnPicnicTable, isYourApple, movePicnicApple, newLinkedPicnic,
  picnicTotal, startPackingYourApples, type LinkedPicnic, type LinkedPicnicDelivery,
} from './linked-picnic-model';
import './garden.css';

let teardown: (() => void) | undefined;

export function destroyLinkedPicnic(): void {
  teardown?.();
  teardown = undefined;
}

export function renderLinkedPicnic(
  parent: HTMLElement,
  speech: SpeechServiceInterface,
  delivery: LinkedPicnicDelivery,
  replay: () => void,
): void {
  destroyLinkedPicnic();
  const controller = new AbortController();
  const { signal } = controller;
  let round = newLinkedPicnic(delivery);
  const { bearApples, brought } = delivery;
  const bearCount = bearApples.length;
  const fruit = [...bearApples, ...brought];
  const broughtWord = brought.length === 2 ? 'two' : String(brought.length);
  const copy: Record<LinkedPicnic['phase'], { title: string; hint: string }> = {
    bring: { title: `Bring ${brought.length} apples to Bear`, hint: `Bear has ${bearCount}. Tap your gold apples to add them to the table.` },
    'count-total': { title: 'How many apples altogether?', hint: 'Tap the apples to count, then choose a number.' },
    sum: { title: `Together we have ${fruit.length} apples!`, hint: `Now Bear wants to pack the ${broughtWord} apples you brought.` },
    pack: { title: `Pack the ${brought.length} apples you brought`, hint: 'Tap your gold apples to put them in Bear’s basket.' },
    'count-left': { title: 'How many apples are left?', hint: 'Tap the apples to count, then choose a number.' },
    complete: { title: `We’re back to Bear’s ${bearCount} apples!`, hint: `You added ${brought.length} apples, then took the same ${brought.length} away.` },
  };
  const counted = new Map<number, number>();
  const root = document.createElement('section');
  root.className = 'garden-scene takeaway linked-picnic';
  root.setAttribute('aria-label', 'One picnic, two stories');
  root.style.setProperty('--takeaway-garden', `url("${background}")`);
  root.innerHTML = `
    <section class="garden-picnic-panel takeaway-panel" aria-labelledby="linked-picnic-title">
      <a class="takeaway-back" href="#math">‹ Math games</a>
      <img class="garden-picnic-bear takeaway-bear" src="${bear}" alt="">
      <h1 id="linked-picnic-title" tabindex="-1"></h1>
      <p class="takeaway-hint" role="status"></p>
      <div class="garden-count-fruit takeaway-table" style="--takeaway-columns: ${fruit.length}" role="group" aria-label="Apples on the table">
        ${fruit.map(id => `<span class="takeaway-table-slot" data-table-slot="${id}"></span>`).join('')}
      </div>
      <div class="takeaway-basket" role="group" aria-labelledby="linked-basket-label">
        <p id="linked-basket-label" class="takeaway-basket-label"></p>
        <div class="takeaway-basket-tray">
          ${brought.map(id => `<span class="takeaway-basket-slot linked-basket-slot" data-basket-slot="${id}"></span>`).join('')}
        </div>
      </div>
      <div class="garden-equation linked-equation" data-sum hidden>${bearCount} + ${brought.length} = <span>?</span></div>
      <div class="garden-equation linked-equation" data-difference hidden>${fruit.length} − ${brought.length} = <span>?</span></div>
      <div class="garden-answer-row" hidden>
        ${[bearCount, fruit.length - 1, fruit.length].map(value => `<button class="garden-action" type="button" value="${value}" aria-label="Answer ${value}">${value}</button>`).join('')}
      </div>
      <div class="garden-finish-row linked-finish">
        <button class="garden-action" type="button" data-pack hidden>Pack your ${broughtWord} apples</button>
        <button class="garden-action" type="button" data-replay hidden>Play again</button>
      </div>
    </section>`;
  parent.append(root);

  const title = root.querySelector<HTMLElement>('#linked-picnic-title')!;
  const hint = root.querySelector<HTMLElement>('.takeaway-hint')!;
  const basketLabel = root.querySelector<HTMLElement>('#linked-basket-label')!;
  const sum = root.querySelector<HTMLElement>('[data-sum]')!;
  const difference = root.querySelector<HTMLElement>('[data-difference]')!;
  const sumValue = sum.querySelector('span')!;
  const differenceValue = difference.querySelector('span')!;
  const choices = root.querySelector<HTMLElement>('.garden-answer-row')!;
  const packButton = root.querySelector<HTMLButtonElement>('[data-pack]')!;
  const replayButton = root.querySelector<HTMLButtonElement>('[data-replay]')!;
  const apples = fruit.map((id, slot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = isYourApple(round, id) ? 'garden-count-apple linked-your-apple' : 'garden-count-apple';
    button.dataset.apple = id;
    button.innerHTML = `<img src="${apple}" alt="" draggable="false"><span class="garden-count-number" aria-hidden="true"></span>`;
    button.addEventListener('click', () => handleApple(id, slot, button), { signal });
    return {
      id, button,
      badge: button.querySelector('.garden-count-number')!,
      tableSlot: root.querySelector(`[data-table-slot="${id}"]`)!,
      basketSlot: root.querySelector(`[data-basket-slot="${id}"]`),
    };
  });

  function paint(): void {
    const phase = round.phase;
    const bringing = phase === 'bring';
    const packing = phase === 'pack';
    const countTotal = phase === 'count-total';
    const countLeft = phase === 'count-left';
    const complete = phase === 'complete';
    title.textContent = copy[phase].title;
    hint.textContent = copy[phase].hint;
    basketLabel.textContent = packing || countLeft || complete ? 'Bear’s basket' : 'Your basket';
    sum.hidden = bringing;
    sumValue.textContent = countTotal ? '?' : String(fruit.length);
    difference.hidden = !countLeft && !complete;
    differenceValue.textContent = complete ? String(picnicTotal(round)) : '?';
    choices.hidden = !countTotal && !countLeft;
    packButton.hidden = phase !== 'sum';
    replayButton.hidden = !complete;

    apples.forEach(({ id, button, badge, tableSlot, basketSlot }, slot) => {
      const yours = isYourApple(round, id);
      const onTable = isOnPicnicTable(round, id);
      const destination = onTable ? tableSlot : basketSlot!;
      if (button.parentElement !== destination) destination.append(button);
      // Use the model’s actual transfer decision to enable each control.
      button.disabled = bringing || packing ? movePicnicApple(round, id) === round : !onTable;
      const action = bringing && yours ? 'Bring your' : packing && yours ? 'Pack your' : 'Count';
      const labelNumber = yours && (bringing || packing) ? slot - bearCount + 1 : slot + 1;
      button.setAttribute('aria-label', `${action} apple ${labelNumber}`);
      const number = counted.get(slot);
      button.classList.toggle('is-counted', number !== undefined);
      button.setAttribute('aria-description', number === undefined ? '' : `Counted as ${number}`);
      badge.textContent = number === undefined ? '' : String(number);
    });
  }

  function announce(): void {
    title.focus();
    void speech.speak(`${copy[round.phase].title} ${copy[round.phase].hint}`);
  }

  function handleApple(id: AppleId, slot: number, button: HTMLButtonElement): void {
    const phase = round.phase;
    if (phase === 'bring' || phase === 'pack') {
      const next = movePicnicApple(round, id);
      if (next === round) return;
      const start = button.getBoundingClientRect();
      button.classList.remove('takeaway-packing');
      round = next;
      paint();
      const end = button.getBoundingClientRect();
      button.style.setProperty('--pack-x', `${start.left - end.left}px`);
      button.style.setProperty('--pack-y', `${start.top - end.top}px`);
      button.classList.add('takeaway-packing');
      if (round.phase !== phase) announce();
      else root.querySelector<HTMLButtonElement>('.linked-your-apple:not(:disabled)')!.focus();
    } else if (isOnPicnicTable(round, id)) {
      const number = countPicnicApple(counted, slot);
      paint();
      void speech.speak(String(number));
    }
  }

  for (const button of choices.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      const next = answerLinkedPicnic(round, Number(button.value));
      if (next === round) {
        hint.textContent = 'Let’s touch the apples on the table and count together.';
        void speech.speak(hint.textContent);
        return;
      }
      round = next;
      paint();
      announce();
    }, { signal });
  }

  packButton.addEventListener('click', () => {
    const next = startPackingYourApples(round);
    if (next === round) return;
    round = next;
    counted.clear();
    paint();
    announce();
  }, { signal });

  replayButton.addEventListener('click', () => {
    if (round.phase === 'complete') replay();
  }, { signal });

  teardown = () => {
    controller.abort();
    speech.stop();
    root.remove();
  };
  paint();
  announce();
}
