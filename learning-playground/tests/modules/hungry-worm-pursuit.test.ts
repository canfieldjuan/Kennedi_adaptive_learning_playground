import { expect, test } from 'vitest';
import { advanceMeadow, loadMeadowView, startMeadow } from '../../src/modules/hungry-worm/worm-meadow';
import { advanceArena, pipSize, rivalPose, startArena, startRival, tierRules } from '../../src/modules/hungry-worm/worm-model';
import type { Arena, Point } from '../../src/modules/hungry-worm/worm-model';

const right = { x: 1, y: 0 };
const left = { x: -1, y: 0 };
const still = { x: 0, y: 0 };
const view = { left: 600, right: 1400, top: 600, bottom: 1400 };

function scenario(): Arena {
  return {
    ...startArena(),
    body: [{ x: 1000, y: 1000 }, { x: 990, y: 1000 }],
    berries: [], bugs: [],
    rivals: [startRival('large', 4, { x: 1130, y: 1000 }, 0)],
  };
}

function step(arena: Arena, input: Point = right): Arena {
  return advanceArena(arena, input, 0.05, view);
}

test('a visible larger swimmer warns before leaving its usual patrol', () => {
  const before = scenario();
  const warned = step(before);
  expect(warned.pursuit).toMatchObject({ phase: 'warning', rivalId: 'large' });
  expect(rivalPose(warned.rivals[0], warned.clock)).toEqual(rivalPose(before.rivals[0], warned.clock));
  expect(warned.touching).toBe(false);
});

test.each([
  ['idle Pip', startRival('large', 4, { x: 1130, y: 1000 }, 0), 0, still, view],
  ['a Medium rival', startRival('medium', 3, { x: 1130, y: 1000 }, 0), 0, right, view],
  ['an equal rival', startRival('large', 4, { x: 1130, y: 1000 }, 0), 12, right, view],
  ['a smaller rival', startRival('large', 4, { x: 1130, y: 1000 }, 0), 19, right, view],
  ['a rival just outside cue clearance', startRival('large', 4, { x: 1130, y: 1000 }, 0), 0, right, { ...view, right: 1170 }],
  ['a rival already too close to warn', startRival('large', 4, { x: 1060, y: 1000 }, 0), 0, right, view],
  ['a distant rival', startRival('large', 4, { x: 1240, y: 1000 }, 0), 0, right, view],
] as const)('%s does not start a pursuit', (_name, rival, growthPoints, input, bounds) => {
  const before = { ...scenario(), rivals: [rival], growthPoints };
  expect(advanceArena(before, input, 0.05, bounds).pursuit.phase).toBe('resting');
});

function startChase(before = scenario()): Arena {
  let state = step(before);
  for (let i = 0; i < 13; i++) {
    expect(state.pursuit.phase).toBe('warning');
    state = step(state, still);
  }
  expect(state.pursuit.phase).toBe('chasing');
  return state;
}

test.each([false, true])('the closest rival chases alone and slower than Pip when reversed is %s', reverse => {
  const before = scenario();
  const other = startRival('giant', 5, { x: 1145, y: 1000 }, 0);
  const rivals = [...before.rivals, other];
  if (reverse) rivals.reverse();
  const chasing = startChase({ ...before, rivals });
  expect(chasing.pursuit).toMatchObject({ phase: 'chasing', rivalId: 'large' });
  const chaser = chasing.rivals.find(rival => rival.id === 'large')!;
  const head = rivalPose(chaser, chasing.clock)[0];
  const after = step(chasing, still);
  const approached = rivalPose(after.rivals.find(rival => rival.id === 'large')!, after.clock)[0];
  const playerStep = step({ ...scenario(), rivals: [] }).body[0].x - before.body[0].x;
  expect(approached.x).toBeLessThan(head.x);
  expect(Math.hypot(approached.x - head.x, approached.y - head.y)).toBeLessThan(playerStep);
  expect(after.rivals.find(rival => rival.id === 'giant')?.pursuitOffset).toBeUndefined();
});

