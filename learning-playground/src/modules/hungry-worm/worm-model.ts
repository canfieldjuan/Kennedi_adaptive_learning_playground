import { pointInView, starterTile, tileOrigin } from './meadow-geometry';
import type { MeadowTile, MeadowView, Point } from './meadow-geometry';
import { biteBoss, bossPose, bossSize, spawnBoss, startRound } from './worm-round';
import type { Round } from './worm-round';
export type { Point } from './meadow-geometry';
type Body = readonly [Point, ...Point[]];
export type Tier = 1 | 2 | 3 | 4 | 5;
export type Relation = 'edible' | 'hazard' | 'peer' | 'neutral';
type Food = 'berry' | 'bug';
export type Rival = {
  id: string;
  growthPoints: number;
  origin: Point;
  phase: number;
  patrolScale: number;
  recoil: Point;
  pursuitOffset?: Point;
  bodyState: { kind: 'swimming'; missingTail: number } | { kind: 'stopped'; pieces: Body };
};
type Resource = Food | 'rival';
type Refill = { waiting: Record<Resource, number>; serial: number };

type Contact = { id: string; relation: Relation };
type Pursuit =
  | { phase: 'resting'; until: number }
  | { phase: 'warning' | 'chasing'; rivalId: string; until: number };
type BiteKind = 'tail' | 'head' | 'piece' | 'boss';
type Bite = { kind: BiteKind; id: string; point: Point; at: number };

interface TierRule {
  growth: number;
  name: string;
  cue: string;
  food: readonly Food[];
  prey: readonly Tier[];
  size: { head: number; body: number };
  segments: number;
}

export const tierRules: Record<Tier, TierRule> = {
  1: { growth: 0, name: 'Tiny', cue: 'Fruit first.', food: ['berry'], prey: [], size: { head: 15, body: 10 }, segments: 3 },
  2: { growth: 4, name: 'Small', cue: 'Bugs are snacks now.', food: ['berry', 'bug'], prey: [], size: { head: 19, body: 13 }, segments: 6 },
  3: { growth: 7, name: 'Medium', cue: 'Tiny worms are snacks now.', food: ['berry', 'bug'], prey: [1], size: { head: 24, body: 15 }, segments: 11 },
  4: { growth: 12, name: 'Large', cue: 'Small worms are snacks now, too.', food: ['berry', 'bug'], prey: [1, 2], size: { head: 31, body: 20 }, segments: 15 },
  5: { growth: 19, name: 'Giant', cue: 'You’re a Giant! Keep exploring.', food: ['berry', 'bug'], prey: [1, 2, 3, 4], size: { head: 40, body: 27 }, segments: 19 },
};

export const foodRadius: Record<Food, number> = { berry: 6, bug: 11 };
export const recoverySeconds = 0.8;
export const biteSeconds = 0.18;
const pipSpeed = 168.3;
const pursuitRules = {
  warningSeconds: 0.65,
  chaseSeconds: 0.9,
  restSeconds: 9,
  noticeDistance: 165,
  escapeDistance: 195,
  speed: 76,
};
export const pursuitReach = 160;
const start = { x: 740, y: 520 };
const meadowBerries = 85;
const refillKinds = ['berry', 'bug', 'rival'] as const;
const spawnSites = Array.from({ length: 21 * 13 }, (_, index) => ({
  x: 58 + index % 21 * 78,
  y: 61 + Math.floor(index / 21) * 81,
}));

export function tierFor(growthPoints: number): Tier {
  for (const tier of [5, 4, 3, 2] as const) {
    if (growthPoints >= tierRules[tier].growth) return tier;
  }
  return 1;
}

export function canEatFood(tier: Tier, food: Food): boolean {
  return tierRules[tier].food.includes(food);
}

export function pipSize(growthPoints: number) {
  const rule = tierRules[tierFor(growthPoints)];
  const withinTier = growthPoints - rule.growth;
  const head = rule.size.head + 6 * withinTier / (withinTier + 4);
  return { head, body: head * 0.8, spacing: head * 13 / 15 };
}

