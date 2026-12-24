import { expect, test } from 'vitest';
import { advanceArena, pipSize, startArena } from '../../src/modules/hungry-worm/worm-model';
import type { Arena, Point } from '../../src/modules/hungry-worm/worm-model';
import { tileAt } from '../../src/modules/hungry-worm/meadow-geometry';
import { advanceMeadow, loadMeadowView, startMeadow } from '../../src/modules/hungry-worm/worm-meadow';
import { bossPose, bossSize, roundSeconds } from '../../src/modules/hungry-worm/worm-round';
import type { BossRound } from '../../src/modules/hungry-worm/worm-round';

const right = { x: 1, y: 0 };
const still = { x: 0, y: 0 };

function scenario(point: Point = { x: -4200, y: -2650 }): Arena {
  return { ...startArena(), body: [point], growthPoints: 9, berries: [], bugs: [], rivals: [] };
}

test('the countdown brings out one boss in Pip’s current meadow at zero', () => {
  const before = { ...scenario(), clock: roundSeconds - 0.04 };
  const early = advanceArena(before, right, 0.02);
  expect(early.round?.phase).toBe('countdown');
  const arrived = advanceArena(early, right, 0.02);
  expect(arrived.round?.phase).toBe('boss');
  expect(arrived.growthPoints).toBe(before.growthPoints);
  expect(arrived.body[0]).toEqual(advanceArena(scenario(), right, 0.04).body[0]);
});

function arrived(arena = scenario()): Arena & { round: BossRound } {
  const next = advanceArena({ ...arena, clock: roundSeconds - 0.02 }, right, 0.02);
  if (next.round.phase !== 'boss') throw new Error('Expected the boss to have arrived');
  return { ...next, round: next.round };
}

test('arrival preserves movement and puts the gold tail off the travel path', () => {
  const next = arrived();
  const tail = bossPose(next.round, next.clock).at(-1)!;
  expect(tail.x).toBeGreaterThan(next.body[0].x);
  expect(tail.y - next.body[0].y).toBeGreaterThan(pipSize(next.growthPoints).head + bossSize.body);
  expect(next.heading).toEqual(right);
  expect(next.touching).toBe(false);
  expect(next.round.number).toBe(1);
});

test('a moving Pip crosses a tile seam while the boss arrives and food stays in place', () => {
  const state = { ...scenario({ x: -1684, y: -900 }), clock: roundSeconds - 0.04,
    berries: [{ x: -2190, y: -900 }], bugs: [{ x: -2050, y: -900 }] };
  const early = advanceArena(state, right, 0.02);
  expect(tileAt(early.body[0]).column).toBe(-2);
  const after = advanceArena(early, right, 0.02);
  expect(tileAt(after.body[0]).column).toBe(-1);
  expect(after.round.phase).toBe('boss');
  expect(after.berries).toBe(state.berries);
  expect(after.bugs).toBe(state.bugs);
  expect(after.growthPoints).toBe(state.growthPoints);
});

test('a distant boss keeps the same location and remaining pieces when Pip explores and returns', () => {
  const next = arrived();
  const start = { left: -4450, right: -3750, top: -2870, bottom: -2270 };
  const distant = { left: 20500, right: 21200, top: 10300, bottom: 11100 };
  const near = loadMeadowView({ ...startMeadow(), arena: next }, start);
  const away = advanceMeadow(near, still, 0.05, distant);
  const returned = loadMeadowView(away, start);
  expect(returned.arena.round).toBe(next.round);
  expect(returned.arena.growthPoints).toBe(next.growthPoints);
  expect(bossPose(returned.arena.round as BossRound, next.clock)).toEqual(bossPose(next.round, next.clock));
});

