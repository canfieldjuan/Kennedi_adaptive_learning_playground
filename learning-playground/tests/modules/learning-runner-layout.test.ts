/**
 * Learning Runner screen layout: at every phone, tablet and desktop size, no
 * control, Home or the Find card covers the runner (on the ground or at the top
 * of a jump, in any lane) or a gate she has to read as it comes in.
 */
import { describe, expect, test } from 'vitest';
import { computeLayout, gateAt, gateRect, runnerBox } from '../../src/modules/learning-runner/runner-art';
import { GATE_AHEAD, JUMP_TOP } from '../../src/modules/learning-runner/runner-model';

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
  test('nothing covers the runner or an incoming gate, and controls stay on screen, at every size', () => {
    const sizes = screenSizes();
    expect(sizes.length).toBeGreaterThan(2000);
    const problems: string[] = [];
    for (const [w, h] of sizes) {
      const L = computeLayout(w, h);
      const controls = [L.buttons.left, L.buttons.right, L.buttons.go];
      const covers = { Left: L.buttons.left, Right: L.buttons.right, Jump: L.buttons.go, Home: L.home, Pause: L.pause, card: L.card };
      // The top row: star count, card, Pause and Home never overlap each other.
      const top = { stars: { x: 12, y: 12, w: L.panelW, h: 60 }, card: L.card, Pause: L.pause, Home: L.home };
      const topItems = Object.entries(top);
      topItems.forEach(([a, ra], i) => topItems.forEach(([b, rb], j) => { if (i < j && overlaps(ra, rb)) problems.push(`${w}x${h} ${a} overlaps ${b}`); }));
      if (L.pause.w < 80 || L.pause.h < 80) problems.push(`${w}x${h} Pause is under 80px`);
      for (const [name, c] of Object.entries(covers)) if (!onScreen(c, w, h)) problems.push(`${w}x${h} ${name} off screen`);
      for (const c of controls) if (c.w < 80 || c.h < 80) problems.push(`${w}x${h} a control is under 80px`);
      controls.forEach((a, i) => controls.forEach((b, j) => { if (i < j && overlaps(a, b)) problems.push(`${w}x${h} controls overlap`); }));
      for (const x of [-1, 0, 1]) {
        for (const lift of [0, JUMP_TOP]) {
          const r = runnerBox(L, x, lift);
          for (const [name, c] of Object.entries(covers)) if (overlaps(r, c)) problems.push(`${w}x${h} ${name} covers the runner in lane ${x} at height ${lift}`);
        }
        // A gate row is readable from the moment it shows until she reaches it.
        for (let z = 0; z <= GATE_AHEAD; z += 2) {
          for (const lane of [-1, 0, 1]) {
            const g = gateRect(L, x, lane, z);
            for (const [name, c] of Object.entries(covers)) if (overlaps(g, c)) problems.push(`${w}x${h} ${name} covers gate ${lane} at ${z} (runner lane ${x})`);
          }
        }
      }
    }
    expect(problems.slice(0, 12)).toEqual([]);
  });

  test('Jump sits right above Right, or right beside it when above would cover the play', () => {
    let beside = 0;
    for (const [w, h] of screenSizes()) {
      const { go, right } = computeLayout(w, h).buttons;
      const above = go.x === right.x && go.y < right.y && right.y - (go.y + go.h) <= 12.01;
      const next = go.y === right.y && go.x < right.x && right.x - (go.x + go.w) <= 12.01;
      expect(above || next, `${w}x${h}`).toBe(true);
      if (next) beside += 1;
    }
    // Both placements are really used.
    expect(beside).toBeGreaterThan(0);
    const desk = computeLayout(1280, 720).buttons;
    expect(desk.go.x).toBe(desk.right.x);
  });

  test('a tap on a gate picks that gate, even far away where tap margins overlap', () => {
    const problems: string[] = [];
    for (const [w, h] of [[390, 844], [844, 390], [768, 1024], [1280, 720], [320, 568]]) {
      const L = computeLayout(w, h);
      for (const x of [-1, 0, 1]) {
        for (let z = 0; z <= GATE_AHEAD; z += 1) {
          const rects = [-1, 0, 1].map((lane) => gateRect(L, x, lane, z));
          rects.forEach((r, i) => {
            for (const [fx, fy] of [[0.5, 0.35], [0.05, 0.5], [0.95, 0.5]]) {
              const got = gateAt(rects, r.x + r.w * fx, r.y + r.h * fy);
              if (got !== i) problems.push(`${w}x${h} z${z} lane ${x}: gate ${i} at ${fx},${fy} -> ${got}`);
            }
          });
          // Just outside a gate's outer edge still counts for it; far outside counts for nothing.
          expect(gateAt(rects, rects[2].x + rects[2].w + 4, rects[2].y + rects[2].h / 2)).toBe(2);
          expect(gateAt(rects, rects[0].x - 40, rects[0].y + rects[0].h / 2)).toBeNull();
        }
      }
    }
    expect(problems.slice(0, 8)).toEqual([]);
  });
});
