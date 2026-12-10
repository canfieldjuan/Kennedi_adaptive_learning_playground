/**
 * The ladder step she has reached: which question kinds a run may ask.
 * One finished run moves it up one kind. It is the game's only stored value.
 */

import { LAST_STEP } from './runner-questions';

export const LADDER_STORAGE_KEY = 'learning-runner.ladder-step';

type LadderStore = Pick<Storage, 'getItem' | 'setItem'>;

/** The stored step, or 0 when nothing valid is stored. */
export function readLadderStep(store: LadderStore): number {
  let raw: string | null;
  try {
    raw = store.getItem(LADDER_STORAGE_KEY);
  } catch {
    return 0;
  }
  if (raw === null || !/^\d+$/.test(raw)) return 0;
  const step = Number(raw);
  return step <= LAST_STEP ? step : LAST_STEP;
}

/** The step after a finished run that started at `step`. */
export function nextLadderStep(step: number): number {
  return Math.min(LAST_STEP, Math.max(0, Math.floor(step)) + 1);
}

export function saveLadderStep(store: LadderStore, step: number): void {
  const value = Math.min(LAST_STEP, Math.max(0, Math.floor(step)));
  try {
    store.setItem(LADDER_STORAGE_KEY, String(value));
  } catch {
    // Storage full or blocked: the next run simply starts from the last saved step.
  }
}
