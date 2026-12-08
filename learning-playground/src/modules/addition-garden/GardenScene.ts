import { destroyLinkedPicnic, renderLinkedPicnic } from './LinkedPicnic';
import type { LinkedPicnicDelivery } from './linked-picnic-model';
import { HOME_CARD_ICONS } from '../home/home-icons';
import type { SpeechServiceInterface } from '../../types/runtime';
import background from '../../../design-source/addition-garden/garden.svg';
import tree from '../../../design-source/addition-garden/tree.svg';
import bear from '../../../design-source/addition-garden/bear.svg';
import bearArt from '../../../design-source/addition-garden/bear.svg?raw';
import apple from '../../../design-source/addition-garden/apple.svg';
import explorer from '../../../design-source/addition-garden/explorer.svg?raw';
import table from '../../../design-source/addition-garden/table.svg?raw';
import {
  BEAR_APPLES, START, TREE_STOP, BEAR_STOP, WALK_SPEED,
  newGarden, nextLinkedGardenMode, fruitAt, near, pickApple, returnApple, deliver, answer, totalOnTable,
  beginHandoff, finishHandoff, cancelHandoff, countPicnicApple, pathTo, walk, type Point, type AppleId, type Cloth, type LinkedGardenMode,
} from './garden-model';
import './garden.css';

const HOME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z" fill="currentColor"/></svg>';
const SOUND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-5v16l-5-5H3ZM16 8q5 4 0 8m3-11q8 7 0 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const appleImage = () => `<img src="${apple}" alt="" draggable="false">`;
let teardown: (() => void) | undefined;

export function destroyGarden(): void { teardown?.(); teardown = undefined; }

export function renderMathGardenMenu(parent: HTMLElement, speech: SpeechServiceInterface): void {
  const root = document.createElement('section');
  root.className = 'garden-menu';
  root.innerHTML = `<a class="garden-utility garden-menu-home" href="#home" aria-label="Return home">${HOME}</a>
    <h1>What shall we play?</h1><p>A little adventure with numbers.</p>
    <nav aria-label="Math games"><a class="garden-menu-card garden-menu-card--garden" href="#garden"><img src="${tree}" alt=""><span>Apple garden</span><small>Pick, carry & add</small></a>
    <a class="garden-menu-card garden-menu-card--takeaway" href="#garden-takeaway"><img src="${bear}" alt=""><span>Bear’s take-away picnic</span><small>Pack & subtract</small></a>
    <a class="garden-menu-card garden-menu-card--linked" href="#garden-linked-picnic"><img src="${apple}" alt=""><span>One picnic, two stories</span><small>Add &amp; take away</small></a>
    <a class="garden-menu-card garden-menu-card--linked" href="#garden-picnic-order"><img src="${bear}" alt=""><span>Bear’s picnic order</span><small>How many more?</small></a>
    <a class="garden-menu-card garden-menu-card--train" href="#activity/number-train"><span class="garden-train-icon" aria-hidden="true">${HOME_CARD_ICONS['home-math']}</span><span>Number Train</span><small>All aboard!</small></a></nav>`;
  parent.append(root);
  void speech.speak('What shall we play? Apple garden, Bear’s take-away picnic, One picnic, two stories, Bear’s picnic order, or Number Train?');
}

export function renderLinkedPicnicAdventure(
  parent: HTMLElement,
  speech: SpeechServiceInterface,
  initialMode: LinkedGardenMode = 'linked-picnic',
): void {
  function startWalk(mode: LinkedGardenMode): void {
    destroyLinkedPicnic();
    renderGarden(parent, speech, {
      mode,
      onDelivery(delivery) {
        destroyGarden();
        renderLinkedPicnic(parent, speech, delivery, () => startWalk(nextLinkedGardenMode(mode)));
      },
    });
  }
  startWalk(initialMode);
}

