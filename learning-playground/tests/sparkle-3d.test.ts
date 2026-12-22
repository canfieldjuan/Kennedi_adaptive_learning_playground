import { describe, expect, it, vi } from 'vitest';
import { Game, Snake, seconds, target, facing, gap } from '../prototype/game';

function simulate(hunt: boolean) {
  let seed = 55;
  const random = vi
    .spyOn(Math, 'random')
    .mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  try {
    const g = new Game();
    g.start(0);
    for (let i = 0; i <= seconds * 30; i++) {
      if (hunt && i % 8 === 0) {
        const p = g.player.head;
        const prey = g.rivals
          .filter((r) => r.score < g.player.score)
          .sort((a, b) => gap(a.head, p) - gap(b.head, p))[0];
        if (prey) g.heading = facing(p, prey.head);
      }
      g.step(1 / 30);
    }
    return g.player.score;
  } finally {
    random.mockRestore();
  }
}

describe('Sparkle 3D study', () => {
  it('makes steering matter in the reference round', () => {
    expect(simulate(false)).toBeLessThan(target);
    expect(simulate(true)).toBeGreaterThanOrEqual(target);
  });
  it.each([1, 7, 14])('keeps the head and level after a bite at %i', (index) => {
    const s = new Snake({ x: 0, z: 0 }, 0, 1, 100);
    const initial = s.body.length,
      p = s.head;
    s.bite(index);
    expect(s.head).toBe(p);
    expect(s.score).toBe(100);
    expect(s.body).toHaveLength(initial - 3);
    s.move(0.1, 0, 1);
    expect(s.head.z).toBeGreaterThan(p.z);
    s.feed(1);
    expect(s.body).toHaveLength(initial - 1);
    s.feed(1);
    expect(s.body).toHaveLength(initial);
    s.feed(1);
    expect(s.body).toHaveLength(s.capacity);
  });
  it('stops a headless rival and preserves its edible pieces', () => {
    const s = new Snake({ x: 0, z: 0 }, 0, 1, 100);
    const next = s.body[1];
    s.bite(0);
    s.move(1, 0, 1);
    s.feed(50);
    expect(s.head).toBe(next);
    expect(s.score).toBe(100);
    expect(s.stopped).toBe(true);
  });
  it.each([1799, 1800, 1801])(
    'freezes %i before any same-tick food, resolves and resets',
    (score) => {
      const g = new Game();
      g.start(3);
      g.player.score = score;
      g.food = [{ ...g.player.head, skin: 0 }];
      g.clock = 0.01;
      g.paused = true;
      g.step(0.01);
      expect(g.clock).toBe(0.01);
      g.paused = false;
      g.step(0.01);
      expect(g.phase).toBe('clash');
      g.step(4);
      expect(g.phase).toBe('result');
      expect(g.player.score).toBe(score);
      expect(g.won).toBe(score >= 1800);
      g.start(3);
      expect(g.player.skin).toBe(3);
      expect(g.clock).toBe(seconds);
      expect(g.finale).toBe(0);
    },
  );
});

describe('contact and recovery in the arena', () => {
  function meeting(rivalScore: number) {
    const game = new Game();
    game.start(0);
    game.food = [];
    const rival = new Snake({ ...game.player.head }, 0, 1, rivalScore);
    game.rivals = [rival];
    return { game, rival };
  }
  it('allows an equal encounter without feeding or shortening either participant', () => {
    const { game, rival } = meeting(100);
    game.step(0);
    expect([game.player.score, rival.score]).toEqual([100, 100]);
    expect([game.player.missing, rival.missing]).toEqual([0, 0]);
  });
  it('charges a player hit once until separation, then allows a new hit', () => {
    const { game, rival } = meeting(170);
    game.step(0);
    expect(game.player.missing).toBe(3);
    expect(game.player.stopped).toBe(false);
    game.player.grace = 0;
    game.step(0);
    expect(game.player.missing).toBe(3);
    rival.head.x = 6;
    game.step(0);
    rival.head.x = 0;
    game.step(0);
    expect(game.player.missing).toBe(6);
    expect(game.player.score).toBe(100);
    game.step(0.02);
    expect(gap(game.player.head, { x: 0, z: 0 })).toBeGreaterThan(0);
  });
  it('gives no extra bites against a lone surviving player head', () => {
    const { game, rival } = meeting(120);
    const player = game.player;
    while (player.body.length > 1) player.bite(0, true);
    player.grace = 0;
    game.step(0);
    expect(player.body).toHaveLength(1);
    expect(player.missing).toBe(player.capacity - 1);
    expect(rival.score).toBe(120);
  });
});
