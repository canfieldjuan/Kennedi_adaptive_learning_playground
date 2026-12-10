import { describe, expect, test } from 'vitest';
import { advanceArena, canEatFood, pipSize, rivalPose, rivalRelation, startArena, tierFor, tierRules, visibleBody } from '../../src/modules/hungry-worm/worm-model';
import type { Arena, Point } from '../../src/modules/hungry-worm/worm-model';

function place(state: Arena, x: number, y: number): Arena {
  return { ...state, body: [{ x, y }, ...state.body.slice(1).map((_, i) => ({ x: x - (i + 1) * 13, y }))] };
}

const right = { x: 1, y: 0 };
const left = { x: -1, y: 0 };
const still = { x: 0, y: 0 };

function steer(state: Arena, input: Point, frames: number): Arena {
  for (let i = 0; i < frames; i++) state = advanceArena(state, input, 0.05);
  return state;
}

describe('Hungry Worm arena', () => {
  test('Pip travels ten percent slower at full steering in either direction', () => {
    const state = { ...startArena(), berries: [], rivals: [] };
    const slowerDistance = 168.3 * 0.2;
    expect(steer(state, right, 4).body[0].x - state.body[0].x).toBeCloseTo(slowerDistance);
    expect(state.body[0].x - steer(state, left, 4).body[0].x).toBeCloseTo(slowerDistance);
  });

  test('berries grow Pip and replenish away from the pickup', () => {
    const before = startArena();
    const after = steer(before, right, 4);
    expect(after.growthPoints).toBeGreaterThan(0);
    expect(after.body).toHaveLength(before.body.length + after.growthPoints);
    expect(after.berries).toHaveLength(before.berries.length);
    expect(after.berries).not.toContainEqual({ x: 790, y: 520 });
    expect(before.berries).toContainEqual({ x: 790, y: 520 });
  });

  test('the exact first two milestones open the right prey', () => {
    expect([0, 3, 4, 6, 7, 30].map(tierFor)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(canEatFood(1, 'bug')).toBe(false);
    expect(canEatFood(2, 'bug')).toBe(true);
    expect(canEatFood(3, 'bug')).toBe(true);
  });

  test('an unopened bug stays in the meadow, then a Small Pip eats it only once', () => {
    const base = { ...startArena(), rivals: [], berries: [] };
    const bug = { x: base.body[0].x + 10, y: base.body[0].y };
    const near = { ...base, bugs: [bug] };
    expect(advanceArena(near, right, 0.05).bugs).toEqual([bug]);
    const ate = advanceArena({ ...near, growthPoints: 4 }, right, 0.05);
    expect(ate.growthPoints).toBe(5);
    expect(ate.bugs).toEqual([]);
    expect(advanceArena(ate, right, 0.05).growthPoints).toBe(5);
  });

  test('the same tiny worm goes from peer to neutral to edible', () => {
    const base = startArena();
    const [big] = base.rivals;
    const little = base.rivals[3];
    const position = rivalPose(little, 0.05)[0];
    const close = place({ ...base, berries: [], bugs: [] }, position.x - 32, position.y);
    expect(rivalRelation(close, little)).toBe('peer');
    const bounced = advanceArena(close, right, 0.05);
    expect(bounced.body[0].x).toBeLessThan(close.body[0].x);
    expect(bounced.tuckedFor).toBe(0);
    expect(bounced.rivals).toContainEqual(little);
    expect(bounced.growthPoints).toBe(0);

    const small = { ...close, growthPoints: 4 };
    expect(rivalRelation(small, little)).toBe('neutral');
    const nudged = advanceArena(small, right, 0.05);
    expect(nudged.rivals).toContainEqual(little);
    expect(nudged.body[0].x).toBeLessThan(small.body[0].x);
    expect(nudged.tuckedFor).toBe(0);
    const medium = { ...close, growthPoints: 7 };
    expect(rivalRelation(medium, little)).toBe('edible');
    const ate = advanceArena(medium, right, 0.05);
    expect(ate.rivals).not.toContainEqual(little);
    expect(ate.rivals).toContainEqual(big);
    expect(ate.growthPoints).toBe(8);
    expect(ate.touching).toBe(false);
    expect(advanceArena(ate, right, 0.05).growthPoints).toBe(8);

    const danger = advanceArena(place(base, 970, 525), right, 0.05);
    expect(danger.touching).toBe(true);
    expect(danger.rivals).toContainEqual(big);
    expect(danger.growthPoints).toBe(base.growthPoints);
  });

  test('a bonk holds position, tucks one segment, and preserves every pickup', () => {
    const grown = steer(startArena(), right, 4);
    const rivalHead = rivalPose(grown.rivals[0], grown.clock + 0.05)[0];
    const before = place(grown, rivalHead.x - 43, rivalHead.y);
    const bumped = advanceArena(before, right, 0.05);
    expect(bumped.body[0]).toEqual(before.body[0]);
    expect(visibleBody(bumped)).toHaveLength(before.body.length - 1);
    expect(steer(bumped, right, 3).body).toHaveLength(before.body.length);
    expect(visibleBody(steer(bumped, right, 3))).toHaveLength(before.body.length - 1);
    expect(bumped.growthPoints).toBe(grown.growthPoints);
    expect(bumped.berries).toBe(grown.berries);
  });

  test('steering away works immediately and restores full length without collecting food', () => {
    const base = place(startArena(), 970, 525);
    const bumped = advanceArena(base, right, 0.05);
    const escaped = advanceArena(bumped, left, 0.05);
    expect(escaped.body[0].x).toBeLessThan(base.body[0].x);
    expect(escaped.touching).toBe(false);
    const recovered = steer(escaped, still, 16);
    expect(visibleBody(recovered)).toHaveLength(base.body.length);
    expect(recovered.growthPoints).toBe(base.growthPoints);
  });

  test('Pip can steer away even when a moving rival comes inside contact range', () => {
    const base = startArena();
    const rival = rivalPose(base.rivals[0], 0.05)[0];
    const close = place(base, rival.x - 20, rival.y);
    const after = advanceArena(close, left, 0.05);
    expect(after.body[0].x).toBeLessThan(close.body[0].x);
    expect(after.touching).toBe(false);
    expect(after.growthPoints).toBe(0);
  });

  test('a big worm stays a rival even when it wanders next to idle Pip', () => {
    const base = { ...startArena(), berries: [] };
    const rival = rivalPose(base.rivals[0], 0.05)[0];
    const close = place(base, rival.x - 13, rival.y);
    const after = advanceArena(close, still, 0.05);
    expect(after.rivals).toBe(close.rivals);
    expect(after.growthPoints).toBe(0);
    expect(after.tuckedFor).toBe(0);
  });

  test('a blocked move leaves even a nearby snack available for a safe approach', () => {
    const base = startArena();
    const rival = rivalPose(base.rivals[0], 0.05)[0];
    const headX = rival.x - 42;
    const close = place({ ...base, berries: [{ x: rival.x - 18, y: rival.y }] }, headX, rival.y);
    const after = advanceArena(close, right, 0.05);
    expect(after.touching).toBe(true);
    expect(after.berries).toBe(close.berries);
    expect(after.growthPoints).toBe(0);
  });

  test('the sweep collects crossed food but does not reach ahead of Pip', () => {
    const base = { ...startArena(), rivals: [], bugs: [] };
    const head = base.body[0];
    const beyond = { x: head.x + 90, y: head.y };
    expect(advanceArena({ ...base, berries: [beyond] }, right, 0.05).growthPoints).toBe(0);
    const crossed = { x: head.x + 40, y: head.y };
    const after = advanceArena({ ...base, berries: [crossed] }, right, 0.5);
    expect(after.growthPoints).toBe(1);
    expect(after.body[0].x).toBeLessThan(crossed.x);
  });

  test('a hazard wins an exact tie, while an earlier snack stops the sweep before the hazard', () => {
    const base = { ...startArena(), bugs: [] };
    const head = rivalPose(base.rivals[0], 0.05)[0];
    const near = place(base, head.x - 43, head.y);
    const tie = { x: head.x - tierRules[3].size.head + 6, y: head.y };
    const hazardFirst = advanceArena({ ...near, berries: [tie] }, right, 0.05);
    expect(hazardFirst.touching).toBe(true);
    expect(hazardFirst.growthPoints).toBe(0);
    const first = { x: tie.x - 2, y: tie.y };
    const foodFirst = advanceArena({ ...near, berries: [first] }, right, 0.05);
    expect(foodFirst.touching).toBe(false);
    expect(foodFirst.growthPoints).toBe(1);
    expect(foodFirst.body[0].x).toBeLessThan(head.x - pipSize(0).head - tierRules[3].size.head);
  });

  test('an unlock holds the previous relation until a real separation', () => {
    const base = { ...startArena(), berries: [], bugs: [], growthPoints: 6 };
    const little = base.rivals[3];
    const position = rivalPose(little, 0.05)[0];
    const close = place(base, position.x - 23, position.y);
    const fruit = { x: close.body[0].x, y: close.body[0].y };
    const before = { ...close, berries: [fruit] };
    const unlocked = advanceArena(before, still, 0.05);
    expect(unlocked.growthPoints).toBe(7);
    expect(rivalRelation(unlocked, little)).toBe('neutral');
    expect(advanceArena(unlocked, still, 0.05).rivals).toContainEqual(little);
    const separated = steer(unlocked, left, 7);
    expect(rivalRelation(separated, little)).toBe('edible');
  });

  test('growth widens the body and the reach while higher tiers stay bigger', () => {
    const small = pipSize(0);
    const grown = pipSize(4);
    expect(grown.body).toBeGreaterThan(small.body);
    expect(grown.spacing).toBeGreaterThan(small.spacing);
    expect(pipSize(12).head).toBeGreaterThan(grown.head);
    expect(pipSize(6).head).toBeLessThan(tierRules[3].size.head);

    const base = { ...startArena(), berries: [], rivals: [] };
    const head = base.body[0];
    const loose: Arena = { ...base, growthPoints: 4, body: [head, { x: head.x - 40, y: head.y }] };
    const linked = advanceArena(loose, still, 0.05);
    expect(linked.body[0].x - linked.body[1].x).toBeCloseTo(grown.spacing);

    const berry = { x: head.x + 23, y: head.y };
    expect(advanceArena({ ...base, berries: [berry] }, still, 0.05).growthPoints).toBe(0);
    expect(advanceArena({ ...base, growthPoints: 4, berries: [berry] }, still, 0.05).growthPoints).toBe(5);

    const rivals = [startArena().rivals[0]];
    const rival = rivalPose(rivals[0], 0.05)[0];
    const approaching = place({ ...base, rivals }, rival.x - 49, rival.y);
    expect(advanceArena(approaching, right, 0.05).touching).toBe(false);
    expect(advanceArena({ ...approaching, growthPoints: 4 }, right, 0.05).touching).toBe(true);
  });

  test('a berry collected against a wall gives the new head room immediately', () => {
    const radius = pipSize(0).head;
    const state = place({ ...startArena(), berries: [{ x: radius + 1, y: 550 }], rivals: [] }, radius + 1, 550);
    const after = advanceArena(state, left, 0.05);
    expect(after.growthPoints).toBe(1);
    expect(after.body[0].x).toBe(pipSize(1).head);
    expect(after.body).toHaveLength(state.body.length + 1);
  });

  test('steering into the arena edge keeps Pip visible and leaves length intact', () => {
    const radius = pipSize(0).head;
    const base = place(startArena(), radius + 2, 550);
    const after = advanceArena(base, left, 0.05);
    expect(after.body[0].x).toBe(radius);
    expect(after.tuckedFor).toBe(0);
    expect(visibleBody(after)).toHaveLength(base.body.length);
    expect(advanceArena(after, right, 0.05).body[0].x).toBeGreaterThan(radius);
  });
});
