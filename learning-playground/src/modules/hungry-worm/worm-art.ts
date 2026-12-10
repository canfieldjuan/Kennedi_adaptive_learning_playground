import { biteSeconds, canEatFood, pipSize, rivalPose, rivalRelation, rivalTier, tierFor, tierRules, visibleBody } from './worm-model';
import type { Arena, Point } from './worm-model';
import { meadowTileSize, pointInView, tileOrigin, viewTiles } from './meadow-geometry';
import type { MeadowView } from './meadow-geometry';
import { cameraBounds } from './worm-motion';
import type { CameraView } from './worm-motion';
import { bossPose, bossSize } from './worm-round';
import type { BossRound } from './worm-round';

type Style = 'pip' | 'hazard' | 'edible' | 'calm' | 'boss' | 'boss-finish';
const colors: Record<Style, readonly string[]> = {
  pip: ['#fc9ad3', '#9388ff', '#65e2e3', '#ffca80'],
  hazard: ['#f78077', '#e0526e', '#f6ac73'],
  edible: ['#dcf982', '#70dba1', '#71e3b8'],
  calm: ['#aacbd7', '#799eac', '#9eb8d8'],
  boss: ['#c497ec', '#8868d1', '#c987db', '#a169c5'],
  'boss-finish': ['#ffcb78'],
};

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function segment(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  circle(ctx, x + 1, y + 2.6, radius + 1, '#142f37af');
  circle(ctx, x, y, radius, color);
  ctx.beginPath();
  ctx.arc(x, y, radius - 1.25, -.18, 2.86);
  ctx.strokeStyle = '#452d633f';
  ctx.lineWidth = Math.max(2, radius * .18);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - radius * .21, y - radius * .48, radius * .44, radius * .16, -.25, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6d592';
  ctx.fill();
}

