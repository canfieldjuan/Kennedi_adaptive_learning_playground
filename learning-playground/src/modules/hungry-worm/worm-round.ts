import type { Point } from './meadow-geometry';

type Formation = readonly [Point, ...Point[]];
type Countdown = { phase: 'countdown'; number: number; endsAt: number };
export type BossRound = {
  phase: 'boss';
  number: number;
  arrivedAt: number;
  heading: Point;
  formation: Formation;
};
export type Round = Countdown | BossRound;

export const roundSeconds = 45;
export const bossSize = { head: 54, body: 26 };
const bossBodyPieces = 6;
const pieceSpacing = 38;

export function startRound(number = 1, clock = 0): Countdown {
  return { phase: 'countdown', number, endsAt: clock + roundSeconds };
}

export function spawnBoss(round: Countdown, clock: number, head: Point, heading: Point): BossRound {
  const flank = { x: -heading.y, y: heading.x };
  const part = (index: number): Point => {
    const length = (bossBodyPieces - index) * pieceSpacing;
    const forward = 110 + length;
    const side = 120 + Math.sin(length / 67) * 22;
    return {
      x: head.x + heading.x * forward + flank.x * side,
      y: head.y + heading.y * forward + flank.y * side,
    };
  };
  return {
    phase: 'boss', number: round.number, arrivedAt: clock, heading,
    formation: [part(0), ...Array.from({ length: bossBodyPieces }, (_, index) => part(index + 1))],
  };
}

export function bossPose(boss: BossRound, clock: number): Formation {
  const sway = (point: Point, index: number): Point => {
    const drift = Math.sin((clock - boss.arrivedAt) * 1.5 - index * 0.62) * 5;
    return { x: point.x - boss.heading.y * drift, y: point.y + boss.heading.x * drift };
  };
  const [head, ...body] = boss.formation;
  return [sway(head, 0), ...body.map((part, index) => sway(part, index + 1))];
}

export function biteBoss(boss: BossRound, clock: number): Round {
  const [head, ...body] = boss.formation;
  return body.length
    ? { ...boss, formation: [head, ...body.slice(0, -1)] }
    : startRound(boss.number + 1, clock);
}