export interface Arena {
  body: Body;
  heading: Point;
  berries: readonly Point[];
  bugs: readonly Point[];
  rivals: readonly Rival[];
  contacts: readonly Contact[];
  refill: Refill;
  growthPoints: number;
  clock: number;
  touching: boolean;
  tuckedFor: number;
  bite?: Bite;
  pursuit: Pursuit;
  round: Round;
}

export function startArena(): Arena {
  const berries = Array.from({ length: meadowBerries }, (_, i) => berryAt(i)).filter(outsideStartTrail);
  const { spacing } = pipSize(0);
  return {
    body: [start, ...Array.from({ length: 5 }, (_, i) => ({ x: start.x - (i + 1) * spacing, y: start.y }))],
    heading: { x: 1, y: 0 },
    berries: [
      { x: 790, y: 520 }, { x: 840, y: 520 }, { x: 885, y: 520 }, { x: 930, y: 520 },
      ...[782, 831, 880, 929, 972].map(y => ({ x: 918, y })),
      ...[867, 817, 767, 717, 667, 617, 567, 517, 467].map(x => ({ x, y: 976 })),
      ...berries,
    ],
    bugs: [{ x: 919, y: 568 }, { x: 917, y: 617 }, { x: 921, y: 667 }],
    rivals: [
      startRival('1', 3, { x: 1010, y: 525 }, 0),
      startRival('2', 3, { x: 390, y: 300 }, 1.8),
      startRival('3', 3, { x: 575, y: 800 }, 3),
      startRival('4', 1, { x: 921, y: 731 }, 1.3),
      startRival('5', 1, { x: 610, y: 380 }, 2.4),
      startRival('6', 1, { x: 1170, y: 752 }, 5),
      startRival('7', 2, { x: 590, y: 581 }, 4.2, 2),
      startRival('8', 4, { x: 1270, y: 815 }, 3.4),
      startRival('9', 5, { x: 1215, y: 305 }, 5.1),
      startRival('west-large', 4, { x: 480, y: 370 }, 0.8),
    ],
    contacts: [],
    refill: { waiting: { berry: 0, bug: 0, rival: 0 }, serial: 10 },
    growthPoints: 0,
    clock: 0,
    touching: false,
    tuckedFor: 0,
    pursuit: { phase: 'resting', until: 0 },
    round: startRound(),
  };
}

function outsideStartTrail({ x, y }: Point) {
  // Keep the first fruit-to-bug route visibly separate from the scattered food.
  return x < 756 || x > 978 || y < 478 || y > 755;
}

function berryAt(sequence: number): Point {
  return { x: 46 + sequence * 197 % 1580, y: 46 + sequence * 311 % 1008 };
}

export function startRival(id: string, tier: Tier, origin: Point, phase: number, extraGrowth = 0): Rival {
  return {
    id, growthPoints: tierRules[tier].growth + extraGrowth, origin, phase,
    patrolScale: tierRules[tier].size.head / tierRules[3].size.head,
    recoil: { x: 0, y: 0 },
    bodyState: { kind: 'swimming', missingTail: 0 },
  };
}

export function rivalTier(rival: Rival): Tier {
  return tierFor(rival.growthPoints);
}

export function rivalRelation(arena: Arena, rival: Rival): Relation {
  if (rival.bodyState.kind === 'stopped') return 'edible';
  const held = arena.contacts.find(contact => contact.id === rival.id);
  if (held) return held.relation;
  const tier = tierFor(arena.growthPoints);
  const otherTier = rivalTier(rival);
  if (otherTier > tier) return 'hazard';
  if (otherTier === tier) return 'peer';
  return tierRules[tier].prey.includes(otherTier) ? 'edible' : 'neutral';
}

function patrolHead(rival: Rival, clock: number): Point {
  const angle = clock * 0.78 + rival.phase;
  return {
    x: rival.origin.x + Math.sin(angle) * 52 * rival.patrolScale + rival.recoil.x,
    y: rival.origin.y + Math.sin(angle * 1.4) * 32 * rival.patrolScale + rival.recoil.y,
  };
}

function rivalHead(rival: Rival, clock: number): Point {
  const head = patrolHead(rival, clock);
  const offset = rival.pursuitOffset;
  return offset ? { x: head.x + offset.x, y: head.y + offset.y } : head;
}

