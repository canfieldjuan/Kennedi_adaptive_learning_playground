/**
 * Learning Runner screen layout: the three walls are the answer buttons, so
 * nothing else on screen may cover them at any phone, tablet or desktop size.
 */
import { describe, expect, test } from 'vitest';
import { computeLayout } from '../../src/modules/learning-runner/runner-art';

type Box = { x: number; y: number; w: number; h: number };

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const onScreen = (r: Box, w: number, h: number): boolean =>
  r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;

/** Phones (both ways round, browser bars included), tablets and desktops. */
function screenSizes(): Array<[number, number]> {
  const sizes: Array<[number, number]> = [];
  for (let w = 320; w <= 1920; w += 16) {
    for (let h = 320; h <= 1200; h += 16) {
      const long = Math.max(w, h);
      const short = Math.min(w, h);
      if (long < 568 || long / short > 2.4) continue;
      sizes.push([w, h]);
    }
  }
  return sizes;
}

describe('Learning Runner layout', () => {
  test('nothing covers a wall, and walls and controls stay on screen, at every size', () => {
    const sizes = screenSizes();
    expect(sizes.length).toBeGreaterThan(2000);
    const problems: string[] = [];
    for (const [w, h] of sizes) {
      const L = computeLayout(w, h);
      const controls = [L.buttons.left, L.buttons.right, L.buttons.go];
      const covers = [...controls, L.home, L.card];
      L.walls.forEach((wall, i) => {
        if (!onScreen(wall, w, h)) problems.push(`${w}x${h} wall ${i} off screen`);
        if (wall.h < 72) problems.push(`${w}x${h} wall ${i} only ${wall.h.toFixed(0)}px tall`);
        if (wall.y < L.home.y + L.home.h) problems.push(`${w}x${h} wall ${i} reaches the top row`);
        if (covers.some((c) => overlaps(wall, c))) problems.push(`${w}x${h} wall ${i} is covered`);
        L.walls.forEach((other, j) => {
          if (j > i && overlaps(wall, other)) problems.push(`${w}x${h} walls ${i} and ${j} overlap`);
        });
      });
      controls.forEach((c, i) => {
        if (!onScreen(c, w, h)) problems.push(`${w}x${h} control ${i} off screen`);
        if (c.w < 80 || c.h < 80) problems.push(`${w}x${h} control ${i} under 80px`);
        controls.forEach((o, j) => {
          if (j > i && overlaps(c, o)) problems.push(`${w}x${h} controls ${i} and ${j} overlap`);
        });
      });
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  test('a landscape phone moves Go beside Right so the walls stay big', () => {
    for (const [w, h] of [[844, 390], [667, 375], [915, 360], [568, 320]] as const) {
      const L = computeLayout(w, h);
      expect(L.buttons.go.y).toBe(L.buttons.right.y);
      expect(L.buttons.go.x + L.buttons.go.w).toBeLessThan(L.buttons.right.x);
      expect(L.walls[0].h).toBeGreaterThanOrEqual(h * 0.28);
    }
  });

  test('portrait phones, tablets and desktops keep Go above Right', () => {
    for (const [w, h] of [[390, 844], [768, 1024], [1024, 768], [1280, 720]] as const) {
      const L = computeLayout(w, h);
      expect(L.buttons.go.x).toBe(L.buttons.right.x);
      expect(L.buttons.go.y + L.buttons.go.h).toBeLessThan(L.buttons.right.y);
      expect(L.walls[0].h).toBeGreaterThanOrEqual(h * 0.3);
      expect(L.walls[0].w).toBeGreaterThanOrEqual(w * 0.28);
    }
  });
});
