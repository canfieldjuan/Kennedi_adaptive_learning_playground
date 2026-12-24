import { meadowTileSize, starterTile, tileAt, tileKey, tileOrigin, viewTiles } from './meadow-geometry';
import type { MeadowTile, MeadowView, Point } from './meadow-geometry';
import { advanceArena, pursuitReach, startArena, startRival, tierRules } from './worm-model';
import type { Arena, Tier } from './worm-model';

type Residents = Pick<Arena, 'berries' | 'bugs' | 'rivals'>;

export interface Meadow {
  arena: Arena;
  tiles: readonly MeadowTile[];
  dormant: ReadonlyMap<string, Residents>;
}

const largest = tierRules[5];
const rivalReach = largest.segments * 15 * largest.size.head / tierRules[3].size.head
  + 52 * largest.size.head / tierRules[3].size.head + largest.size.head + 32 + pursuitReach;

export function startMeadow(): Meadow {
  return { arena: startArena(), tiles: [starterTile], dormant: new Map() };
}

function seedTile(tile: MeadowTile): Residents {
  const origin = tileOrigin(tile);
  const key = tileKey(tile);
  let state = (Math.imul(tile.column, 73856093) ^ Math.imul(tile.row, 19349663)) >>> 0;
  function random(): number {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  }
  function point(): Point {
    return {
      x: origin.x + Math.round(60 + random() * (meadowTileSize.width - 120)),
      y: origin.y + Math.round(60 + random() * (meadowTileSize.height - 120)),
    };
  }
  const tiers: readonly Tier[] = [1, 2, 3, 4, 5];
  return {
    berries: Array.from({ length: 28 }, point),
    bugs: Array.from({ length: 3 }, point),
    rivals: [startRival(`meadow:${key}`, tiers[Math.floor(random() * tiers.length)], point(), random() * 6.28)],
  };
}

export function loadMeadowView(meadow: Meadow, view: MeadowView): Meadow {
  const tiles = viewTiles(view, rivalReach);
  const oldKeys = new Set(meadow.tiles.map(tileKey));
  const keys = new Set(tiles.map(tileKey));
  if (keys.size === oldKeys.size && [...keys].every(key => oldKeys.has(key))) return meadow;

  const dormant = new Map(meadow.dormant);
  const { arena } = meadow;
  const at = (point: Point) => tileKey(tileAt(point));
  for (const key of oldKeys) {
    if (keys.has(key)) continue;
    dormant.set(key, {
      berries: arena.berries.filter(point => at(point) === key),
      bugs: arena.bugs.filter(point => at(point) === key),
      rivals: arena.rivals.filter(rival => at(rival.origin) === key),
    });
  }

  const berries = arena.berries.filter(point => keys.has(at(point)));
  const bugs = arena.bugs.filter(point => keys.has(at(point)));
  const rivals = arena.rivals.filter(rival => keys.has(at(rival.origin)));
  for (const tile of tiles) {
    const key = tileKey(tile);
    if (oldKeys.has(key)) continue;
    const residents = dormant.get(key) ?? seedTile(tile);
    berries.push(...residents.berries);
    bugs.push(...residents.bugs);
    rivals.push(...residents.rivals);
    dormant.delete(key);
  }

  return { arena: { ...arena, berries, bugs, rivals }, tiles, dormant };
}

export function advanceMeadow(meadow: Meadow, input: Point, dt: number, view: MeadowView): Meadow {
  const visible = loadMeadowView(meadow, view);
  return { ...visible, arena: advanceArena(visible.arena, input, dt, view, visible.tiles) };
}
