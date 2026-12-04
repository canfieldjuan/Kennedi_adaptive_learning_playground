import { APPLE_IDS } from './garden-model';

const TABLE_SLOTS = [...APPLE_IDS, 'f'] as const;
export type TakeawayApple = (typeof TABLE_SLOTS)[number];

type PlanId = 'picnic' | 'big-table' | 'one-for-bear' | 'three-for-bear';

const PLANS = {
  picnic: { total: 5, pack: 2, optionRotation: 0, next: 'big-table' },
  'big-table': { total: 6, pack: 2, optionRotation: 1, next: 'one-for-bear' },
  'one-for-bear': { total: 4, pack: 1, optionRotation: 2, next: 'three-for-bear' },
  'three-for-bear': { total: 6, pack: 3, optionRotation: 1, next: 'picnic' },
} as const satisfies Record<PlanId, { total: number; pack: number; optionRotation: 0 | 1 | 2; next: PlanId }>;

export type TakeawayRound = Readonly<{
  planId: PlanId;
  packed: readonly TakeawayApple[];
  solved: boolean;
}>;

function start(planId: PlanId): TakeawayRound {
  return { planId, packed: [], solved: false };
}

export function newTakeaway(): TakeawayRound {
  return start('picnic');
}

export function takeawayPlan(round: TakeawayRound) {
  return PLANS[round.planId];
}

export function replayTakeaway(round: TakeawayRound): TakeawayRound {
  return start(takeawayPlan(round).next);
}

export function takeawayPhase(round: TakeawayRound): 'packing' | 'counting' | 'complete' {
  if (round.solved) return 'complete';
  return round.packed.length < takeawayPlan(round).pack ? 'packing' : 'counting';
}

export function tableSlots(round: TakeawayRound): TakeawayApple[] {
  return TABLE_SLOTS.slice(0, takeawayPlan(round).total);
}

export function remainingApples(round: TakeawayRound): TakeawayApple[] {
  return tableSlots(round).filter(id => !round.packed.includes(id));
}

/** Rotate the result's position so Kennedi has a reason to read each choice. */
export function takeawayChoices(round: TakeawayRound): number[] {
  const { total, pack, optionRotation } = takeawayPlan(round);
  const answer = total - pack;
  const options = [answer - 1, answer, answer + 1];
  return [...options.slice(optionRotation), ...options.slice(0, optionRotation)];
}

export function packApple(round: TakeawayRound, id: TakeawayApple): TakeawayRound {
  if (takeawayPhase(round) !== 'packing' || !remainingApples(round).includes(id)) return round;
  return { ...round, packed: [...round.packed, id] };
}

export function answerTakeaway(round: TakeawayRound, answer: number): TakeawayRound {
  if (takeawayPhase(round) !== 'counting' || answer !== remainingApples(round).length) return round;
  return { ...round, solved: true };
}
