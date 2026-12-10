import { describe, expect, test } from 'vitest';
import { pointInView, tileAt, tileKey, viewTiles } from '../../src/modules/hungry-worm/meadow-geometry';
import { advanceMeadow, loadMeadowView, startMeadow } from '../../src/modules/hungry-worm/worm-meadow';
import { rivalPose } from '../../src/modules/hungry-worm/worm-model';

const startView = { left: 400, top: 220, right: 1100, bottom: 810 };
const farView = { left: -4600, top: -2950, right: -3900, bottom: -2350 };
const still = { x: 0, y: 0 };

describe('Open Meadow', () => {
  test('negative neighboring tiles have deterministic, separate food and rival identities', () => {
    const first = loadMeadowView(startMeadow(), farView);
    const second = loadMeadowView(startMeadow(), farView);
    expect(first.arena.berries).toEqual(second.arena.berries);
    expect(first.arena.rivals).toEqual(second.arena.rivals);
    expect(first.arena.berries.some(point => pointInView(point, farView))).toBe(true);
    expect(first.arena.rivals.every(rival => rival.origin.x < 0 && rival.origin.y < 0)).toBe(true);
    expect(new Set(first.arena.rivals.map(rival => rival.id)).size).toBe(first.arena.rivals.length);
    expect(first.tiles).toEqual(expect.arrayContaining(viewTiles(farView)));
  });

  test('an offscreen tile stays active while rival worms can reach into view', () => {
    const seamView = { left: 1730, right: 2070, top: 400, bottom: 700 };
    expect(viewTiles(seamView)).not.toContainEqual({ column: 0, row: 0 });
    const near = loadMeadowView(startMeadow(), seamView);
    expect(near.tiles).toContainEqual({ column: 0, row: 0 });
    const far = loadMeadowView(near, { ...seamView, left: 2480, right: 2820 });
    expect(far.tiles).not.toContainEqual({ column: 0, row: 0 });
  });

  test('a stopped body stays in place across a meadow revisit', () => {
    const meadow = startMeadow();
    const rival = meadow.arena.rivals[3];
    const [head, ...pieces] = rivalPose(rival, 0.05);
    const bitten = advanceMeadow({
      ...meadow,
      arena: { ...meadow.arena, body: [{ x: head.x - 38, y: head.y }], growthPoints: 7, rivals: [rival], berries: [], bugs: [] },
    }, { x: 1, y: 0 }, 0.05, { left: 600, right: 1200, top: 400, bottom: 1050 });
    expect(bitten.arena.bite?.kind).toBe('head');
    const farAway = { left: -5000, right: -4600, top: -5000, bottom: -4600 };
    const away = advanceMeadow(bitten, { x: 0, y: 0 }, 0.25, farAway);
    const back = loadMeadowView(away, { left: 600, right: 1200, top: 400, bottom: 1050 });
    const restored = back.arena.rivals.find(candidate => candidate.id === rival.id)!;
    expect(rivalPose(restored, back.arena.clock)).toEqual(pieces);
  });

  test('leaving and revisiting keeps a rival’s growth and keeps consumed food gone', () => {
    const original = startMeadow();
    const eaten = original.arena.berries[0];
    const grownRival = { ...original.arena.rivals[0], growthPoints: 12 };
    const played = {
      ...original,
      arena: {
        ...original.arena,
        berries: original.arena.berries.slice(1),
        rivals: [grownRival, ...original.arena.rivals.slice(1)],
        growthPoints: 27,
      },
    };
    const away = loadMeadowView(played, farView);
    expect(away.arena.rivals).not.toContainEqual(grownRival);
    expect(away.dormant.get('0:0')?.rivals).toContainEqual(grownRival);
    const back = loadMeadowView(away, startView);
    expect(back.arena.rivals).toContainEqual(grownRival);
    expect(back.arena.berries).not.toContainEqual(eaten);
    expect(back.arena.growthPoints).toBe(27);
    expect(back.dormant.has('0:0')).toBe(false);
  });

  test('a pickup in a far tile replenishes in loaded offscreen ground', () => {
    const loaded = loadMeadowView(startMeadow(), farView);
    const pickup = { x: -4200, y: -2650 };
    const meadow = {
      ...loaded,
      arena: { ...loaded.arena, growthPoints: 19, body: [pickup] as const, berries: [pickup], bugs: [], rivals: [] },
    };
    const after = advanceMeadow(meadow, still, 0.05, farView);
    const [berry] = after.arena.berries;
    expect(after.arena.growthPoints).toBe(20);
    expect(berry).toBeDefined();
    expect(pointInView(berry, farView)).toBe(false);
    const keys = after.tiles.map(tileKey);
    expect(keys).toContain(tileKey(tileAt(berry)));
    expect(tileKey(tileAt(berry))).not.toBe('0:0');
    expect(after.arena.refill.waiting.berry).toBe(0);
  });
});