export function rivalPose(rival: Rival, clock: number): Body {
  if (rival.bodyState.kind === 'stopped') return rival.bodyState.pieces;
  const angle = clock * 0.78 + rival.phase;
  const rule = tierRules[rivalTier(rival)];
  const scale = rule.size.head / tierRules[3].size.head;
  const head = rivalHead(rival, clock);
  return [head, ...Array.from({ length: rule.segments - rival.bodyState.missingTail }, (_, i) => ({
    x: head.x + (i + 1) * 15 * scale,
    y: head.y + Math.sin(angle - (i + 1) * 0.52) * Math.min((i + 1) * 8, 33) * scale,
  }))];
}

export function visibleBody(arena: Arena): readonly Point[] {
  return arena.tuckedFor > 0 ? arena.body.slice(0, -1) : arena.body;
}

const distance = (from: Point, to: Point) => Math.hypot(from.x - to.x, from.y - to.y);

function restAfterPursuit(clock: number): Pursuit {
  return { phase: 'resting', until: clock + pursuitRules.restSeconds };
}

function advancePursuit(
  arena: Arena, clock: number, moving: boolean, view: MeadowView, playerRadius: number,
): Pursuit {
  const { pursuit } = arena;
  const head = arena.body[0];
  const playerTier = tierFor(arena.growthPoints);
  const eligible = (rival: Rival) => {
    const tier = rivalTier(rival);
    return tier >= 4 && tier > playerTier && rivalRelation(arena, rival) === 'hazard';
  };

  if (pursuit.phase !== 'resting') {
    const rival = arena.rivals.find(candidate => candidate.id === pursuit.rivalId);
    if (!rival || !eligible(rival) || distance(head, rivalHead(rival, arena.clock)) > pursuitRules.escapeDistance) {
      return restAfterPursuit(clock);
    }
    if (clock < pursuit.until) return pursuit;
    return pursuit.phase === 'warning'
      ? { phase: 'chasing', rivalId: rival.id, until: clock + pursuitRules.chaseSeconds }
      : restAfterPursuit(clock);
  }

  if (clock < pursuit.until || !moving || arena.tuckedFor > 0) return pursuit;
  let closest: Rival | undefined;
  let closestGap = pursuitRules.noticeDistance;
  for (const rival of arena.rivals) {
    if (!eligible(rival)) continue;
    const position = rivalHead(rival, arena.clock);
    const otherRadius = tierRules[rivalTier(rival)].size.head;
    const gap = distance(head, position);
    if (gap < playerRadius + otherRadius + 18 || gap > closestGap ||
        !pointInView(position, view, -(otherRadius + 25))) continue;
    closest = rival;
    closestGap = gap;
  }
  return closest
    ? { phase: 'warning', rivalId: closest.id, until: clock + pursuitRules.warningSeconds }
    : pursuit;
}

function advanceRival(rival: Rival, before: Point, target: Point, clock: number, dt: number, chasing: boolean): Rival {
  const { recoil, pursuitOffset } = rival;
  const decay = Math.exp(-5 * dt);
  const advancing = Math.hypot(recoil.x, recoil.y) > 0.1
    ? { ...rival, recoil: { x: recoil.x * decay, y: recoil.y * decay } }
    : rival;
  if (!chasing) {
    if (!pursuitOffset) return advancing;
    const ease = Math.exp(-1.45 * dt);
    return { ...advancing, pursuitOffset: { x: pursuitOffset.x * ease, y: pursuitOffset.y * ease } };
  }

  const remaining = distance(before, target);
  const step = remaining > 0 ? Math.min(1, pursuitRules.speed * dt / remaining) : 0;
  const patrol = patrolHead(advancing, clock);
  const x = before.x + (target.x - before.x) * step - patrol.x;
  const y = before.y + (target.y - before.y) * step - patrol.y;
  const cap = Math.max(1, Math.hypot(x, y) / pursuitReach);
  return { ...advancing, pursuitOffset: { x: x / cap, y: y / cap } };
}

