import { describe, expect, test } from 'vitest';
import {
  answerLinkedPicnic, isOnPicnicTable, movePicnicApple, newLinkedPicnic,
  picnicTotal, startPackingYourApples,
} from '../../src/modules/addition-garden/linked-picnic-model';

import { BEAR_STOP, deliver, fruitAt, LINKED_BEAR_APPLES, newGarden, pickApple, TREE_STOP } from '../../src/modules/addition-garden/garden-model';

const table = (round: ReturnType<typeof newLinkedPicnic>) =>
  [...LINKED_BEAR_APPLES, ...round.brought].filter(id => isOnPicnicTable(round, id));

describe('One picnic, two stories', () => {
  test.each([
    ['d', 'e'], ['d', 'f'], ['d', 'g'], ['e', 'f'], ['e', 'g'], ['f', 'g'],
  ] as const)('the chosen %s and %s are the only apples that can be added and packed', (first, second) => {
    const garden = newGarden('linked-picnic');
    expect(pickApple(garden, second, TREE_STOP)).toBe(true);
    expect(pickApple(garden, first, TREE_STOP)).toBe(true);
    expect(deliver(garden, BEAR_STOP)).toBe('ready-to-share');
    const round = newLinkedPicnic(fruitAt(garden, 'basket'));
    expect(round.brought).toEqual([first, second]);
    for (const unpicked of fruitAt(garden, 'tree')) {
      expect(isOnPicnicTable(round, unpicked)).toBe(false);
      expect(movePicnicApple(round, unpicked)).toBe(round);
    }
    const added = movePicnicApple(movePicnicApple(round, first), second);
    expect(table(added)).toEqual([...LINKED_BEAR_APPLES, first, second]);
    const packing = startPackingYourApples(answerLinkedPicnic(added, 5));
    for (const unpicked of fruitAt(garden, 'tree')) {
      expect(isOnPicnicTable(packing, unpicked)).toBe(false);
      expect(movePicnicApple(packing, unpicked)).toBe(packing);
    }
    const remaining = movePicnicApple(movePicnicApple(packing, second), first);
    expect(table(remaining)).toEqual(LINKED_BEAR_APPLES);
    expect(answerLinkedPicnic(remaining, 3).phase).toBe('complete');
  });

  test.each([['d', 'e'], ['e', 'd']] as const)('brings %s then %s and takes them away from the same table', (first, second) => {
    const initial = newLinkedPicnic(['d', 'e']);
    expect(table(initial)).toEqual(['a', 'b', 'c']);
    expect(movePicnicApple(initial, 'a')).toBe(initial);
    const four = movePicnicApple(initial, first);
    expect(picnicTotal(four)).toBe(4);
    expect(four.phase).toBe('bring');
    expect(movePicnicApple(four, first)).toBe(four);
    const five = movePicnicApple(four, second);
    expect(five.phase).toBe('count-total');
    expect(table(five)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(() => expect(movePicnicApple(five, first)).toBe(five)).not.toThrow();
    expect(startPackingYourApples(five)).toBe(five);
    const sum = answerLinkedPicnic(five, 5);
    expect(sum.phase).toBe('sum');
    const packing = startPackingYourApples(sum);
    expect(packing.phase).toBe('pack');
    expect(table(packing)).toEqual(table(sum));
    expect(movePicnicApple(packing, 'b')).toBe(packing);
    const onePacked = movePicnicApple(packing, second);
    expect(onePacked.phase).toBe('pack');
    expect(table(onePacked)).toContain(first);
    expect(table(onePacked)).not.toContain(second);
    expect(movePicnicApple(onePacked, second)).toBe(onePacked);
    const bothPacked = movePicnicApple(onePacked, first);
    expect(bothPacked.phase).toBe('count-left');
    expect(table(bothPacked)).toEqual(table(initial));
    expect(movePicnicApple(bothPacked, first)).toBe(bothPacked);
    const done = answerLinkedPicnic(bothPacked, 3);
    expect(done.phase).toBe('complete');
    expect(table(done)).toEqual(['a', 'b', 'c']);
    expect(startPackingYourApples(done)).toBe(done);
  });

  test('neither answer can skip a move or succeed with the wrong number', () => {
    const initial = newLinkedPicnic(['d', 'e']);
    expect(answerLinkedPicnic(initial, 3)).toBe(initial);
    const four = movePicnicApple(initial, 'd');
    expect(answerLinkedPicnic(four, 4)).toBe(four);
    const five = movePicnicApple(four, 'e');
    expect(answerLinkedPicnic(five, 3)).toBe(five);
    const sum = answerLinkedPicnic(five, 5);
    expect(answerLinkedPicnic(sum, 5)).toBe(sum);
    const packing = startPackingYourApples(sum);
    expect(answerLinkedPicnic(packing, 5)).toBe(packing);
    const onePacked = movePicnicApple(packing, 'd');
    expect(answerLinkedPicnic(onePacked, 4)).toBe(onePacked);
    const left = movePicnicApple(onePacked, 'e');
    expect(answerLinkedPicnic(left, 5)).toBe(left);
    const done = answerLinkedPicnic(left, 3);
    expect(answerLinkedPicnic(done, 3)).toBe(done);
  });
});