test('Pip can gain enough distance to end a chase early, followed by a quiet interval', () => {
  let state = startChase();
  const deadline = state.pursuit.until;
  while (state.pursuit.phase === 'chasing' && state.clock < deadline) state = step(state, left);
  expect(state.pursuit.phase).toBe('resting');
  expect(state.clock).toBeLessThan(deadline);
  expect(state.touching).toBe(false);
  const nearAgain = { ...state, body: scenario().body };
  expect(step(nearAgain).pursuit).toEqual(state.pursuit);
  const next = step({ ...nearAgain, clock: state.pursuit.until + 0.01 });
  expect(next.pursuit.phase).toBe('warning');
});

test('a chase expires even when Pip remains nearby and the rival eases back to patrol', () => {
  let state = startChase();
  const deadline = state.pursuit.until;
  while (state.clock < deadline) state = step(state, still);
  expect(state.pursuit.phase).toBe('resting');
  const before = state.rivals[0].pursuitOffset!;
  const after = step(state, still).rivals[0].pursuitOffset!;
  expect(Math.hypot(after.x, after.y)).toBeLessThan(Math.hypot(before.x, before.y));
});

test('a moving pursuer can bonk Pip, then rests while she recovers with her snacks', () => {
  const before = scenario();
  const rival = startRival('large', 4, { x: 1053, y: 1000 }, 0);
  const chased = { ...before, rivals: [rival], growthPoints: 4,
    pursuit: { phase: 'chasing', rivalId: rival.id, until: 1 } as const };
  const bumped = step(chased, still);
  expect(bumped.touching).toBe(true);
  expect(bumped.tuckedFor).toBeGreaterThan(0);
  expect(bumped.growthPoints).toBe(4);
  expect(bumped.pursuit.phase).toBe('resting');
  let escaped = bumped;
  for (let i = 0; i < 18; i++) escaped = step(escaped, left);
  expect(escaped.body[0].x).toBeLessThan(bumped.body[0].x);
  expect(escaped.tuckedFor).toBe(0);
  expect(escaped.growthPoints).toBe(4);
});

test('growing to the pursuer’s tier ends the encounter', () => {
  const chased = startChase();
  const grown = step({ ...chased, growthPoints: 12,
    contacts: [{ id: 'large', relation: 'hazard' }] }, still);
  expect(grown.pursuit.phase).toBe('resting');
});

test('leaving a pursuer’s loaded area ends the chase and returning does not resume it', () => {
  const meadow = startMeadow();
  const west = meadow.arena.rivals.find(rival => rival.id === 'west-large')!;
  const active = {
    ...meadow,
    arena: { ...meadow.arena,
      pursuit: { phase: 'chasing', rivalId: west.id, until: 1 } as const },
  };
  const farView = { left: -4200, right: -3800, top: -4200, bottom: -3800 };
  const away = advanceMeadow(active, still, 0.05, farView);
  expect(away.arena.rivals.some(rival => rival.id === west.id)).toBe(false);
  expect(away.arena.pursuit.phase).toBe('resting');
  const returned = advanceMeadow(away, left, 0.05, { left: 420, right: 1100, top: 210, bottom: 840 });
  expect(returned.arena.rivals).toContainEqual(west);
  expect(returned.arena.pursuit).toEqual(away.arena.pursuit);
});

test('a rival still held as a peer cannot start a warning even after it grows', () => {
  const rival = startRival('growing-peer', 5, { x: 1130, y: 1000 }, 0);
  const state = { ...scenario(), rivals: [rival], growthPoints: 12,
    contacts: [{ id: rival.id, relation: 'peer' as const }] };
  expect(step(state).pursuit.phase).toBe('resting');
});

