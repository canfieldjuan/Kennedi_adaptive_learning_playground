import { APPLE_IDS, type AppleId } from './garden-model';

export const PACK_TARGET = 2;

type PackedPair = readonly [AppleId, AppleId];

export type TakeawayRound =
  | { phase: 'packing'; packed: readonly [] | readonly [AppleId] }
  | { phase: 'counting' | 'complete'; packed: PackedPair };

export function newTakeaway(): TakeawayRound {
  return { phase: 'packing', packed: [] };
}

export function remainingApples(round: TakeawayRound): AppleId[] {
  return APPLE_IDS.filter(id => !round.packed.some(packed => packed === id));
}

export function packApple(round: TakeawayRound, id: AppleId): TakeawayRound {
  if (round.phase !== 'packing') return round;
  const [first] = round.packed;
  if (first === undefined) return { phase: 'packing', packed: [id] };
  if (first === id) return round;
  return { phase: 'counting', packed: [first, id] };
}

export function answerTakeaway(round: TakeawayRound, answer: number): TakeawayRound {
  if (round.phase !== 'counting' || answer !== remainingApples(round).length) return round;
  return { phase: 'complete', packed: round.packed };
}
