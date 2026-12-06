import { LINKED_BEAR_APPLES, type AppleId } from './garden-model';

/** The tabletop transfers only the fruit delivered from the garden. */
export type LinkedPicnic = Readonly<{ brought: readonly AppleId[] }> & (
  | Readonly<{ phase: 'bring' | 'pack'; moved: readonly [] | readonly [AppleId] }>
  | Readonly<{ phase: 'count-total' | 'sum' | 'count-left' | 'complete' }>
);

export function newLinkedPicnic(brought: readonly AppleId[]): LinkedPicnic {
  return { phase: 'bring', moved: [], brought };
}

export function isYourApple(round: LinkedPicnic, id: AppleId): boolean {
  return round.brought.includes(id);
}

export function isOnPicnicTable(round: LinkedPicnic, id: AppleId): boolean {
  if (!isYourApple(round, id)) return LINKED_BEAR_APPLES.some(apple => apple === id);
  switch (round.phase) {
    case 'bring': return round.moved[0] === id;
    case 'pack': return round.moved[0] !== id;
    case 'count-left':
    case 'complete': return false;
    case 'count-total':
    case 'sum': return true;
  }
}

export function picnicTotal(round: LinkedPicnic): number {
  return [...LINKED_BEAR_APPLES, ...round.brought].filter(id => isOnPicnicTable(round, id)).length;
}

export function movePicnicApple(round: LinkedPicnic, id: AppleId): LinkedPicnic {
  if (round.phase !== 'bring' && round.phase !== 'pack') return round;
  if (!isYourApple(round, id) || round.moved[0] === id) return round;
  if (!round.moved.length) return { phase: round.phase, moved: [id], brought: round.brought };
  return { phase: round.phase === 'bring' ? 'count-total' : 'count-left', brought: round.brought };
}

export function answerLinkedPicnic(round: LinkedPicnic, answer: number): LinkedPicnic {
  if ((round.phase !== 'count-total' && round.phase !== 'count-left') || answer !== picnicTotal(round)) return round;
  return { phase: round.phase === 'count-total' ? 'sum' : 'complete', brought: round.brought };
}

export function startPackingYourApples(round: LinkedPicnic): LinkedPicnic {
  return round.phase === 'sum' ? { phase: 'pack', moved: [], brought: round.brought } : round;
}