export function renderGarden(
  parent: HTMLElement,
  speech: SpeechServiceInterface,
  linked?: { mode: LinkedGardenMode; onDelivery: (delivery: LinkedPicnicDelivery) => void },
): void {
  destroyGarden();
  const mode = linked?.mode ?? 'addition';
  const onDelivery = linked?.onDelivery;
  let state = newGarden(mode);
  const { bearApples, requested } = state.setup;
  const bearCount = bearApples.length;
  const target = 'target' in state.setup ? state.setup.target : undefined;
  let position: Point = START;
  let route: Point[] = [];
  type Intent = { kind: 'pick'; id: AppleId } | { kind: 'choose' | 'return' | 'deliver' | 'give' };
  let intent: Intent | undefined;
  const keys = new Set<string>();
  let frame: number | undefined;
  let previousTime = 0;
  let disposed = false;
  let flight: { id: AppleId; elapsed: number } | undefined;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let scale = 1;
  let cameraX = 0;
  let cameraY = 0;
  let facing = 1;
  const instructions = target !== undefined
    ? `I have ${bearCount} apples. I need ${target} altogether. How many more should you bring?`
    : onDelivery
      ? `Bear has ${bearCount} apples. Pick any ${requested} to bring him!`
      : `Bear has ${bearCount} apples. Bring him ${requested} more!`;
  const spokenInstructions = onDelivery
    ? instructions
    : 'Bear has two apples. Pick three more and bring them to the picnic.';
  let message = instructions;
  const counted = new Map<number, number>();
  const controller = new AbortController();
  const signal = controller.signal;
  const root = document.createElement('section');
  root.className = onDelivery ? 'garden-scene garden-picnic-walk' : 'garden-scene';
  root.setAttribute('aria-label', target !== undefined
    ? 'Walk for Bear’s picnic order'
    : onDelivery ? 'Walk to Bear’s linked picnic' : 'Apple garden addition game');
  const title = target === undefined ? 'Bear’s picnic' : 'Bear’s picnic order';
  const orderPile = target === undefined ? '' : `
    <div class="garden-order-pile" role="img" aria-label="${bearCount} of ${target} apples on Bear’s table">
      ${bearApples.map(appleImage).join('')}<span aria-hidden="true">of ${target}</span>
    </div>`;
  root.innerHTML = `<header class="garden-header">
      <a class="garden-utility" href="#math" aria-label="Back to math games">${HOME}</a>
      <div class="garden-title"><span>${title}</span><small>${onDelivery ? 'Add &amp; take away' : 'Apple garden'}</small></div>
      <button class="garden-utility" data-repeat aria-label="Hear the instructions again">${SOUND}</button>
    </header>
    <div class="garden-viewport" tabindex="0" aria-label="Walk in the garden. Use arrow keys or tap the ground. Press Space near the tree to pick an apple, or near Bear to deliver.">
      <div class="garden-world">
        <img class="garden-ground" src="${background}" alt="" draggable="false">
        <img class="garden-tree" src="${tree}" alt="" draggable="false">
        <div class="garden-table">${table}</div>
        <div class="garden-bear">${bearArt}</div>
        <button class="garden-bear-target" aria-label="Walk to Bear and bring the apples"><span>Bear’s picnic</span></button>
        <div class="garden-bear-apples" aria-label="Apples on the picnic table"></div>
        <div class="garden-handoff-apple" hidden>${appleImage()}</div>
        <div class="garden-orchard"></div>
        <div class="garden-destination" hidden></div>
        <div class="garden-player" data-testid="garden-player" aria-label="Your explorer"><div class="garden-player-shadow"></div><div class="garden-player-art">${explorer}<div class="garden-carried"></div></div></div>
      </div>
    </div>
    <div class="garden-dialogue"><img src="${bear}" alt=""><div><span class="garden-speaker">Bear</span>${orderPile}<p data-message role="status" aria-live="polite"></p></div><button class="garden-dialogue-repeat" aria-label="Hear Bear again">${SOUND}</button></div>
    <footer class="garden-tray"><div class="garden-basket"><span class="garden-basket-caption">Your basket</span><div class="garden-basket-fruit" aria-label="Empty basket"></div></div><div class="garden-actions"></div></footer>
    <p class="garden-help">Tap a place to walk · Arrows to move · Space to help</p>
    <dialog class="garden-counting" aria-labelledby="garden-picnic-title"></dialog>`;
  parent.append(root);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const viewport = get('.garden-viewport');
  viewport.style.setProperty('--garden-backdrop', `url("${background}")`);
  const world = get('.garden-world');
  const player = get('.garden-player');
  const art = get('.garden-player-art');
  const destination = get('.garden-destination');
  const orchard = get('.garden-orchard');
  const basket = get('.garden-basket-fruit');
  const actions = get('.garden-actions');
  const counting = get<HTMLDialogElement>('.garden-counting');
  const passingApple = get('.garden-handoff-apple');
  const givingArm = get<SVGElement & HTMLElement>('.garden-give-arm');
  const receivingArm = get<SVGElement & HTMLElement>('.garden-bear-hand');
  const messageNode = get('[data-message]');
  const treeButtons = new Map<AppleId, HTMLButtonElement>();
  const points = onDelivery
    ? [[205, 100], [320, 100], [205, 208], [320, 208]]
    : [[140, 115], [245, 90], [330, 165], [155, 195], [285, 200]];
  for (const [slot, id] of fruitAt(state, 'tree').entries()) {
    const [x, y] = points[slot]!;
    const button = document.createElement('button');
    button.className = 'garden-tree-apple';
    button.setAttribute('aria-label', `Pick apple ${slot + 1}`);
    button.dataset.apple = id;
    button.innerHTML = appleImage();
    button.style.left = `${x}px`;
    button.style.top = `${y}px`;
    button.addEventListener('click', () => approach(TREE_STOP, { kind: 'pick', id }), { signal });
    orchard.append(button);
    treeButtons.set(id, button);
  }
  function say(text: string): void {
    message = text;
    messageNode.textContent = text;
    void speech.speak(text);
  }
  function paintCamera(): void {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    scale = height / 800;
    const horizontalRoom = 1200 - width / scale;
    cameraX = horizontalRoom < 0 ? horizontalRoom / 2
      : Math.max(0, Math.min(horizontalRoom, (flight ? (position.x + 860) / 2 : position.x) - width / scale / 2));
    cameraY = 0;
    world.style.setProperty('--hit-size', `${Math.max(90, 80 / scale)}px`);
    world.style.transform = `translate(${-cameraX * scale}px, ${-cameraY * scale}px) scale(${scale})`;
  }
  function paintPosition(moving = false): void {
    player.style.left = `${position.x}px`;
    player.style.top = `${position.y}px`;
    player.style.zIndex = String(Math.round(position.y));
    player.dataset.x = String(position.x);
    player.dataset.y = String(position.y);
    player.classList.toggle('is-walking', moving);
    art.style.transform = `scaleX(${facing})`;
    paintCamera();
  }
  function button(label: string, html: string, onClick: () => void, secondary = false): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `garden-action${secondary ? ' garden-action--secondary' : ''}`;
    el.setAttribute('aria-label', label);
    el.innerHTML = html;
    el.addEventListener('click', onClick, { signal });
    return el;
  }
  function paint(): void {
    root.dataset.phase = state.phase;
    for (const [id, el] of treeButtons) el.hidden = state.apples[id] !== 'tree';
    const carried = fruitAt(state, 'basket');
    const basketFruit = carried.map(id => `<img data-apple="${id}" src="${apple}" alt="" draggable="false">`).join('');
    basket.innerHTML = basketFruit || '<span class="garden-empty-basket" aria-hidden="true">⌒</span>';
    basket.setAttribute('aria-label', `${carried.length} apples in your basket`);
    get('.garden-carried').innerHTML = carried.map(appleImage).join('');
    get('.garden-bear-apples').innerHTML = Array.from({ length: bearCount + requested }, (_, i) => `<span data-table-slot="${i}">${i < totalOnTable(state) ? appleImage() : ''}</span>`).join('');
    get<HTMLButtonElement>('.garden-bear-target').disabled = !!flight;
    actions.replaceChildren();
    if (state.phase === 'collecting') {
      if (onDelivery) {
        actions.append(button('Walk to the apple tree', `${appleImage()}<span>To the tree</span>`, () => approach(TREE_STOP, { kind: 'choose' })));
      } else {
        actions.append(button('Pick an apple from the tree', `${appleImage()}<span>Pick an apple</span>`, () => {
          const id = fruitAt(state, 'tree')[0];
          if (id) approach(TREE_STOP, { kind: 'pick', id });
          else say('You picked all the apples! Bring three to Bear. You can put the extras back.');
        }));
      }
      if (carried.length) actions.append(button('Put an apple back on the tree', '↶<span>Put one back</span>', () => approach(TREE_STOP, { kind: 'return' }), true));
      actions.append(button('Bring apples to Bear', `<img src="${bear}" alt=""><span>To Bear</span>`, () => approach(BEAR_STOP, { kind: 'deliver' })));
    } else if (state.phase === 'sharing') {
      const give = button('Give an apple to Bear', `${appleImage()}<span>${flight ? 'Passing the apple…' : 'Give an apple'}</span>`, () => approach(BEAR_STOP, { kind: 'give' }));
      give.disabled = !!flight;
      actions.append(give);
    } else {
      actions.append(button('Count the picnic apples', `${appleImage()}<span>Our picnic</span>`, () => showCounting()));
    }
  }
  function focusAvailableApple(): void {
    const first = fruitAt(state, 'tree')[0];
    (first === undefined ? viewport : treeButtons.get(first))?.focus({ preventScroll: true });
  }
  function interact(next: Intent): void {
    if (next.kind === 'choose') {
      focusAvailableApple();
      return;
    }
    if (next.kind === 'give') {
      giveApple();
      return;
    }
    if (next.kind === 'pick') {
      if (pickApple(state, next.id, position)) {
        const n = fruitAt(state, 'basket').length;
        say(n === requested
          ? `${n === 2 ? 'Two' : 'Three'} apples! Bring your basket to Bear.`
          : `${n} ${n === 1 ? 'apple' : 'apples'} in your basket.`);
        paint();
        if (onDelivery) focusAvailableApple();
        return;
      }
    } else if (next.kind === 'return') {
      if (returnApple(state, position)) {
        const reminder = target === undefined
          ? `Bear asked for ${requested === 2 ? 'two' : 'three'}.`
          : `Bear needs ${target} altogether.`;
        say(`${fruitAt(state, 'basket').length} apples in your basket. ${reminder}`);
      }
    } else {
      const result = deliver(state, position);
      const brought = fruitAt(state, 'basket');
      const n = brought.length;
      if (result === 'need-more') say(`You brought ${n}. Pick ${requested - n} more ${requested - n === 1 ? 'apple' : 'apples'} for Bear.`);
      if (result === 'bring-fewer') say(`You brought ${n}. Put ${n - requested} back on the tree, then come see Bear.`);
      if (result === 'ready-to-share') {
        if (onDelivery) {
          onDelivery({ bearApples, brought });
          return;
        }
        facing = 1;
        paintPosition();
        say('You brought apples! Give me one, and I’ll put it on our table.');
      }
      if (result === 'already-delivered') showCounting();
    }
    paint();
  }
  function giveApple(): void {
    const id = beginHandoff(state, position);
    if (id === undefined) return;
    stopMoving();
    facing = 1;
    flight = { id, elapsed: 0 };
    paint();
    paintPosition();
    viewport.focus({ preventScroll: true });
    paintHandoff(0);
    schedule();
  }
  function clearHandoffArt(): void {
    passingApple.hidden = true;
    delete root.dataset.handoff;
    givingArm.style.transform = '';
    receivingArm.style.transform = '';
  }
  function cancelActiveHandoff(): void {
    if (!flight) return;
    flight = undefined;
    cancelHandoff(state);
    clearHandoffArt();
    paint();
    paintPosition();
  }
  function stopActivity(): void {
    stopMoving();
    cancelActiveHandoff();
  }
  function landmark(selector: string): Point {
    const box = get(selector).getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    return { x: (box.x + box.width / 2 - view.x) / scale + cameraX,
      y: (box.y + box.height / 2 - view.y) / scale + cameraY };
  }
  function paintHandoff(progress: number): void {
    const stage = progress < .4 ? 'offering' : progress < .65 ? 'receiving' : 'placing';
    root.dataset.handoff = stage;
    passingApple.hidden = false;
    // Reduced motion shows ordered held poses, never a flying trajectory.
    const p = reducedMotion.matches ? (stage === 'offering' ? .2 : stage === 'receiving' ? .5 : 1) : progress;
    givingArm.style.transform = `rotate(${-65 * Math.sin(Math.min(1, p / .65) * Math.PI)}deg)`;
    receivingArm.style.transform = `rotate(${p < .65 ? -50 * Math.sin(p / .65 * Math.PI) : 60 * Math.sin((p - .65) / .35 * Math.PI)}deg)`;
    const from = landmark('.garden-offer-anchor');
    const paw = landmark('.garden-receive-anchor');
    const slot = landmark(`[data-table-slot="${totalOnTable(state)}"]`);
    let point = paw;
    if (p < .4) {
      const t = p / .4;
      point = { x: from.x + (paw.x - from.x) * t, y: from.y + (paw.y - from.y) * t - 12 * Math.sin(t * Math.PI) };
    } else if (p > .65) {
      const t = Math.min(1, (p - .65) / .25);
      point = { x: paw.x + (slot.x - paw.x) * t, y: paw.y + (slot.y - paw.y) * t - 18 * Math.sin(t * Math.PI) };
    }
    if (reducedMotion.matches) point = stage === 'offering' ? from : stage === 'receiving' ? paw : slot;
    passingApple.style.left = `${point.x}px`;
    passingApple.style.top = `${point.y}px`;
  }
  function approach(target: Point, next?: Intent): void {
    stopActivity();
    counting.close();
    intent = next;
    if (next && near(position, target)) {
      intent = undefined;
      interact(next);
      return;
    }
    route = pathTo(position, target);
    const end = route.at(-1)!;
    destination.style.left = `${end.x}px`;
    destination.style.top = `${end.y}px`;
    destination.hidden = false;
    schedule();
  }
  function schedule(): void {
    if (frame !== undefined || disposed) return;
    previousTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(time: number): void {
    frame = undefined;
    if (disposed) return;
    // Ignore suspended-tab time; a delayed frame must not teleport the child.
    const seconds = Math.min((time - previousTime) / 1000, .05);
    previousTime = time;
    if (flight) {
      flight.elapsed += seconds;
      const progress = Math.min(1, flight.elapsed / (reducedMotion.matches ? .6 : 1.8));
      paintHandoff(progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        const id = flight.id;
        flight = undefined;
        finishHandoff(state, id);
        clearHandoffArt();
        paint();
        if (state.phase === 'counting') {
          say('Thank you! Let’s count our apples. How many altogether?');
          showCounting();
        } else say('Thank you! Give me another apple.');
      }
      return;
    }
    const before = position;
    if (keys.size) {
      const dx = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
      const dy = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
      position = walk(position, dx, dy, seconds);
    } else if (route.length) {
      const next = route[0]!;
      const distance = Math.hypot(next.x - position.x, next.y - position.y);
      if (distance <= WALK_SPEED * seconds) {
        position = next;
        route.shift();
      } else position = walk(position, next.x - position.x, next.y - position.y, seconds);
    }
    if (position.x !== before.x) facing = position.x > before.x ? 1 : -1;
    const moving = position.x !== before.x || position.y !== before.y;
    paintPosition(moving);
    if (keys.size || route.length) frame = requestAnimationFrame(tick);
    else {
      player.classList.remove('is-walking');
      destination.hidden = true;
      const arrived = intent;
      intent = undefined;
      if (arrived) interact(arrived);
    }
  }
  function stopMoving(): void {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    route = [];
    intent = undefined;
    keys.clear();
    destination.hidden = true;
    player.classList.remove('is-walking');
  }
  function showCounting(celebrate = false): void {
    stopMoving();
    const done = state.phase === 'complete';
    counting.innerHTML = `<section class="garden-picnic-panel" aria-label="Our apple picnic">
      <button class="garden-panel-close garden-utility" aria-label="Back to the garden">×</button>
      <img class="garden-picnic-bear" src="${bear}" alt="">
      <h1 id="garden-picnic-title" tabindex="-1">${done ? 'We made a picnic!' : 'How many altogether?'}</h1>
      <div class="garden-count-fruit${done ? ' is-complete' : ''}${celebrate ? ' is-joining' : ''}">
        <div class="garden-count-group" role="group" aria-labelledby="garden-count-bear">
          <p id="garden-count-bear">Bear’s apples</p><div class="garden-count-apples"></div>
        </div>
        ${done ? '' : '<span class="garden-count-plus" aria-hidden="true">+</span>'}
        <div class="garden-count-group" role="group" aria-labelledby="garden-count-yours">
          <p id="garden-count-yours">Your apples</p><div class="garden-count-apples"></div>
        </div>
      </div>
      <div class="garden-equation" aria-live="polite">${BEAR_APPLES} + ${fruitAt(state, 'table').length} = <span>${done ? totalOnTable(state) : '?'}</span></div>
      <div class="garden-answer-row"></div>
      <p class="garden-answer-hint" role="status">${done ? 'Choose a cloth for our picnic.' : 'Tap each apple if you want to count.'}</p>
      <div class="garden-cloth-row" aria-label="Choose a picnic cloth"></div>
      <div class="garden-finish-row"></div>
      ${done ? '<a class="garden-takeaway-link" href="#garden-takeaway">Play Bear’s take-away picnic</a>' : ''}
      </section>`;
    counting.querySelector('.garden-panel-close')!.addEventListener('click', () => { counting.close(); }, { signal });
    const [bearApples, yourApples] = counting.querySelectorAll('.garden-count-apples');
    for (let i = 0; i < totalOnTable(state); i++) {
      const el = button(`Count picnic apple ${i + 1}`, `${appleImage()}<span class="garden-count-number" aria-hidden="true"></span>`, () => {
        const number = countPicnicApple(counted, i);
        paintCount();
        void speech.speak(String(number));
      });
      const badge = el.querySelector('.garden-count-number')!;
      function paintCount(): void {
        const number = counted.get(i);
        el.classList.toggle('is-counted', number !== undefined);
        el.setAttribute('aria-description', number === undefined ? '' : `Counted as ${number}`);
        badge.textContent = number === undefined ? '' : String(number);
      }
      el.className = 'garden-count-apple';
      paintCount();
      (i < BEAR_APPLES ? bearApples : yourApples)!.append(el);
    }
    if (!done) {
      for (const value of [4, 5, 6]) counting.querySelector('.garden-answer-row')!.append(button(`Answer ${value}`, String(value), () => {
        if (answer(state, value)) {
          say('Two plus three makes five. We made a picnic!');
          paint();
          showCounting(true);
          counting.querySelector<HTMLElement>('#garden-picnic-title')!.focus();
        } else {
          counting.querySelector('.garden-answer-hint')!.textContent = 'Let’s touch each apple and count together.';
          void speech.speak('Let’s touch each apple and count together.');
        }
      }));
    } else {
      for (const [color, name] of [['rose', 'Rose'], ['sky', 'Sky'], ['honey', 'Honey']] as const) {
        const el = button(`${name} picnic cloth`, '<span aria-hidden="true">✓</span>', () => {
          state.cloth = color;
          applyCloth();
          showCounting();
        });
        el.className = `garden-cloth garden-cloth--${color}`;
        el.setAttribute('aria-pressed', String(state.cloth === color));
        counting.querySelector('.garden-cloth-row')!.append(el);
      }
      counting.querySelector('.garden-finish-row')!.append(
        button('See our picnic in the garden', 'See our picnic', () => { counting.close(); }),
        button('Play again', 'Play again', replay, true),
      );
    }
    if (!counting.open) counting.showModal();
  }
  function applyCloth(): void {
    const colors: Record<Cloth, string> = { rose: '#d98987', sky: '#78afb6', honey: '#d6b65d' };
    root.style.setProperty('--picnic-cloth', colors[state.cloth]);
  }
  function replay(): void {
    stopActivity();
    state = newGarden(mode);
    counted.clear();
    position = START;
    facing = 1;
    counting.close();
    applyCloth();
    paint();
    paintPosition();
    say(spokenInstructions);
  }
  get('[data-repeat]').addEventListener('click', () => void speech.speak(message), { signal });
  get('.garden-dialogue-repeat').addEventListener('click', () => void speech.speak(message), { signal });
  get('.garden-bear-target').addEventListener('click', () => approach(BEAR_STOP, { kind: 'deliver' }), { signal });
  viewport.addEventListener('click', event => {
    if ((event.target as Element).closest('button')) return;
    const bounds = viewport.getBoundingClientRect();
    viewport.focus({ preventScroll: true });
    approach({ x: (event.clientX - bounds.left) / scale + cameraX, y: (event.clientY - bounds.top) / scale + cameraY });
  }, { signal });
  const movementKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', event => {
    if (counting.open) return;
    if (movementKeys.has(event.key)) {
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      cancelActiveHandoff();
      route = [];
      intent = undefined;
      destination.hidden = true;
      keys.add(event.key);
      schedule();
    } else if ((event.key === ' ' || event.key.toLowerCase() === 'e') && event.target === viewport) {
      event.preventDefault();
      if (event.repeat) return;
      if (state.phase === 'sharing') {
        if (near(position, BEAR_STOP)) giveApple();
        else say('Come back to Bear to give him an apple.');
      } else if (near(position, TREE_STOP)) {
        const id = fruitAt(state, 'tree')[0];
        if (id) interact({ kind: 'pick', id });
      } else if (near(position, BEAR_STOP)) interact({ kind: 'deliver' });
      else say('Walk closer to the apple tree or Bear.');
    }
  }, { signal });
  window.addEventListener('keyup', event => { keys.delete(event.key); }, { signal });
  window.addEventListener('blur', stopActivity, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopActivity(); }, { signal });
  const resize = new ResizeObserver(paintCamera);
  resize.observe(viewport);
  paint();
  paintPosition();
  messageNode.textContent = message;
  void speech.speak(spokenInstructions);
  teardown = () => {
    disposed = true;
    stopActivity();
    controller.abort();
    resize.disconnect();
    speech.stop();
    root.remove();
  };
}
