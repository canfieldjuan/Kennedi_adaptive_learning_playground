import { describe, expect, test } from 'vitest';
import { cameraView, easeZoom, screenDirection, turnToward, unitDirection, zoomTarget } from '../../src/modules/hungry-worm/worm-motion';

const right = { x: 1, y: 0 };
const left = { x: -1, y: 0 };
const up = { x: 0, y: -1 };

describe('Hungry Worm steering and camera', () => {
  test('no input keeps the last heading and a short turn can reach its target', () => {
    expect(unitDirection({ x: 0, y: 0 })).toBeUndefined();
    expect(unitDirection({ x: -4, y: 0 })).toEqual(left);
    expect(turnToward(up, undefined, 1, 0.05)).toEqual(up);
    expect(turnToward(right, unitDirection({ x: 2, y: 1 }), 1, 0.05)).toEqual(unitDirection({ x: 2, y: 1 }));
  });

  test('a grown Pip turns wider and can complete a reversal', () => {
    const tiny = turnToward(right, left, 1, 0.05);
    const medium = turnToward(right, left, 3, 0.05);
    expect(tiny.x).toBeLessThan(medium.x);
    let heading = medium;
    for (let step = 0; step < 8; step++) heading = turnToward(heading, left, 3, 0.05);
    expect(heading).toEqual(left);
  });

  test('camera zoom eases out as Pip grows, with a smaller change in reduced motion', () => {
    const tiny = zoomTarget(768, 0, false);
    const small = zoomTarget(768, 4, false);
    const medium = zoomTarget(768, 7, false);
    expect(tiny).toBeGreaterThan(small);
    expect(small).toBeGreaterThan(medium);
    const halfway = easeZoom(tiny, medium, 0.05);
    expect(halfway).toBeGreaterThan(medium);
    expect(halfway).toBeLessThan(tiny);
    expect(easeZoom(tiny, medium, 0)).toBe(tiny);
    expect(zoomTarget(768, 7, true)).toBeGreaterThan(medium);
  });

  test('mouse steering keeps the centered head when Pip crosses a seam into negative coordinates', () => {
    const head = { x: -18, y: -300 };
    const camera = cameraView(768, 510, head, 0.9);
    expect(camera.left).toBeCloseTo(head.x - 768 / 1.8);
    expect(camera.top).toBeCloseTo(head.y - 510 / 1.8);
    const east = screenDirection(camera, { x: 410, y: 255 }, head);
    const west = screenDirection(camera, { x: 350, y: 255 }, head);
    expect(east?.x).toBeCloseTo(1);
    expect(east?.y).toBeCloseTo(0);
    expect(west?.x).toBeCloseTo(-1);
    expect(west?.y).toBeCloseTo(0);
    expect(screenDirection(camera, { x: 384, y: 255 }, head)).toBeUndefined();
  });

  test('continued growth past Giant reveals more meadow while keeping Pip legible', () => {
    const giant = zoomTarget(390, 19, false);
    expect(zoomTarget(390, 35, false)).toBeLessThan(giant);
    expect(zoomTarget(390, 100, false)).toBeLessThan(zoomTarget(390, 35, false));
    expect(zoomTarget(390, 1_000_000, false) * 40 * 2).toBeGreaterThan(32);
    const regularScaleAfterGiant = zoomTarget(390, 100, false) / giant;
    const reducedScaleAfterGiant = zoomTarget(390, 100, true) / zoomTarget(390, 19, true);
    expect(reducedScaleAfterGiant).toBeGreaterThan(regularScaleAfterGiant);
    expect(reducedScaleAfterGiant).toBeLessThan(1);
  });
});