test('Pip cannot receive a new warning during normal bonk recovery', () => {
  const base = scenario();
  expect(step({ ...base, tuckedFor: 0.4 }).pursuit).toEqual(base.pursuit);
});

test('a passive bonk leaves the pursuit schedule alone', () => {
  const base = scenario();
  const passive = { ...base, rivals: [startRival('medium', 3, { x: 1040, y: 1000 }, 0)] };
  const after = step(passive);
  expect(after.touching).toBe(true);
  expect(after.pursuit).toEqual(base.pursuit);
});

test('a chase head stops at the boundary of its excursion', () => {
  const base = scenario();
  const rival = { ...base.rivals[0], pursuitOffset: { x: -159, y: 0 } };
  const after = step({ ...base, body: [{ x: 860, y: 1000 }], rivals: [rival],
    pursuit: { phase: 'chasing', rivalId: rival.id, until: 1 } }, still);
  const offset = after.rivals[0].pursuitOffset!;
  expect(Math.hypot(offset.x, offset.y)).toBeCloseTo(160);
});

test('a chasing head uses a finite pose when resuming at the same position as Pip', () => {
  const base = scenario();
  const rival = base.rivals[0];
  const head = rivalPose(rival, base.clock)[0];
  const after = advanceArena({ ...base, body: [head],
    pursuit: { phase: 'chasing', rivalId: rival.id, until: 1 } }, still, 0, view);
  expect(rivalPose(after.rivals[0], after.clock)[0]).toEqual(head);
});

test('a chasing body does not initiate a bonk against an idle Pip', () => {
  const base = scenario();
  const rival = startRival('large', 4, { x: 900, y: 1000 }, 0);
  const after = step({ ...base, rivals: [rival],
    pursuit: { phase: 'chasing', rivalId: rival.id, until: 1 } }, still);
  expect(after.pursuit.phase).toBe('chasing');
  expect(after.touching).toBe(false);
});

test('a tile remains active if a rival could reach the view during a pursuit', () => {
  const meadow = startMeadow();
  const nearView = { left: 2340, right: 2640, top: 400, bottom: 700 };
  const farView = { ...nearView, left: 2480, right: 2780 };
  const near = loadMeadowView(meadow, nearView);
  expect(near.tiles).toContainEqual({ column: 0, row: 0 });
  expect(loadMeadowView(near, farView).tiles).not.toContainEqual({ column: 0, row: 0 });
});

test('the existing peer recoil still fades during non-pursuit movement', () => {
  const base = scenario();
  const rival = { ...base.rivals[0], recoil: { x: 0.5, y: 0 } };
  const after = step({ ...base, rivals: [rival] }, still);
  expect(after.rivals[0].recoil.x).toBeLessThan(0.5);
  expect(after.rivals[0].recoil.x).toBeGreaterThan(0);
});

test('a non-pursuing head cannot initiate a bonk against idle Pip', () => {
  const rival = startRival('large', 4, { x: 1047, y: 1000 }, Math.PI);
  const before = rivalPose(rival, 0)[0];
  const after = rivalPose(rival, 0.05)[0];
  const head = { x: 1000, y: before.y };
  const clearance = pipSize(0).head + tierRules[4].size.head;
  expect(Math.hypot(head.x - before.x, head.y - before.y)).toBeGreaterThan(clearance);
  expect(Math.hypot(head.x - after.x, head.y - after.y)).toBeLessThan(clearance);
  const played = step({ ...scenario(), body: [head], rivals: [rival] }, still);
  expect(played.touching).toBe(false);
});

test('a chasing head stops at Pip’s position instead of overshooting it', () => {
  const base = scenario();
  const rival = base.rivals[0];
  const target = { x: 1129, y: 1000 };
  const after = step({ ...base, body: [target],
    pursuit: { phase: 'chasing', rivalId: rival.id, until: 1 } }, still);
  expect(rivalPose(after.rivals[0], after.clock)[0]).toEqual(target);
});
