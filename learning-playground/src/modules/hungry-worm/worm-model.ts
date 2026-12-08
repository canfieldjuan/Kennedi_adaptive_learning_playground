export type Point = Readonly<{ x: number; y: number }>;
type Body = readonly [Point, ...Point[]];
export type Tier = 1 | 2 | 3;
export type Relation = 'edible' | 'hazard' | 'peer' | 'neutral';
type Food = 'berry' | 'bug';
type Rival = { id: number; tier: Tier; origin: Point; phase: number };
type Contact = { id: number; relation: Relation };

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
};

export const foodRadius: Record<Food, number> = { berry: 6, bug: 11 };
export const world = { width: 1680, height: 1100 };
export const recoverySeconds = 0.8;
const pipSpeed = 168.3;
const start = { x: 740, y: 520 };
const meadowBerries = 85;

export function tierFor(growthPoints: number): Tier {
  if (growthPoints >= tierRules[3].growth) return 3;
  return growthPoints >= tierRules[2].growth ? 2 : 1;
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
  growthPoints: number;
  clock: number;
  touching: boolean;
  tuckedFor: number;
}

export function startArena(): Arena {
  const berries = Array.from({ length: meadowBerries }, (_, i) => berryAt(i)).filter(outsideStartTrail);
  const { spacing } = pipSize(0);
  return {
    body: [start, ...Array.from({ length: 5 }, (_, i) => ({ x: start.x - (i + 1) * spacing, y: start.y }))],
    heading: { x: 1, y: 0 },
    berries: [{ x: 790, y: 520 }, { x: 840, y: 520 }, { x: 885, y: 520 }, { x: 930, y: 520 }, ...berries],
    bugs: [{ x: 919, y: 568 }, { x: 917, y: 617 }, { x: 921, y: 667 }],
    rivals: [
      { id: 1, tier: 3, origin: { x: 1010, y: 525 }, phase: 0 },
      { id: 2, tier: 3, origin: { x: 390, y: 300 }, phase: 1.8 },
      { id: 3, tier: 3, origin: { x: 575, y: 800 }, phase: 3 },
      { id: 4, tier: 1, origin: { x: 921, y: 731 }, phase: 1.3 },
      { id: 5, tier: 1, origin: { x: 610, y: 380 }, phase: 2.4 },
      { id: 6, tier: 1, origin: { x: 1170, y: 752 }, phase: 5 },
      { id: 7, tier: 2, origin: { x: 590, y: 581 }, phase: 4.2 },
    ],
    contacts: [],
    growthPoints: 0,
    clock: 0,
    touching: false,
    tuckedFor: 0,
  };
}

function outsideStartTrail({ x, y }: Point) {
  // Keep the first fruit-to-bug route visibly separate from the scattered food.
  return x < 756 || x > 978 || y < 478 || y > 755;
}

function berryAt(sequence: number): Point {
  return { x: 46 + sequence * 197 % 1580, y: 46 + sequence * 311 % 1008 };
}

function replacementBerry(growth: number): Point {
  let sequence = growth + meadowBerries;
  while (!outsideStartTrail(berryAt(sequence))) sequence++;
  return berryAt(sequence);
}

export function rivalRelation(arena: Arena, rival: Rival): Relation {
  const held = arena.contacts.find(contact => contact.id === rival.id);
  if (held) return held.relation;
  const tier = tierFor(arena.growthPoints);
  if (rival.tier > tier) return 'hazard';
  if (rival.tier === tier) return 'peer';
  return tierRules[tier].prey.includes(rival.tier) ? 'edible' : 'neutral';
}

export function rivalPose(rival: Rival, clock: number): Body {
  const angle = clock * 0.78 + rival.phase;
  const rule = tierRules[rival.tier];
  const scale = rule.size.head / tierRules[3].size.head;
  const head = {
    x: rival.origin.x + Math.sin(angle) * 52 * scale,
    y: rival.origin.y + Math.sin(angle * 1.4) * 32 * scale,
  };
  return [head, ...Array.from({ length: rule.segments }, (_, i) => ({
    x: head.x + (i + 1) * 15 * scale,
    y: head.y + Math.sin(angle - (i + 1) * 0.52) * Math.min((i + 1) * 8, 33) * scale,
  }))];
}

export function visibleBody(arena: Arena): readonly Point[] {
  return arena.tuckedFor > 0 ? arena.body.slice(0, -1) : arena.body;
}

const distance = (from: Point, to: Point) => Math.hypot(from.x - to.x, from.y - to.y);

