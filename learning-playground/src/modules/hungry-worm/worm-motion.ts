import { world } from './worm-model';
import type { Point, Tier } from './worm-model';

const turnRate: Record<Tier, number> = { 1: 11, 2: 10.5, 3: 10 };
const zoomForTier: Record<Tier, number> = { 1: 1, 2: 0.9, 3: 0.8 };
const reducedZoomForTier: Record<Tier, number> = { 1: 1, 2: 0.94, 3: 0.88 };

export interface CameraView {
  width: number;
  height: number;
  left: number;
  top: number;
  zoom: number;
}

export function unitDirection(input: Point): Point | undefined {
  const length = Math.hypot(input.x, input.y);
  return length > 0 ? { x: input.x / length, y: input.y / length } : undefined;
}

export function turnToward(heading: Point, target: Point | undefined, tier: Tier, dt: number): Point {
  if (!target) return heading;

  const angle = Math.atan2(heading.x * target.y - heading.y * target.x, heading.x * target.x + heading.y * target.y);
  const maximum = turnRate[tier] * dt;
  if (Math.abs(angle) <= maximum) return target;

  const next = Math.atan2(heading.y, heading.x) + Math.sign(angle) * maximum;
  return { x: Math.cos(next), y: Math.sin(next) };
}

export function zoomTarget(width: number, tier: Tier, reducedMotion: boolean): number {
  const base = Math.min(1.27, Math.max(0.86, width / 700));
  return base * (reducedMotion ? reducedZoomForTier[tier] : zoomForTier[tier]);
}

export function easeZoom(current: number, target: number, dt: number): number {
  return target + (current - target) * Math.exp(-6 * dt);
}

export function cameraView(width: number, height: number, focus: Point, zoom: number): CameraView {
  return {
    width, height, zoom,
    left: Math.max(0, Math.min(world.width - width / zoom, focus.x - width / zoom / 2)),
    top: Math.max(0, Math.min(world.height - height / zoom, focus.y - height / zoom / 2)),
  };
}

export function screenDirection(camera: CameraView, cursor: Point, head: Point): Point | undefined {
  const fromScreenHead = {
    x: cursor.x - (head.x - camera.left) * camera.zoom,
    y: cursor.y - (head.y - camera.top) * camera.zoom,
  };
  // The camera usually follows the head, but at the edge a cursor can lie directly on it.
  return Math.hypot(fromScreenHead.x, fromScreenHead.y) >= 6 ? unitDirection(fromScreenHead) : undefined;
}
