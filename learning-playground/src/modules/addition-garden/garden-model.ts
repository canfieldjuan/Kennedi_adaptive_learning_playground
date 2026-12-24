/** The garden owns fruit location and spatial movement. Rendering never awards fruit. */
export type Point = Readonly<{ x: number; y: number }>;
export const APPLE_IDS = ['a', 'b', 'c', 'd', 'e'] as const;
const LINKED_ORCHARD_APPLES = ['d', 'e', 'f', 'g'] as const;
export type AppleId = typeof APPLE_IDS[number] | typeof LINKED_ORCHARD_APPLES[number];
export type AppleLocation = 'tree' | 'basket' | 'hand' | 'table';
export type GardenPhase = 'collecting' | 'sharing' | 'counting' | 'complete';
export type Cloth = 'rose' | 'sky' | 'honey';
export interface GardenState {
  phase: GardenPhase;
  readonly setup: typeof GARDEN_SETUPS[GardenMode];
  apples: Partial<Record<AppleId, AppleLocation>>;
  cloth: Cloth;
}
const TWO_BEAR_APPLES = ['a', 'b'] as const;
export const BEAR_APPLES = TWO_BEAR_APPLES.length;
export const REQUESTED_APPLES = 3;
const LINKED_ORCHARD = { orchard: LINKED_ORCHARD_APPLES, requested: 2 } as const;
const PICNIC_ORDER = { bearApples: TWO_BEAR_APPLES, target: 5 } as const;
const LINKED_GARDEN_SETUPS = {
  'linked-picnic': {
    ...LINKED_ORCHARD,
    bearApples: [...TWO_BEAR_APPLES, 'c'],
    next: 'linked-picnic-small',
  },
  'linked-picnic-small': {
    ...LINKED_ORCHARD,
    bearApples: TWO_BEAR_APPLES,
    next: 'linked-picnic',
  },
  'picnic-order': {
    ...LINKED_ORCHARD,
    ...PICNIC_ORDER,
    requested: PICNIC_ORDER.target - PICNIC_ORDER.bearApples.length,
    next: 'picnic-order',
  },
} as const;
export type LinkedGardenMode = keyof typeof LINKED_GARDEN_SETUPS;
const GARDEN_SETUPS = {
  addition: { orchard: APPLE_IDS, bearApples: TWO_BEAR_APPLES, requested: REQUESTED_APPLES },
  ...LINKED_GARDEN_SETUPS,
} as const;
type GardenMode = keyof typeof GARDEN_SETUPS;

export function nextLinkedGardenMode(mode: LinkedGardenMode): LinkedGardenMode {
  return LINKED_GARDEN_SETUPS[mode].next;
}
export const START: Point = { x: 510, y: 650 };
export const TREE_STOP: Point = { x: 360, y: 460 };
export const BEAR_STOP: Point = { x: 700, y: 530 };
export const REACH = 85;
export const WALK_SPEED = 210;