// First fraction of the frame where the moving head enters a contact circle.
function entry(from: Point, to: Point, target: Point, radius: number, needsApproach: boolean): number | undefined {
  const offset = { x: from.x - target.x, y: from.y - target.y };
  const travel = { x: to.x - from.x, y: to.y - from.y };
  const gap = offset.x ** 2 + offset.y ** 2 - radius ** 2;
  const approach = offset.x * travel.x + offset.y * travel.y;
  if (gap <= 0) return !needsApproach || approach < 0 ? 0 : undefined;
  if (approach >= 0) return undefined;
  const lengthSquared = travel.x ** 2 + travel.y ** 2;
  const discriminant = approach ** 2 - lengthSquared * gap;
  if (discriminant < 0) return undefined;
  const fraction = (-approach - Math.sqrt(discriminant)) / lengthSquared;
  return fraction <= 1 ? fraction : undefined;
}

type FoodHit = { kind: Food; time: number; index: number };
type FoodSupply = Record<Food, readonly Point[]>;

function foodHits(foods: FoodSupply, tier: Tier, from: Point, to: Point, radius: number): FoodHit[] {
  const hits: FoodHit[] = [];
  for (const kind of tierRules[tier].food) {
    foods[kind].forEach((point, index) => {
      const time = entry(from, to, point, radius + foodRadius[kind], false);
      if (time !== undefined) hits.push({ kind, time, index });
    });
  }
  return hits;
}

function eatFood(foods: FoodSupply, hit: FoodHit): FoodSupply {
  return { ...foods, [hit.kind]: foods[hit.kind].filter((_, index) => index !== hit.index) };
}

function refillMeadow(
  foods: FoodSupply, rivals: readonly Rival[], refill: Refill, view: MeadowView, tiles: readonly MeadowTile[],
) {
  const waiting = { ...refill.waiting };
  let serial = refill.serial;
  const slots = tiles.length * spawnSites.length;
  for (const kind of refillKinds) {
    while (waiting[kind] > 0) {
      const margin = kind === 'rival' ? 82 : foodRadius[kind] + 16;
      let spawn: Point | undefined;
      for (let offset = 0; offset < slots; offset++) {
        const slot = (serial + offset) % slots;
        const tile = tiles[Math.floor(slot / spawnSites.length)];
        const site = spawnSites[slot % spawnSites.length];
        if (tile.column === 0 && tile.row === 0 && !outsideStartTrail(site)) continue;
        const origin = tileOrigin(tile);
        const point = { x: origin.x + site.x, y: origin.y + site.y };
        if (pointInView(point, view, margin) ||
          foods.berry.some(food => distance(point, food) < 20) ||
          foods.bug.some(food => distance(point, food) < 20) ||
          rivals.some(rival => distance(point, rival.origin) < margin)) continue;
        spawn = point;
        serial += offset + 1;
        break;
      }
      if (!spawn) break;
      if (kind === 'rival') {
        rivals = [...rivals, startRival(`spawn:${serial}`, 1, spawn, serial)];
      } else {
        foods = { ...foods, [kind]: [...foods[kind], spawn] };
      }
      waiting[kind]--;
    }
  }
  return { foods, rivals, refill: { waiting, serial } };
}

type Hit =
  | FoodHit
  | WormHit
  | { kind: 'boss-bite'; time: number; point: Point }
  | { kind: 'peer'; time: number; id: string }
  | { kind: 'hazard' | 'nudge'; time: number };

type WormHit = { kind: 'worm'; time: number; index: number; id: string; bite: BiteKind };

function rivalBite(
  rival: Rival, pose: Body, from: Point, to: Point, radius: number,
): WormHit | undefined {
  const stopped = rival.bodyState.kind === 'stopped';
  const size = tierRules[rivalTier(rival)].size;
  const last = pose.length - 1;
  let first: WormHit | undefined;
  for (const [index, part] of pose.entries()) {
    if (!stopped && index !== 0 && index !== last) continue;
    const head = !stopped && index === 0;
    const time = entry(from, to, part, radius + (head ? size.head : size.body), false);
    if (time === undefined) continue;
    if (!first || time < first.time ||
        (time === first.time && distance(from, part) < distance(from, pose[first.index]))) {
      first = { kind: 'worm', time, index, id: rival.id, bite: stopped ? 'piece' : head ? 'head' : 'tail' };
    }
  }
  return first;
}

