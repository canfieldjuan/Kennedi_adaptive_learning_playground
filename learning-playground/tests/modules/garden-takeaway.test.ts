import { describe, expect, test } from 'vitest';
import { countPicnicApple } from '../../src/modules/addition-garden/garden-model';
import { answerTakeaway, newTakeaway, packApple, remainingApples } from '../../src/modules/addition-garden/takeaway-model';

describe('Bear’s take-away round', () => {
  test('only two distinct apples leave the same table and become basket fruit', () => {
    const start = newTakeaway();
    expect(remainingApples(start)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const one = packApple(start, 'd');
    expect(one).toEqual({ phase: 'packing', packed: ['d'] });
    expect(remainingApples(one)).toEqual(['a', 'b', 'c', 'e']);
    expect(packApple(one, 'd')).toBe(one);
    const two = packApple(one, 'b');
    expect(two).toEqual({ phase: 'counting', packed: ['d', 'b'] });
    expect(remainingApples(two)).toEqual(['a', 'c', 'e']);
    expect(packApple(two, 'a')).toBe(two);
  });

  test('answering needs two packed apples and the correct remaining count', () => {
    const start = newTakeaway();
    expect(answerTakeaway(start, 5)).toBe(start);
    const one = packApple(start, 'a');
    expect(answerTakeaway(one, 4)).toBe(one);
    const two = packApple(one, 'e');
    for (const incorrect of [2, 4]) expect(answerTakeaway(two, incorrect)).toBe(two);
    const complete = answerTakeaway(two, 3);
    expect(complete).toEqual({ phase: 'complete', packed: ['a', 'e'] });
    expect(packApple(complete, 'b')).toBe(complete);
    expect(answerTakeaway(complete, 3)).toBe(complete);
    expect(newTakeaway()).toEqual({ phase: 'packing', packed: [] });
  });

  test('counting an apple again repeats its first number and does not use another number', () => {
    const counts = new Map<number, number>();
    expect([4, 1, 4, 3].map(slot => countPicnicApple(counts, slot))).toEqual([1, 2, 1, 3]);
    expect(counts.size).toBe(3);
  });
});
