import { biteSeconds, canEatFood, pipSize, rivalPose, rivalRelation, rivalTier, tierFor, tierRules, visibleBody } from './worm-model';
import type { Arena, Point } from './worm-model';
import { meadowTileSize, pointInView, tileOrigin, viewTiles } from './meadow-geometry';
import { cameraBounds } from './worm-motion';
import type { CameraView } from './worm-motion';

type Style = 'pip' | 'hazard' | 'edible' | 'calm';
const colors: Record<Style, readonly string[]> = {
  pip: ['#fc9ad3', '#9388ff', '#65e2e3', '#ffca80'],
  hazard: ['#f78077', '#e0526e', '#f6ac73'],
  edible: ['#dcf982', '#70dba1', '#71e3b8'],
  calm: ['#aacbd7', '#799eac', '#9eb8d8'],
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
  const big = style === 'hazard';
  ctx.save();
  if (big || style === 'edible') {
    ctx.shadowColor = big ? '#ff4f56' : '#e5ff85';
    ctx.shadowBlur = 12;
    body.forEach(({ x, y }, index) => circle(ctx, x, y, (index === 0 ? headRadius : belly) + 4, big ? '#c33446' : '#97ba59'));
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
}