test.each([false, true])('the guarded head boings and preserves growth with cooldown %s', coolingDown => {
  const next = arrived();
  const [head] = bossPose(next.round, next.clock + 0.05);
  const position = { x: head.x, y: head.y - bossSize.head - pipSize(next.growthPoints).head - 4 };
  const bite = coolingDown ? { kind: 'boss' as const, id: 'round-1', point: head, at: next.clock } : undefined;
  const bumped = advanceArena({ ...next, body: [position], bite }, { x: 0, y: 1 }, 0.05);
  expect(bumped.touching).toBe(true);
  expect(bumped.tuckedFor).toBeGreaterThan(0);
  expect(bumped.body[0]).toEqual(position);
  expect(bumped.round).toBe(next.round);
  expect(bumped.growthPoints).toBe(next.growthPoints);
});

test('Pip can steer away from overlapping the guarded boss without an extra bonk', () => {
  const state = arrived();
  const [head] = bossPose(state.round, state.clock + 0.05);
  const position = { x: head.x, y: head.y - 40 };
  const away = advanceArena({ ...state, body: [position] }, { x: 0, y: -1 }, 0.05);
  expect(away.touching).toBe(false);
  expect(away.body[0].y).toBeLessThan(position.y);
  expect(away.growthPoints).toBe(state.growthPoints);
});

test('a boss waits while Pip roams without forcing another arrival or reward', () => {
  const state = arrived();
  const distant = { x: -20000, y: 26000 };
  const before = { ...state, body: [distant] as const, clock: state.clock + roundSeconds * 2 };
  const after = advanceArena(before, right, 0.05);
  expect(after.round).toBe(state.round);
  expect(after.body[0].x).toBeGreaterThan(distant.x);
  expect(after.growthPoints).toBe(before.growthPoints);
  expect(after.bite).toBeUndefined();
  expect(after.touching).toBe(false);
});

test('Tiny Pip earns one snack per gold piece and the last bite starts another countdown in place', () => {
  let state: Arena = arrived({ ...scenario(), growthPoints: 0 });
  for (let remaining = 7; remaining > 0; remaining--) {
    const round = state.round;
    expect(round.phase).toBe('boss');
    if (round.phase !== 'boss') throw new Error('Missing active boss');
    expect(round.formation).toHaveLength(remaining);
    const tail = bossPose(round, state.clock + 0.2).at(-1)!;
    const after = advanceArena({ ...state, body: [tail] }, still, 0.2);
    expect(after.growthPoints).toBe(state.growthPoints + 1);
    expect(after.bite?.kind).toBe('boss');
    expect(after.body[0]).toEqual(tail);
    if (after.round.phase === 'boss') {
      const following = bossPose(after.round, after.clock + 0.05).at(-1)!;
      const held = advanceArena({ ...after, body: [following] }, still, 0.05);
      expect(held.growthPoints).toBe(after.growthPoints);
      expect(held.round).toBe(after.round);
    }
    state = after;
  }
  expect(state.round).toEqual({ phase: 'countdown', number: 2, endsAt: state.clock + roundSeconds });
  expect(state.growthPoints).toBe(7);
  const again = advanceArena({ ...state, clock: state.clock + roundSeconds - 0.02 }, right, 0.02);
  expect(again.round).toMatchObject({ phase: 'boss', number: 2 });
  expect(again.growthPoints).toBe(7);
});

test('a boss bite keeps its reward and still applies a later bonk in the same sweep', () => {
  const next = arrived({ ...scenario({ x: 1000, y: 1000 }), growthPoints: 0 });
  const round = { ...next.round, formation: [{ x: 1074, y: 1000 }, { x: 1020, y: 1000 }] as const };
  const state = advanceArena({ ...next, body: [{ x: 1000, y: 1000 }], round }, right, 0.05);
  expect(state.bite?.kind).toBe('boss');
  expect(state.touching).toBe(true);
  expect(state.body[0].x).toBe(1000);
  expect(state.growthPoints).toBe(1);
  expect(state.round).toMatchObject({ phase: 'boss', formation: [{ x: 1074, y: 1000 }] });
});
