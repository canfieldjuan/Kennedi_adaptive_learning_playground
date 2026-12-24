import { describe, expect, test } from 'vitest';
import {
  answerLinkedPicnic, isOnPicnicTable, movePicnicApple, newLinkedPicnic,
  picnicTotal, startPackingYourApples,
} from '../../src/modules/addition-garden/linked-picnic-model';

import { BEAR_STOP, deliver, fruitAt, newGarden, nextLinkedGardenMode, pickApple, returnApple, TREE_STOP } from '../../src/modules/addition-garden/garden-model';

const table = (round: ReturnType<typeof newLinkedPicnic>) =>
  [...round.delivery.bearApples, ...round.delivery.brought].filter(id => isOnPicnicTable(round, id));
const firstDelivery = { bearApples: ['a', 'b', 'c'], brought: ['d', 'e'] } as const;

describe('One picnic, two stories', () => {
  test('replay alternates Bear’s pile while a new garden clears the basket', () => {
    const first = 'linked-picnic';
    const replay = nextLinkedGardenMode(first);
    expect(replay).toBe('linked-picnic-small');
    expect(nextLinkedGardenMode(replay)).toBe(first);
    const initial = newGarden(first);
    expect(pickApple(initial, 'g', TREE_STOP)).toBe(true);
    const fresh = newGarden(replay);
    expect(fresh.setup.bearApples).toEqual(['a', 'b']);
    expect(fresh.setup.requested).toBe(2);
    expect(fruitAt(fresh, 'tree')).toEqual(['d', 'e', 'f', 'g']);
    expect(fruitAt(fresh, 'basket')).toEqual([]);
    expect(fruitAt(initial, 'basket')).toEqual(['g']);
  });

  describe.each([
    ['linked-picnic', ['a', 'b', 'c'], 5, 3],
    ['linked-picnic-small', ['a', 'b'], 4, 2],
  ] as const)('%s', (mode, bearApples, sum, difference) => {
    test.each([
      ['d', 'e'], ['d', 'f'], ['d', 'g'], ['e', 'f'], ['e', 'g'], ['f', 'g'],
    ] as const)('uses only the chosen %s and %s for both operations', (first, second) => {
      const garden = newGarden(mode);
      expect(garden.setup.bearApples).toEqual(bearApples);
      expect(pickApple(garden, second, TREE_STOP)).toBe(true);
      expect(pickApple(garden, first, TREE_STOP)).toBe(true);
      expect(deliver(garden, BEAR_STOP)).toBe('ready-to-share');
      const round = newLinkedPicnic({ bearApples: garden.setup.bearApples, brought: fruitAt(garden, 'basket') });
      expect(round.delivery.brought).toEqual([first, second]);
      expect(table(round)).toEqual(bearApples);
      const absent = fruitAt(garden, 'tree');
      if (mode === 'linked-picnic-small') absent.push('c');
      for (const id of absent) {
        expect(isOnPicnicTable(round, id)).toBe(false);
        expect(movePicnicApple(round, id)).toBe(round);
      }
      const added = movePicnicApple(movePicnicApple(round, first), second);
      expect(table(added)).toEqual([...bearApples, first, second]);
      expect(answerLinkedPicnic(added, sum - 1)).toBe(added);
      const packing = startPackingYourApples(answerLinkedPicnic(added, sum));
      for (const id of absent) {
        expect(isOnPicnicTable(packing, id)).toBe(false);
        expect(movePicnicApple(packing, id)).toBe(packing);
      }
      const remaining = movePicnicApple(movePicnicApple(packing, second), first);
      expect(table(remaining)).toEqual(bearApples);
      expect(answerLinkedPicnic(remaining, difference + 1)).toBe(remaining);
      expect(answerLinkedPicnic(remaining, difference).phase).toBe('complete');
    });
  });

  test.each([
    ['d', 'e', 'f'], ['d', 'e', 'g'], ['d', 'f', 'g'], ['e', 'f', 'g'],
  ] as const)('works out the order and transfers %s, %s and %s once in each direction', (first, second, third) => {
    const garden = newGarden('picnic-order');
    expect(garden.setup).toMatchObject({ bearApples: ['a', 'b'], target: 5, requested: 3 });
    expect(nextLinkedGardenMode('picnic-order')).toBe('picnic-order');
    expect(deliver(garden, BEAR_STOP)).toBe('need-more');
    expect(pickApple(garden, second, TREE_STOP)).toBe(true);
    expect(pickApple(garden, first, TREE_STOP)).toBe(true);
    expect(deliver(garden, BEAR_STOP)).toBe('need-more');
    expect(pickApple(garden, third, TREE_STOP)).toBe(true);
    expect(deliver(garden, BEAR_STOP)).toBe('ready-to-share');
    const round = newLinkedPicnic({ bearApples: garden.setup.bearApples, brought: fruitAt(garden, 'basket') });
    expect(round.delivery.brought).toEqual([first, second, third]);
    expect(table(round)).toEqual(['a', 'b']);
    const unpicked = fruitAt(garden, 'tree')[0]!;
    expect(isOnPicnicTable(round, unpicked)).toBe(false);
    expect(movePicnicApple(round, unpicked)).toBe(round);
    expect(movePicnicApple(round, 'a')).toBe(round);
    const addedOne = movePicnicApple(round, first);
    const addedTwo = movePicnicApple(addedOne, third);
    expect(addedTwo.phase).toBe('bring');
    expect(table(addedTwo)).toEqual(['a', 'b', first, third]);
    expect(movePicnicApple(addedTwo, first)).toBe(addedTwo);
    expect(movePicnicApple(addedTwo, third)).toBe(addedTwo);
    expect(answerLinkedPicnic(addedTwo, 4)).toBe(addedTwo);
    expect(startPackingYourApples(addedTwo)).toBe(addedTwo);
    const added = movePicnicApple(addedTwo, second);
    expect(table(added)).toEqual(['a', 'b', first, second, third]);
    expect(answerLinkedPicnic(added, 4)).toBe(added);
    const packing = startPackingYourApples(answerLinkedPicnic(added, 5));
    expect(movePicnicApple(packing, unpicked)).toBe(packing);
    expect(movePicnicApple(packing, 'b')).toBe(packing);
    const packedOne = movePicnicApple(packing, second);
    const packedTwo = movePicnicApple(packedOne, first);
    expect(packedTwo.phase).toBe('pack');
    expect(table(packedTwo)).toEqual(['a', 'b', third]);
    expect(movePicnicApple(packedTwo, second)).toBe(packedTwo);
    expect(movePicnicApple(packedTwo, first)).toBe(packedTwo);
    expect(answerLinkedPicnic(packedTwo, 3)).toBe(packedTwo);
    const packed = movePicnicApple(packedTwo, third);
    expect(table(packed)).toEqual(['a', 'b']);
    expect(answerLinkedPicnic(packed, 3)).toBe(packed);
    expect(answerLinkedPicnic(packed, 2).phase).toBe('complete');
  });

  test('Bear keeps the orchard inventory intact until an oversized order is corrected', () => {
    const garden = newGarden('picnic-order');
    const all = fruitAt(garden, 'tree');
    for (const id of all) expect(pickApple(garden, id, TREE_STOP)).toBe(true);
    expect(deliver(garden, BEAR_STOP)).toBe('bring-fewer');
    expect(fruitAt(garden, 'basket')).toEqual(all);
    expect(returnApple(garden, BEAR_STOP)).toBe(false);
    expect(returnApple(garden, TREE_STOP)).toBe(true);
    expect(deliver(garden, BEAR_STOP)).toBe('ready-to-share');
    expect(fruitAt(garden, 'basket')).toHaveLength(3);
  });

  test.each([['d', 'e'], ['e', 'd']] as const)('brings %s then %s and takes them away from the same table', (first, second) => {
    const initial = newLinkedPicnic(firstDelivery);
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
    const initial = newLinkedPicnic(firstDelivery);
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
