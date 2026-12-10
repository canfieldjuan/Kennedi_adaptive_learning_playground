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
    const tiny = zoomTarget(768, 1, false);
    const small = zoomTarget(768, 2, false);
    const medium = zoomTarget(768, 3, false);
    expect(tiny).toBeGreaterThan(small);
    expect(small).toBeGreaterThan(medium);
    const halfway = easeZoom(tiny, medium, 0.05);
    expect(halfway).toBeGreaterThan(medium);
    expect(halfway).toBeLessThan(tiny);
    expect(easeZoom(tiny, medium, 0)).toBe(tiny);
    expect(zoomTarget(768, 3, true)).toBeGreaterThan(medium);
  });

  test('mouse direction uses the drawn head position at a clipped world edge', () => {
    const head = { x: 18, y: 300 };
    const camera = cameraView(768, 510, head, 0.9);
    expect(camera.left).toBe(0);
    const headY = (head.y - camera.top) * camera.zoom;
    expect(screenDirection(camera, { x: 55, y: headY }, head)).toEqual(right);
    expect(screenDirection(camera, { x: 0, y: headY }, head)).toEqual(left);
    expect(screenDirection(camera, { x: 17, y: headY }, head)).toBeUndefined();
  });
});