function bittenRival(rival: Rival, pose: Body, hit: WormHit): Rival | undefined {
  if (rival.bodyState.kind === 'swimming' && hit.bite === 'tail') {
    return { ...rival, bodyState: { kind: 'swimming', missingTail: rival.bodyState.missingTail + 1 } };
  }
  const [first, ...rest] = pose.filter((_, index) => index !== hit.index);
  return first && { ...rival, bodyState: { kind: 'stopped', pieces: [first, ...rest] } };
}

export function advanceArena(
  arena: Arena, input: Point, dt: number, view?: MeadowView, tiles: readonly MeadowTile[] = [starterTile],
): Arena {
  const clock = arena.clock + dt;
  const magnitude = Math.hypot(input.x, input.y);
  const direction = magnitude > 0 ? { x: input.x / magnitude, y: input.y / magnitude } : arena.heading;
  const stride = magnitude > 0 ? pipSpeed * dt : 0;
  const head = arena.body[0];
  const tier = tierFor(arena.growthPoints);
  const radius = pipSize(arena.growthPoints).head;
  const next = { x: head.x + direction.x * stride, y: head.y + direction.y * stride };
  const worldView = view ?? { left: head.x - 160, right: head.x + 160, top: head.y - 160, bottom: head.y + 160 };
  const pursuit = advancePursuit(arena, clock, stride > 0, worldView, radius);
  const rivals = arena.rivals.map(rival => {
    const before = rivalHead(rival, arena.clock);
    const chasing = pursuit.phase === 'chasing' && pursuit.rivalId === rival.id;
    const advancing = advanceRival(rival, before, head, clock, dt, chasing);
    return {
      rival: advancing, body: rivalPose(advancing, clock), before, chasing,
      relation: rivalRelation(arena, rival), size: tierRules[rivalTier(rival)].size,
    };
  });
  let foods: FoodSupply = { berry: arena.berries, bug: arena.bugs };
  const hits: Hit[] = foodHits(foods, tier, head, next, radius);

  const recentBite = arena.bite && clock < arena.bite.at + biteSeconds ? arena.bite : undefined;
  if (arena.round.phase === 'boss') {
    const pose = bossPose(arena.round, clock);
    pose.forEach((part, index) => {
      const edible = index === pose.length - 1;
      if (edible && recentBite) return;
      const partRadius = index === 0 ? bossSize.head : bossSize.body;
      const time = entry(head, next, part, radius + partRadius, !edible);
      if (time !== undefined) hits.push(edible ? { kind: 'boss-bite', time, point: part } : { kind: 'hazard', time });
    });
  }
  for (const { rival, body, relation, size, before, chasing } of rivals) {
    if (relation === 'edible') {
      const bite = recentBite ? undefined : rivalBite(rival, body, head, next, radius);
      if (bite) hits.push(bite);
    } else if (relation === 'hazard') {
      body.forEach((part, index) => {
        const movingHead = chasing && index === 0;
        const target = movingHead ? before : part;
        const end = movingHead ? { x: next.x + before.x - part.x, y: next.y + before.y - part.y } : next;
        const time = entry(head, end, target, radius + (index === 0 ? size.head : size.body), true);
        if (time !== undefined) hits.push({ kind: 'hazard', time });
      });
    } else {
      const neck = body[1] ?? { x: body[0].x + 1, y: body[0].y };
      const facing = { x: body[0].x - neck.x, y: body[0].y - neck.y };
      const opposite = direction.x * facing.x + direction.y * facing.y < -0.5 * Math.hypot(facing.x, facing.y);
      const time = entry(head, next, body[0], radius + size.head, true);
      if (time !== undefined) {
        if (relation === 'neutral') hits.push({ kind: 'nudge', time });
        else if (opposite) hits.push({ kind: 'peer', time, id: rival.id });
      }
    }
  }

  const priority = (hit: Hit) => hit.kind === 'hazard' ? 0 : hit.kind === 'nudge' || hit.kind === 'peer' ? 1 : 2;
  const [hit] = hits.sort((a, b) => a.time - b.time || priority(a) - priority(b));
  // A bite spends the frame's reward, but movement still owes the first blocking contact.
  const bitWorm = hit?.kind === 'worm' || hit?.kind === 'boss-bite';
  const blocker = bitWorm ? hits.find(candidate => priority(candidate) < 2) : hit;
  const touching = blocker?.kind === 'hazard';
  const tuckedFor = touching ? recoverySeconds : Math.max(0, arena.tuckedFor - dt);
  const ate = hit?.kind === 'berry' || hit?.kind === 'bug' || bitWorm;
  const growthPoints = arena.growthPoints + Number(ate);
  const size = pipSize(growthPoints);

  let landing = next;
  if (touching) {
    landing = head;
  } else if (blocker?.kind === 'nudge' || blocker?.kind === 'peer') {
    landing = { x: head.x - direction.x * 4, y: head.y - direction.y * 4 };
  } else if (hit?.kind === 'berry' || hit?.kind === 'bug') {
    landing = { x: head.x + (next.x - head.x) * hit.time, y: head.y + (next.y - head.y) * hit.time };
  }
  const body: [Point, ...Point[]] = [landing];
  for (const segment of arena.body.slice(1)) {
    const previous = body[body.length - 1];
    const gap = distance(segment, previous);
    const pull = gap > size.spacing ? 1 - size.spacing / gap : 0;
    body.push({ x: segment.x + (previous.x - segment.x) * pull, y: segment.y + (previous.y - segment.y) * pull });
  }
  if (ate) body.push(body[body.length - 1]);

  if (hit?.kind === 'berry' || hit?.kind === 'bug') foods = eatFood(foods, hit);
  let bite = recentBite;
  let round = arena.round;
  if (hit?.kind === 'boss-bite' && round.phase === 'boss') {
    bite = { kind: 'boss', id: `round-${round.number}`, point: hit.point, at: clock };
    round = biteBoss(round, clock);
  } else if (round.phase === 'countdown' && clock >= round.endsAt) {
    round = spawnBoss(round, clock, landing, direction);
  }
  const contacts: Contact[] = [];
  // Pip's accepted pickup is removed before rivals look for their next snack.
  const fed = rivals.flatMap(({ rival, body: pose, before, size: rivalSize, relation }) => {
    let survivor = rival;
    let survivingPose = pose;
    const wasBitten = hit?.kind === 'worm' && rival.id === hit.id;
    if (wasBitten) {
      bite = { kind: hit.bite, id: rival.id, point: pose[hit.index], at: clock };
      const remaining = bittenRival(rival, pose, hit);
      if (!remaining) return [];
      survivor = remaining;
      survivingPose = rivalPose(survivor, clock);
    }
    if (survivor.bodyState.kind === 'stopped') return [survivor];
    if (survivingPose.some((part, index) =>
      distance(body[0], part) <= size.head + (index === 0 ? rivalSize.head : rivalSize.body))) {
      contacts.push({ id: survivor.id, relation });
    }
    if (wasBitten) return [survivor];
    if (blocker?.kind === 'peer' && rival.id === blocker.id) {
      return [{ ...rival, recoil: { x: rival.recoil.x + direction.x * 9, y: rival.recoil.y + direction.y * 9 } }];
    }
    const pickup = foodHits(foods, rivalTier(rival), before, pose[0], rivalSize.head)
      .sort((a, b) => a.time - b.time)[0];
    if (!pickup) return [rival];
    foods = eatFood(foods, pickup);
    return [{ ...rival, growthPoints: rival.growthPoints + 1 }];
  });
  const waiting = {
    berry: arena.refill.waiting.berry + arena.berries.length - foods.berry.length,
    bug: arena.refill.waiting.bug + arena.bugs.length - foods.bug.length,
    rival: arena.refill.waiting.rival + arena.rivals.length - fed.length,
  };
  const replenished = refillMeadow(foods, fed, { waiting, serial: arena.refill.serial }, worldView, tiles);

  return {
    body, heading: direction, clock, touching, tuckedFor, growthPoints, contacts, bite, round,
    pursuit: touching && pursuit.phase !== 'resting' ? restAfterPursuit(clock) : pursuit,
    berries: replenished.foods.berry, bugs: replenished.foods.bug,
    rivals: replenished.rivals, refill: replenished.refill,
  };
}
