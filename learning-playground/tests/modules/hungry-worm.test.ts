import { describe, expect, test } from 'vitest';
import { advanceArena, canEatFood, pipSize, rivalPose, rivalRelation, rivalTier, startArena, startRival, tierFor, tierRules, visibleBody } from '../../src/modules/hungry-worm/worm-model';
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

  test('Large and Giant unlock distinct higher prey bands', () => {
    expect([11, 12, 18, 19, 40].map(tierFor)).toEqual([3, 4, 4, 5, 5]);
    expect(tierRules[4].prey).toEqual([1, 2]);
    expect(tierRules[5].prey).toEqual([1, 2, 3, 4]);
  });

  test('the exact first two milestones open the right prey', () => {
    expect([0, 3, 4, 6, 7, 11].map(tierFor)).toEqual([1, 1, 2, 2, 3, 3]);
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
    expect(ate.bugs).not.toContainEqual(bug);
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
    const nudgedRival = bounced.rivals.find(rival => rival.id === little.id)!;
    expect(nudgedRival.growthPoints).toBe(little.growthPoints);
    expect(rivalPose(nudgedRival, 0.05)[0].x).toBeGreaterThan(position.x);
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
    expect(ate.rivals.find(rival => rival.id === little.id)?.bodyState.kind).toBe('stopped');
    expect(ate.rivals).toContainEqual(big);
    expect(ate.growthPoints).toBe(8);
    expect(ate.touching).toBe(false);
    expect(advanceArena(ate, right, 0.05).growthPoints).toBe(8);

    const danger = advanceArena(place({ ...base, berries: [], bugs: [] }, 970, 525), right, 0.05);
    expect(danger.touching).toBe(true);
    expect(danger.rivals).toContainEqual(big);
    expect(danger.growthPoints).toBe(base.growthPoints);
  });

  test('a head bite leaves the rest of an edible worm at its contact pose', () => {
    const base = startArena();
    const rival = base.rivals[3];
    const pose = rivalPose(rival, 0.05);
    const before = place({ ...base, growthPoints: 7, rivals: [rival], berries: [], bugs: [] },
      pose[0].x - 38, pose[0].y);
    const after = advanceArena(before, right, 0.05);
    expect(after.growthPoints).toBe(8);
    expect(after.rivals.find(candidate => candidate.id === rival.id)).toBeDefined();
    expect(rivalPose(after.rivals[0], after.clock + 5)).toEqual(pose.slice(1));
  });

  test('tail bites shorten a moving rival one piece at a time and leave steering active', () => {
    const base = startArena();
    const rival = base.rivals[3];
    const pose = rivalPose(rival, 0.05);
    const tail = pose[pose.length - 1];
    const before = place({ ...base, growthPoints: 7, rivals: [rival], berries: [], bugs: [] },
      tail.x + 40, tail.y);
    const after = advanceArena(before, left, 0.05);
    expect(after.bite).toMatchObject({ kind: 'tail', id: rival.id, point: tail });
    expect(after.growthPoints).toBe(8);
    expect(after.body[0].x).toBeCloseTo(before.body[0].x - 168.3 * 0.05);
    expect(rivalPose(after.rivals[0], after.clock)).toEqual(pose.slice(0, -1));
    const laterPose = rivalPose(after.rivals[0], after.clock + 0.1);
    expect(laterPose[0]).not.toEqual(pose[0]);
    expect(laterPose).toHaveLength(pose.length - 1);
    const nextTail = laterPose[laterPose.length - 1];
    const held = advanceArena(place(after, nextTail.x, nextTail.y), still, 0.1);
    expect(held.growthPoints).toBe(8);
    expect(rivalPose(held.rivals[0], held.clock)).toHaveLength(pose.length - 1);
    const next = advanceArena(place(held, nextTail.x, nextTail.y), still, 0.1);
    expect(next.growthPoints).toBe(9);
    expect(next.bite?.kind).toBe('tail');
    expect(rivalPose(next.rivals[0], next.clock)).toHaveLength(pose.length - 2);

    const lastTail = rivalPose(next.rivals[0], next.clock + 0.2)[1];
    const headOnly = advanceArena(place(next, lastTail.x, lastTail.y), still, 0.2);
    expect(headOnly.bite?.kind).toBe('tail');
    expect(rivalPose(headOnly.rivals[0], headOnly.clock)).toHaveLength(1);
    const lastHead = rivalPose(headOnly.rivals[0], headOnly.clock + 0.2)[0];
    const finished = advanceArena(place(headOnly, lastHead.x, lastHead.y), still, 0.2);
    expect(finished.growthPoints).toBe(11);
    expect(finished.rivals.some(candidate => candidate.id === rival.id)).toBe(false);
  });

  test('a tail bite keeps a grown rival edible until Pip actually separates', () => {
    const rival = startRival('growing-tail', 1, { x: 900, y: 900 }, 0, 3);
    const pose = rivalPose(rival, 0.05);
    const tail = pose[pose.length - 1];
    const base = { ...startArena(), growthPoints: 7, rivals: [rival], berries: [], bugs: [] };
    const first = advanceArena(place(base, tail.x + 20, tail.y), left, 0.05);
    expect(first.bite?.kind).toBe('tail');
    const berry = rivalPose(first.rivals[0], 0.1)[0];
    const grown = advanceArena({ ...first, berries: [berry] }, still, 0.05);
    expect(rivalTier(grown.rivals[0])).toBe(2);
    expect(rivalRelation(grown, grown.rivals[0])).toBe('edible');
    const grownPose = rivalPose(grown.rivals[0], 0.25);
    const grownTail = grownPose[grownPose.length - 1];
    const second = advanceArena(place(grown, grownTail.x + 10, grownTail.y), still, 0.15);
    expect(second.bite?.kind).toBe('tail');
    expect(rivalRelation(second, second.rivals[0])).toBe('edible');
    const apart = advanceArena(place(second, 600, 600), still, 0.05);
    expect(rivalRelation(apart, apart.rivals[0])).toBe('neutral');
  });

  test('overlap with only the removed tail does not hold a relation', () => {
    const rival = startRival('tail-end', 2, { x: 900, y: 900 }, 0);
    const pose = rivalPose(rival, 0.05);
    const tail = pose[pose.length - 1];
    const base = { ...startArena(), growthPoints: 7, rivals: [rival], berries: [], bugs: [],
      contacts: [{ id: rival.id, relation: 'edible' as const }] };
    const after = advanceArena(place(base, tail.x + 36, tail.y), still, 0.05);
    expect(after.bite?.kind).toBe('tail');
    expect(rivalRelation(after, after.rivals[0])).toBe('neutral');
  });

  test('Pip can pass through an edible swimmer’s middle without biting either end', () => {
    const base = startArena();
    const rival = base.rivals[0];
    const middle = rivalPose(rival, 0.05)[5];
    const state = place({ ...base, growthPoints: 19, rivals: [rival], berries: [], bugs: [] },
      middle.x, middle.y - 35);
    const after = advanceArena(state, { x: 0, y: 1 }, 0.05);
    expect(after.body[0].y).toBeGreaterThan(state.body[0].y);
    expect(after.bite).toBeUndefined();
    expect(after.growthPoints).toBe(19);
    expect(after.rivals[0]).toEqual(rival);
  });

  test('stopped pieces stay where they were bitten and stop consuming food', () => {
    const base = startArena();
    const rival = base.rivals[3];
    const pose = rivalPose(rival, 0.05);
    const before = place({ ...base, growthPoints: 7, rivals: [rival], berries: [], bugs: [] },
      pose[0].x - 38, pose[0].y);
    const stopped = advanceArena(before, right, 0.05);
    const strawberry = pose[1];
    const after = advanceArena(place({ ...stopped, berries: [strawberry] }, 50, 60), still, 0.25);
    expect(after.berries).toEqual([strawberry]);
    expect(rivalPose(after.rivals[0], after.clock)).toEqual(pose.slice(1));
    const lastPiece = pose[pose.length - 1];
    const snacked = advanceArena(place({ ...after, berries: [] }, lastPiece.x, lastPiece.y), still, 0.05);
    expect(snacked.bite).toMatchObject({ kind: 'piece', id: rival.id, point: lastPiece });
    expect(snacked.growthPoints).toBe(9);
    expect(rivalPose(snacked.rivals[0], snacked.clock)).toEqual(pose.slice(1, -1));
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
    expect(after.rivals).toEqual(close.rivals);
    expect(after.growthPoints).toBe(0);
    expect(after.tuckedFor).toBe(0);
  });

  test('Pip does not gain the berry a rival picked up during a bonk', () => {
    const base = startArena();
    const rival = rivalPose(base.rivals[0], 0.05)[0];
    const headX = rival.x - 42;
    const close = place({ ...base, berries: [{ x: rival.x - 18, y: rival.y }] }, headX, rival.y);
    const after = advanceArena(close, right, 0.05);
    expect(after.touching).toBe(true);
    expect(after.berries).not.toContainEqual(close.berries[0]);
    expect(after.rivals[0].growthPoints).toBe(close.rivals[0].growthPoints + 1);
    expect(after.growthPoints).toBe(0);
  });

  test('one berry has one owner when Pip and a rival reach it together', () => {
    const base = startArena();
    const rival = base.rivals[0];
    const point = rivalPose(rival, 0)[0];
    const close = place({ ...base, rivals: [rival], berries: [point], bugs: [] }, point.x, point.y);
    const after = advanceArena(close, still, 0.05);
    expect(after.growthPoints).toBe(1);
    expect(after.rivals[0].growthPoints).toBe(rival.growthPoints);
    expect(after.berries).not.toContainEqual(point);
  });

  test('a rival grows from shared food and its cue changes after stepping clear', () => {
    const base = startArena();
    const rival = { ...base.rivals[3], growthPoints: 3 };
    const position = rivalPose(rival, 0)[0];
    const close = place({ ...base, rivals: [rival], berries: [position], bugs: [] }, position.x - 24, position.y);
    const after = advanceArena(close, still, 0.05);
    const grown = after.rivals[0];
    expect(after.growthPoints).toBe(0);
    expect(rivalTier(grown)).toBe(2);
    expect(rivalPose(grown, after.clock).length).toBeGreaterThan(rivalPose(rival, after.clock).length);
    expect(rivalRelation(after, grown)).toBe('peer');
    const clear = steer(after, left, 9);
    expect(rivalRelation(clear, clear.rivals[0])).toBe('hazard');
  });

  test('food waits for an offscreen place and replenishes as that space opens', () => {
    const base = startArena();
    const point = base.body[0];
    const visible = { left: 0, top: 0, right: 1680, bottom: 1100 };
    const waiting = advanceArena({ ...base, rivals: [], bugs: [], berries: [point] }, still, 0.05, visible);
    expect(waiting.berries).toEqual([]);
    expect(waiting.refill.waiting.berry).toBe(1);
    const smaller = { left: 280, top: 140, right: 1200, bottom: 910 };
    const after = advanceArena(waiting, still, 0.05, smaller);
    expect(after.berries).toHaveLength(1);
    const berry = after.berries[0];
    expect(berry.x < smaller.left || berry.x > smaller.right || berry.y < smaller.top || berry.y > smaller.bottom).toBe(true);
    expect(after.refill.waiting.berry).toBe(0);
  });

  test.each(['berry', 'bug', 'rival'] as const)('refills skip a spawn site occupied by a %s', kind => {
    const base = startArena();
    const site = { x: 58, y: 61 };
    const view = { left: 680, right: 800, top: 460, bottom: 580 };
    const arena = {
      ...base,
      berries: kind === 'berry' ? [site] : [],
      bugs: kind === 'bug' ? [site] : [],
      rivals: kind === 'rival' ? [startRival('occupant', 1, site, Math.PI / 2)] : [],
      refill: { waiting: { berry: 1, bug: 0, rival: 0 }, serial: 0 },
    };
    const after = advanceArena(arena, still, 0, view);
    expect(after.berries.at(-1)).toEqual({ x: 136, y: 61 });
  });

  test('offscreen refills keep the opening trail clear', () => {
    const base = startArena();
    const view = { left: 20, right: 240, top: 20, bottom: 240 };
    const after = advanceArena({
      ...base, berries: [], bugs: [], rivals: [],
      refill: { waiting: { berry: 1, bug: 0, rival: 0 }, serial: 135 },
    }, still, 0, view);
    expect(after.berries).toEqual([{ x: 994, y: 547 }]);
  });

  test('a new rival replaces prey offscreen with a different identity', () => {
    const base = startArena();
    const rival = base.rivals[3];
    const point = rivalPose(rival, 0)[0];
    const ready = place({ ...base, growthPoints: 7, rivals: [rival], berries: [], bugs: [] }, point.x, point.y);
    const view = { left: 280, top: 140, right: 1340, bottom: 920 };
    let after = advanceArena(ready, still, 0.05, view);
    expect(after.rivals[0].id).toBe(rival.id);
    const pieces = rivalPose(after.rivals[0], after.clock);
    pieces.forEach((piece, index) => {
      expect(after.rivals[0].id).toBe(rival.id);
      after = advanceArena(place(after, piece.x, piece.y), still, 0.2, view);
      expect(after.growthPoints).toBe(9 + index);
    });
    expect(after.rivals).toHaveLength(1);
    const newcomer = after.rivals[0];
    expect(newcomer.id).not.toBe(rival.id);
    expect(rivalPose(newcomer, after.clock).every(p => p.x < view.left || p.x > view.right || p.y < view.top || p.y > view.bottom)).toBe(true);
  });

  test('Giant peers head-on bounce without losing either worm’s growth', () => {
    const base = startArena();
    const rival = { ...base.rivals[8], origin: { x: 900, y: 420 }, phase: 0 };
    const pos = rivalPose(rival, 0.05)[0];
    const near = place({ ...base, growthPoints: 24, rivals: [rival], berries: [], bugs: [] },
      pos.x - pipSize(24).head - tierRules[5].size.head - 4, pos.y);
    const after = advanceArena(near, right, 0.05);
    expect(after.body[0].x).toBeLessThan(near.body[0].x);
    expect(rivalPose(after.rivals[0], after.clock)[0].x).toBeGreaterThan(pos.x);
    expect(after.growthPoints).toBe(24);
    expect(after.rivals[0].growthPoints).toBe(rival.growthPoints);
    expect(after.tuckedFor).toBe(0);
  });

  test('contact from the side does not make equal-tier heads bounce', () => {
    const base = startArena();
    const rival = base.rivals[8];
    const head = rivalPose(rival, 0.05)[0];
    const near = place({ ...base, growthPoints: 24, rivals: [rival], berries: [], bugs: [] },
      head.x, head.y - 80);
    const after = advanceArena(near, { x: 0, y: 1 }, 0.05);
    expect(after.body[0].y).toBeGreaterThan(near.body[0].y);
    expect(after.rivals[0].recoil).toEqual(rival.recoil);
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

  test.each([
    { name: 'hazard', tier: 4, x: 1060 },
    { name: 'peer', tier: 3, x: 1053 },
    { name: 'neutral nudge', tier: 2, x: 1048 },
    { name: 'peer before a farther hazard', tier: 3, x: 1053 },
  ] as const)('a bite keeps the reward and still respects a later $name', ({ name, tier, x }) => {
    const head = { x: 1000, y: 1000 };
    const piece = { x: 1020, y: head.y };
    const prey = { ...startRival('piece', 1, piece, 0),
      bodyState: { kind: 'stopped', pieces: [piece] } as const };
    const obstacle = startRival('obstacle', tier, { x, y: head.y }, -0.05 * 0.78);
    const rivals = [prey, obstacle];
    if (name === 'peer before a farther hazard') {
      rivals.push(startRival('farther-hazard', 4, { x: 1061, y: head.y }, -0.05 * 0.78));
    }
    const before = place({ ...startArena(), growthPoints: 7, rivals, berries: [], bugs: [] }, head.x, head.y);
    const after = advanceArena(before, right, 0.05);
    expect(after.bite).toMatchObject({ id: prey.id, kind: 'piece' });
    expect(after.growthPoints).toBe(8);
    expect(after.rivals.some(rival => rival.id === prey.id)).toBe(false);
    expect(after.touching).toBe(name === 'hazard');
    expect(after.body[0].x).toBe(name === 'hazard' ? 1000 : 996);
    expect(after.rivals.find(rival => rival.id === obstacle.id)?.recoil.x).toBe(tier === 3 ? 9 : 0);
    const recoiled = after.rivals.filter(rival => rival.recoil.x !== 0 || rival.recoil.y !== 0);
    expect(recoiled.map(rival => rival.id)).toEqual(tier === 3 ? [obstacle.id] : []);
  });

  test('a hazard tied with a worm piece wins before the bite', () => {
    const piece = { x: 1039, y: 1000 };
    const prey = { ...startRival('piece', 1, piece, 0),
      bodyState: { kind: 'stopped', pieces: [piece] } as const };
    const hazard = startRival('hazard', 4, { x: 1060, y: 1000 }, -0.05 * 0.78);
    const before = place({ ...startArena(), growthPoints: 7, rivals: [prey, hazard], berries: [], bugs: [] },
      1000, 1000);
    const after = advanceArena(before, right, 0.05);
    expect(after.touching).toBe(true);
    expect(after.bite).toBeUndefined();
    expect(after.growthPoints).toBe(7);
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

  test('a berry at the former seam still grows the player at its world position', () => {
    const state = place({ ...startArena(), berries: [{ x: 0, y: 550 }], rivals: [] }, 0, 550);
    const after = advanceArena(state, left, 0.05);
    expect(after.growthPoints).toBe(1);
    expect(after.body[0].x).toBe(0);
    expect(after.body).toHaveLength(state.body.length + 1);
  });

  test.each([
    [{ x: 1, y: 550 }, left, 'x', -1],
    [{ x: 1679, y: 550 }, right, 'x', 1],
    [{ x: 840, y: 1 }, { x: 0, y: -1 }, 'y', -1],
    [{ x: 840, y: 1099 }, { x: 0, y: 1 }, 'y', 1],
  ] as const)('Pip crosses each former edge without losing growth', (position, direction, axis, sign) => {
    const base = place({ ...startArena(), growthPoints: 19, berries: [], bugs: [], rivals: [] }, position.x, position.y);
    const after = advanceArena(base, direction, 0.05);
    expect(after.body[0][axis]).toBeCloseTo(position[axis] + sign * 168.3 * 0.05);
    expect(after.growthPoints).toBe(base.growthPoints);
    expect(after.tuckedFor).toBe(0);
  });
});
