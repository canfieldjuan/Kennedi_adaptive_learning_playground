export type Point = Readonly<{ x: number; y: number }>;
export interface MeadowView { left: number; top: number; right: number; bottom: number }
export interface MeadowTile { column: number; row: number }

export const meadowTileSize = { width: 1680, height: 1100 };
export const starterTile: MeadowTile = { column: 0, row: 0 };

export function tileKey({ column, row }: MeadowTile): string {
  return `${column}:${row}`;
}

export function tileAt(point: Point): MeadowTile {
  return {
    column: Math.floor(point.x / meadowTileSize.width),
    row: Math.floor(point.y / meadowTileSize.height),
  };
}

export function tileOrigin(tile: MeadowTile): Point {
  return { x: tile.column * meadowTileSize.width, y: tile.row * meadowTileSize.height };
}

export function viewTiles(view: MeadowView, margin = 0): MeadowTile[] {
  const from = tileAt({ x: view.left - margin, y: view.top - margin });
  const to = tileAt({ x: view.right + margin, y: view.bottom + margin });
  const tiles: MeadowTile[] = [];
  for (let row = from.row; row <= to.row; row++) {
    for (let column = from.column; column <= to.column; column++) tiles.push({ column, row });
  }
  return tiles;
}

export function pointInView(point: Point, view: MeadowView, radius = 0): boolean {
  return point.x + radius >= view.left && point.x - radius <= view.right &&
    point.y + radius >= view.top && point.y - radius <= view.bottom;
}