function insideArena(point: Point, radius: number): Point {
  return {
    x: Math.min(world.width - radius, Math.max(radius, point.x)),
    y: Math.min(world.height - radius, Math.max(radius, point.y)),
  };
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

type Hit =
  | { kind: Food; time: number; index: number }
  | { kind: 'worm'; time: number; id: number }
  | { kind: 'hazard' | 'nudge'; time: number };

export function advanceArena(arena: Arena, input: Point, dt: number): Arena {
  const clock = arena.clock + dt;
  const magnitude = Math.hypot(input.x, input.y);
  const direction = magnitude > 0 ? { x: input.x / magnitude, y: input.y / magnitude } : arena.heading;
  const stride = magnitude > 0 ? pipSpeed * dt : 0;
  const head = arena.body[0];
  const tier = tierFor(arena.growthPoints);
  const radius = pipSize(arena.growthPoints).head;
  const next = insideArena({ x: head.x + direction.x * stride, y: head.y + direction.y * stride }, radius);
  const rivals = arena.rivals.map(rival => ({
    rival, body: rivalPose(rival, clock), relation: rivalRelation(arena, rival), size: tierRules[rival.tier].size,
  }));
  const hits: Hit[] = [];

  const foods = { berry: arena.berries, bug: arena.bugs };
  for (const kind of tierRules[tier].food) {
    foods[kind].forEach((point, index) => {
      const time = entry(head, next, point, radius + foodRadius[kind], false);
      if (time !== undefined) hits.push({ kind, time, index });
    });
  }

  for (const { rival, body, relation, size } of rivals) {
    if (relation === 'hazard' || relation === 'edible') {
      body.forEach((part, index) => {
        const time = entry(head, next, part, radius + (index === 0 ? size.head : size.body), relation === 'hazard');
        if (time !== undefined) {
          hits.push(relation === 'hazard' ? { kind: 'hazard', time } : { kind: 'worm', time, id: rival.id });
        }
      });
    } else {
      const opposite = direction.x * (body[0].x - body[1].x) + direction.y * (body[0].y - body[1].y) < 0;
      const time = entry(head, next, body[0], radius + size.head, true);
      if (time !== undefined && (relation === 'neutral' || opposite)) hits.push({ kind: 'nudge', time });
    }
  }

  const priority = (hit: Hit) => hit.kind === 'hazard' ? 0 : hit.kind === 'nudge' ? 1 : 2;
  const hit = hits.sort((a, b) => a.time - b.time || priority(a) - priority(b))[0];
  const touching = hit?.kind === 'hazard';
  const tuckedFor = touching ? recoverySeconds : Math.max(0, arena.tuckedFor - dt);
  const ate = hit?.kind === 'berry' || hit?.kind === 'bug' || hit?.kind === 'worm';
  const growthPoints = arena.growthPoints + Number(ate);
  const size = pipSize(growthPoints);

  let landing = next;
  if (touching) {
    landing = head;
  } else if (hit?.kind === 'nudge') {
    landing = { x: head.x - direction.x * 4, y: head.y - direction.y * 4 };
  } else if (ate) {
    landing = { x: head.x + (next.x - head.x) * hit.time, y: head.y + (next.y - head.y) * hit.time };
  }
  const body: [Point, ...Point[]] = [insideArena(landing, size.head)];
  for (const segment of arena.body.slice(1)) {
    const previous = body[body.length - 1];
    const gap = distance(segment, previous);
    const pull = gap > size.spacing ? 1 - size.spacing / gap : 0;
    body.push({ x: segment.x + (previous.x - segment.x) * pull, y: segment.y + (previous.y - segment.y) * pull });
  }
  if (ate) body.push(body[body.length - 1]);

  const remaining = hit?.kind === 'worm' ? arena.rivals.filter(rival => rival.id !== hit.id) : arena.rivals;
  const contacts = rivals.filter(view =>
    remaining.includes(view.rival) && view.body.some((part, index) =>
      distance(body[0], part) <= size.head + (index === 0 ? view.size.head : view.size.body)),
  ).map(({ rival, relation }) => ({ id: rival.id, relation }));

  return {
    body, heading: direction, clock, touching, tuckedFor, growthPoints, contacts,
    berries: hit?.kind === 'berry' ? arena.berries.map((point, index) =>
      index === hit.index ? replacementBerry(growthPoints) : point) : arena.berries,
    bugs: hit?.kind === 'bug' ? arena.bugs.filter((_, index) => index !== hit.index) : arena.bugs,
    rivals: remaining,
  };
}