function worm(
  ctx: CanvasRenderingContext2D, body: readonly Point[], facing: Point, style: Style,
  { head: headRadius, body: belly }: { head: number; body: number },
) {
  const big = style === 'hazard' || style === 'boss';
  const gold = style === 'boss-finish';
  ctx.save();
  if (big || style === 'edible' || gold) {
    ctx.shadowColor = big ? '#ff4f56' : gold ? '#ffe293' : '#e5ff85';
    ctx.shadowBlur = 12;
    const halo = big ? '#c33446' : gold ? '#d99746' : '#97ba59';
    body.forEach(({ x, y }, index) => circle(ctx, x, y, (index === 0 ? headRadius : belly) + 4, halo));
    ctx.shadowBlur = 0;
  }
  for (let index = body.length - 1; index > 0; index--) {
    const { x, y } = body[index];
    const radius = belly * (1 - 0.22 * index / body.length);
    segment(ctx, x, y, radius, colors[style][index % colors[style].length]);
  }
  const pos = body[0];
  const faceAngle = Math.atan2(facing.y, facing.x);
  ctx.translate(pos.x, pos.y);
  ctx.rotate(faceAngle);
  segment(ctx, 0, 0, headRadius, colors[style][0]);
  for (const side of [-1, 1]) {
    const y = side * headRadius * 0.40;
    circle(ctx, headRadius * 0.16, y, headRadius * 0.27, '#fff5e9');
    circle(ctx, headRadius * 0.28, y, headRadius * 0.15, '#26333a');
    if (big) {
      ctx.beginPath();
      ctx.moveTo(headRadius * -.17, y + side * 5);
      ctx.lineTo(headRadius * .19, y - side * 3);
      ctx.strokeStyle = '#742f49';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(headRadius * .48, 0, headRadius * .24, -1.1, 1.1);
  ctx.strokeStyle = '#562d55';
  ctx.lineWidth = big ? 3 : 2;
  ctx.stroke();
  ctx.restore();
}

function drawBug(ctx: CanvasRenderingContext2D, bug: Point, edible: boolean): void {
  const { x, y } = bug;
  ctx.save();
  if (edible) {
    ctx.shadowColor = '#ffe684';
    ctx.shadowBlur = 13;
    circle(ctx, x, y, 13, '#efcb67');
    ctx.shadowBlur = 0;
  }
  circle(ctx, x, y + 1, 10, '#183c43');
  circle(ctx, x, y + 2, 8, edible ? '#e88d58' : '#778991');
  circle(ctx, x, y - 6, 5, edible ? '#f5ce75' : '#abc0c3');
  circle(ctx, x - 4, y - 10, 1.5, '#203f43');
  circle(ctx, x + 4, y - 10, 1.5, '#203f43');
  ctx.beginPath();
  ctx.moveTo(x, y - 1);
  ctx.lineTo(x, y + 8);
  ctx.strokeStyle = '#563e56';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function pursuitMarker(ctx: CanvasRenderingContext2D, head: Point, radius: number, warning: boolean): void {
  const y = head.y - radius - 16;
  circle(ctx, head.x, y + 1, 12, '#243a36');
  circle(ctx, head.x, y, 10, warning ? '#fff19c' : '#ffb774');
  ctx.beginPath();
  ctx.moveTo(head.x, y - 5);
  ctx.lineTo(head.x, y + 1);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#673531';
  ctx.stroke();
  circle(ctx, head.x, y + 5, 1.35, '#673531');
}

function drawBoss(ctx: CanvasRenderingContext2D, round: BossRound, clock: number, view: MeadowView): Point {
  const pose = bossPose(round, clock);
  const head = pose[0];
  const target = pose[pose.length - 1];
  if (!pose.some(part => pointInView(part, view, bossSize.head + 27))) return target;
  const lastBite = pose.length === 1;
  worm(ctx, pose, round.heading, lastBite ? 'boss-finish' : 'boss', bossSize);

  ctx.save();
  ctx.translate(head.x, head.y - bossSize.head + 4);
  ctx.beginPath();
  ctx.moveTo(-23, 9);
  ctx.lineTo(-27, -15);
  ctx.lineTo(-12, -5);
  ctx.lineTo(0, -23);
  ctx.lineTo(12, -5);
  ctx.lineTo(27, -15);
  ctx.lineTo(23, 9);
  ctx.closePath();
  ctx.fillStyle = '#ffd77c';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#7c4d52';
  ctx.stroke();
  circle(ctx, 0, -1, 3.2, '#b66c9c');
  ctx.restore();

  if (!lastBite) {
    ctx.save();
    ctx.shadowColor = '#ffe293';
    ctx.shadowBlur = 16;
    circle(ctx, target.x, target.y, bossSize.body + 4, '#dc9e55');
    ctx.shadowBlur = 0;
    segment(ctx, target.x, target.y, bossSize.body, '#ffe195');
    ctx.translate(target.x, target.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ad6e52';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }
  return target;
}

function drawBossDirection(ctx: CanvasRenderingContext2D, target: Point, camera: CameraView): void {
  const { width, height, left, top, zoom } = camera;
  const x = (target.x - left) * zoom - width / 2;
  const y = (target.y - top) * zoom - height / 2;
  const reach = Math.min(1, (width / 2 - 25) / Math.abs(x), (height / 2 - 63) / Math.abs(y));
  ctx.save();
  ctx.translate(width / 2 + x * reach, height / 2 + y * reach);
  circle(ctx, 0, 0, 15, '#203a35');
  ctx.rotate(Math.atan2(y, x));
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-4, -7);
  ctx.lineTo(-1, 0);
  ctx.lineTo(-4, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffd77c';
  ctx.fill();
  ctx.restore();
}

export function drawArena(
  ctx: CanvasRenderingContext2D, arena: Arena, camera: CameraView,
  meadow: HTMLImageElement, reducedMotion: boolean,
): void {
  const { width, height, zoom, left, top } = camera;
  const view = cameraBounds(camera);
  const head = arena.body[0];
  ctx.fillStyle = '#264c42';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-left, -top);

  if (meadow.complete && meadow.naturalWidth) {
    const { width: tileWidth, height: tileHeight } = meadowTileSize;
    for (const tile of viewTiles(view)) {
      const { x, y } = tileOrigin(tile);
      const mirrorX = tile.column % 2 !== 0;
      const mirrorY = tile.row % 2 !== 0;
      ctx.save();
      ctx.translate(x + (mirrorX ? tileWidth : 0), y + (mirrorY ? tileHeight : 0));
      ctx.scale(mirrorX ? -1 : 1, mirrorY ? -1 : 1);
      ctx.drawImage(meadow, 0, 0, tileWidth, tileHeight);
      ctx.restore();
    }
  }
  ctx.fillStyle = '#133b43a6';
  ctx.fillRect(left, top, width / zoom, height / zoom);
  arena.berries.forEach((berry, index) => {
    if (!pointInView(berry, view, 10)) return;
    const { x, y } = berry;
    const radius = index % 5 === 0 ? 5.5 : 4.4;
    circle(ctx, x, y + 1, radius + 1.8, '#16302c99');
    circle(ctx, x, y, radius, index % 3 === 0 ? '#ffdd79' : '#fa98c3');
    circle(ctx, x - 1.2, y - 1.5, radius * .38, '#fff0d6');
  });
  const bugsAreFood = canEatFood(tierFor(arena.growthPoints), 'bug');
  arena.bugs.forEach(bug => { if (pointInView(bug, view, 20)) drawBug(ctx, bug, bugsAreFood); });
  arena.rivals.forEach(rival => {
    const body = rivalPose(rival, arena.clock);
    const size = tierRules[rivalTier(rival)].size;
    if (!body.some(part => pointInView(part, view, size.head + 15))) return;
    if (rival.bodyState.kind === 'stopped') {
      body.forEach(({ x, y }) => {
        circle(ctx, x, y, size.body + 3, '#97ba59');
        segment(ctx, x, y, size.body, colors.edible[1]);
      });
      return;
    }
    const relation = rivalRelation(arena, rival);
    const style = relation === 'peer' || relation === 'neutral' ? 'calm' : relation;
    const neck = body[1] ?? { x: body[0].x + 1, y: body[0].y };
    const pursuit = arena.pursuit;
    const seeking = pursuit.phase !== 'resting' && pursuit.rivalId === rival.id;
    const facing = seeking && pursuit.phase === 'chasing'
      ? { x: head.x - body[0].x, y: head.y - body[0].y }
      : { x: body[0].x - neck.x, y: body[0].y - neck.y };
    worm(ctx, body, facing, style, size);
    if (seeking) {
      ctx.save();
      pursuitMarker(ctx, body[0], size.head, pursuit.phase === 'warning');
      ctx.restore();
    }
  });
  const target = arena.round.phase === 'boss' ? drawBoss(ctx, arena.round, arena.clock, view) : undefined;
  const size = pipSize(arena.growthPoints);
  worm(ctx, visibleBody(arena), arena.heading, 'pip', size);
  if (arena.tuckedFor > 0) {
    ctx.beginPath();
    ctx.arc(head.x, head.y, size.head + (reducedMotion ? 8 : 7 + (1 - arena.tuckedFor) * 12), 0, Math.PI * 2);
    ctx.strokeStyle = '#fff2a9';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  if (arena.bite) {
    const { point, at } = arena.bite;
    const progress = (arena.clock - at) / biteSeconds;
    const radius = reducedMotion ? 14 : 10 + progress * 14;
    ctx.save();
    ctx.globalAlpha = reducedMotion ? 1 : 1 - progress;
    ctx.strokeStyle = '#ffed9d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    for (let index = 0; index < 5; index++) {
      const angle = index * Math.PI * 2 / 5;
      circle(ctx, point.x + Math.cos(angle) * radius, point.y + Math.sin(angle) * radius, 2.5, '#fff6cc');
    }
    ctx.restore();
  }
  ctx.restore();
  if (target && !pointInView(target, view, -18)) drawBossDirection(ctx, target, camera);
}
