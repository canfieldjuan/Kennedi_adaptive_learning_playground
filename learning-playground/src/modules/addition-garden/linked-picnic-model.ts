/** One tabletop and two operations on the same fruit. */
export const BEARS_APPLES = ['a', 'b', 'c'] as const;
export const YOUR_APPLES = ['d', 'e'] as const;
export const PICNIC_APPLES = [...BEARS_APPLES, ...YOUR_APPLES] as const;
export type PicnicApple = typeof PICNIC_APPLES[number];
type YourApple = typeof YOUR_APPLES[number];

export type LinkedPicnic =
  | Readonly<{ phase: 'bring' | 'pack'; moved: readonly [] | readonly [YourApple] }>
  | Readonly<{ phase: 'count-total' | 'sum' | 'count-left' | 'complete' }>;

export function newLinkedPicnic(): LinkedPicnic {
  return { phase: 'bring', moved: [] };
}

export function isYourApple(id: PicnicApple): id is YourApple {
  return YOUR_APPLES.some(apple => apple === id);
}

export function isOnPicnicTable(round: LinkedPicnic, id: PicnicApple): boolean {
  if (!isYourApple(id)) return true;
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
  return PICNIC_APPLES.filter(id => isOnPicnicTable(round, id)).length;
}

export function movePicnicApple(round: LinkedPicnic, id: PicnicApple): LinkedPicnic {
  if (round.phase !== 'bring' && round.phase !== 'pack') return round;
  if (!isYourApple(id) || round.moved[0] === id) return round;
  if (!round.moved.length) return { phase: round.phase, moved: [id] };
  return { phase: round.phase === 'bring' ? 'count-total' : 'count-left' };
}

export function answerLinkedPicnic(round: LinkedPicnic, answer: number): LinkedPicnic {
  if ((round.phase !== 'count-total' && round.phase !== 'count-left') || answer !== picnicTotal(round)) return round;
  return { phase: round.phase === 'count-total' ? 'sum' : 'complete' };
}

export function startPackingYourApples(round: LinkedPicnic): LinkedPicnic {
  return round.phase === 'sum' ? { phase: 'pack', moved: [] } : round;
}
