import { describe, expect, test } from 'vitest';
import { countPicnicApple } from '../../src/modules/addition-garden/garden-model';
import {
  answerTakeaway, newTakeaway, packApple, remainingApples, replayTakeaway, tableSlots,
  takeawayChoices, takeawayPhase, takeawayPlan,
} from '../../src/modules/addition-garden/takeaway-model';

describe('Bear’s take-away round', () => {
  test('only distinct apples from the current table can go into Bear’s basket', () => {
    const start = newTakeaway();
    expect(remainingApples(start)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(packApple(start, 'f')).toBe(start);
    const one = packApple(start, 'd');
    expect(one.packed).toEqual(['d']);
    expect(takeawayPhase(one)).toBe('packing');
    expect(remainingApples(one)).toEqual(['a', 'b', 'c', 'e']);
    expect(packApple(one, 'd')).toBe(one);
    const two = packApple(one, 'b');
    expect(two.packed).toEqual(['d', 'b']);
    expect(takeawayPhase(two)).toBe('counting');
    expect(remainingApples(two)).toEqual(['a', 'c', 'e']);
    expect(packApple(two, 'a')).toBe(two);
    const largerTable = replayTakeaway(start);
    expect(packApple(largerTable, 'f').packed).toEqual(['f']);
  });

  test('answering needs the requested number packed and the correct remaining count', () => {
    const start = newTakeaway();
    expect(answerTakeaway(start, 5)).toBe(start);
    const one = packApple(start, 'a');
    expect(answerTakeaway(one, 4)).toBe(one);
    const two = packApple(one, 'e');
    for (const incorrect of [2, 4]) expect(answerTakeaway(two, incorrect)).toBe(two);
    const complete = answerTakeaway(two, 3);
    expect(takeawayPhase(complete)).toBe('complete');
    expect(complete.packed).toEqual(['a', 'e']);
    expect(packApple(complete, 'b')).toBe(complete);
    expect(answerTakeaway(complete, 3)).toBe(complete);
  });

  test('replay cycles through different plans and the plan determines each boundary', () => {
    const expected = [
      { total: 5, pack: 2, choices: [2, 3, 4] },
      { total: 6, pack: 2, choices: [4, 5, 3] },
      { total: 4, pack: 1, choices: [4, 2, 3] },
      { total: 6, pack: 3, choices: [3, 4, 2] },
    ];
    let round = newTakeaway();
    for (const { total, pack, choices } of expected) {
      expect(takeawayPlan(round)).toMatchObject({ total, pack });
      expect(round.packed).toEqual([]);
      expect(takeawayPhase(round)).toBe('packing');
      const slots = tableSlots(round);
      expect(slots).toHaveLength(total);
      expect(takeawayChoices(round)).toEqual(choices);
      for (const id of slots.slice(0, pack)) {
        expect(takeawayPhase(round)).toBe('packing');
        round = packApple(round, id);
      }
      expect(takeawayPhase(round)).toBe('counting');
      expect(remainingApples(round)).toEqual(slots.slice(pack));
      expect(packApple(round, slots[pack]!)).toBe(round);
      expect(answerTakeaway(round, total - pack + 1)).toBe(round);
      round = answerTakeaway(round, total - pack);
      expect(takeawayPhase(round)).toBe('complete');
      round = replayTakeaway(round);
    }
    expect(round).toEqual(newTakeaway());
  });

  test('counting an apple again repeats its first number and does not use another number', () => {
    const counts = new Map<number, number>();
    expect([4, 1, 4, 3].map(slot => countPicnicApple(counts, slot))).toEqual([1, 2, 1, 3]);
    expect(counts.size).toBe(3);
  });
});