export function newGarden(mode: GardenMode = 'addition'): GardenState {
  const setup = GARDEN_SETUPS[mode];
  const apples = Object.fromEntries(setup.orchard.map(id => [id, 'tree' as const]));
  return { phase: 'collecting', setup, apples, cloth: 'rose' };
}
export function fruitAt(state: GardenState, location: AppleLocation): AppleId[] {
  return state.setup.orchard.filter(id => state.apples[id] === location);
}
export function near(position: Point, target: Point): boolean {
  return Math.hypot(position.x - target.x, position.y - target.y) <= REACH;
}
export function pickApple(state: GardenState, id: AppleId, position: Point): boolean {
  if (state.phase !== 'collecting') return false;
  if (!near(position, TREE_STOP)) return false;
  if (state.apples[id] !== 'tree') return false;
  state.apples[id] = 'basket';
  return true;
}
export function returnApple(state: GardenState, position: Point): boolean {
  if (state.phase !== 'collecting') return false;
  if (!near(position, TREE_STOP)) return false;
  const id = fruitAt(state, 'basket').at(-1);
  if (id === undefined) return false;
  state.apples[id] = 'tree';
  return true;
}
export type Delivery = 'not-near' | 'already-delivered' | 'need-more' | 'bring-fewer' | 'ready-to-share';
export function deliver(state: GardenState, position: Point): Delivery {
  if (!near(position, BEAR_STOP)) return 'not-near';
  if (state.phase === 'sharing') return 'ready-to-share';
  if (state.phase !== 'collecting') return 'already-delivered';
  const basket = fruitAt(state, 'basket');
  if (basket.length < state.setup.requested) return 'need-more';
  if (basket.length > state.setup.requested) return 'bring-fewer';
  state.phase = 'sharing';
  return 'ready-to-share';
}
/** Fruit location is the inventory and the in-flight admission lock. */
export function beginHandoff(state: GardenState, position: Point): AppleId | undefined {
  if (state.phase !== 'sharing') return;
  if (!near(position, BEAR_STOP)) return;
  if (fruitAt(state, 'hand').length) return;
  const id = fruitAt(state, 'basket')[0];
  if (id === undefined) return;
  state.apples[id] = 'hand';
  return id;
}
export function finishHandoff(state: GardenState, id: AppleId): boolean {
  if (state.phase !== 'sharing') return false;
  if (state.apples[id] !== 'hand') return false;
  state.apples[id] = 'table';
  if (fruitAt(state, 'basket').length === 0) state.phase = 'counting';
  return true;
}
export function cancelHandoff(state: GardenState): void {
  for (const id of fruitAt(state, 'hand')) state.apples[id] = 'basket';
}
export function totalOnTable(state: GardenState): number {
  return state.setup.bearApples.length + fruitAt(state, 'table').length;
}
export function answer(state: GardenState, value: number): boolean {
  if (state.phase !== 'counting') return false;
  if (value !== totalOnTable(state)) return false;
  state.phase = 'complete';
  return true;
}

// Feet collide with the pond, trunk and table footprint, not their painted tops.
// This excludes walking through solid props/water; cosmetic occlusion alone
// cannot prevent those impossible paths. The surrounding grass stays walkable.
export function walkable(p: Point): boolean {
  return p.x >= 80 && p.x <= 1120 && p.y >= 320 && p.y <= 740
    && Math.hypot((p.x - 255) / 65, (p.y - 395) / 55) > 1
    && !(p.x >= 740 && p.x <= 970 && p.y >= 360 && p.y <= 500)
    && Math.hypot((p.x - 1010) / 195, (p.y - 710) / 125) > 1;
}

/** Small fixed garden lattice: breadth-first routing around props, not through them. */
export function pathTo(from: Point, destination: Point): Point[] {
  const nodes: Point[] = [];
  for (let y = 320; y <= 740; y += 20) {
    for (let x = 80; x <= 1120; x += 20) {
      if (walkable({ x, y })) nodes.push({ x, y });
    }
  }
  const closest = (p: Point) => nodes.reduce((best, node) =>
    Math.hypot(node.x - p.x, node.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? node : best);
  const start = closest(from);
  const end = closest(destination);
  const key = (p: Point) => `${p.x},${p.y}`;
  const available = new Map(nodes.map(p => [key(p), p]));
  const previous = new Map<string, Point | null>([[key(start), null]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]!;
    if (key(current) === key(end)) break;
    for (const [dx, dy] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) {
      const next = available.get(key({ x: current.x + dx!, y: current.y + dy! }));
      if (next && !previous.has(key(next))) {
        previous.set(key(next), current);
        queue.push(next);
      }
    }
  }
  const route: Point[] = [];
  let current: Point | null = end;
  while (current) {
    route.unshift(current);
    current = previous.get(key(current)) ?? null;
  }
  return route;
}

/** Substeps prevent tunnelling through a footprint even after a slow frame. */
export function walk(position: Point, dx: number, dy: number, seconds: number): Point {
  const length = Math.hypot(dx, dy);
  if (length === 0) return position;
  const distance = WALK_SPEED * seconds;
  const steps = Math.max(1, Math.ceil(distance / 4));
  const vx = dx / length * distance / steps;
  const vy = dy / length * distance / steps;
  let p = position;
  for (let i = 0; i < steps; i++) {
    const horizontal = { x: p.x + vx, y: p.y };
    if (walkable(horizontal)) p = horizontal;
    const vertical = { x: p.x, y: p.y + vy };
    if (walkable(vertical)) p = vertical;
  }
  return p;
}

/** Assign a number once so revisiting an apple repeats the same count. */
export function countPicnicApple(counted: Map<number, number>, slot: number): number {
  const number = counted.get(slot) ?? counted.size + 1;
  counted.set(slot, number);
  return number;
}
