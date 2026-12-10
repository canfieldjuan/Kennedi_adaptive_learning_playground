import { expect, test, type Page } from '@playwright/test';

type Debug = { advance(seconds: number): void; model(): { t: number } };

const SIZES = [
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'phone landscape', width: 844, height: 390, touch: true },
  { name: 'tablet portrait', width: 768, height: 1024, touch: true },
  { name: 'tablet landscape', width: 1024, height: 768, touch: true },
  { name: 'desktop', width: 1280, height: 720, touch: false },
];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function advance(page: Page, seconds: number): Promise<void> {
  await page.evaluate((s) => (window as unknown as { __learningRunner: Debug }).__learningRunner.advance(s), seconds);
}

async function toReadyStop(page: Page): Promise<void> {
  const game = page.getByRole('main', { name: 'Learning Runner' });
  for (let i = 0; i < 40 && (await game.getAttribute('data-stop')) !== 'ready'; i += 1) {
    await advance(page, 0.5);
    await page.waitForTimeout(20);
  }
  await expect(game).toHaveAttribute('data-stop', 'ready');
}

/** Index of the wall that takes a tap at (x, y), or -1 when something else does. */
async function wallAt(page: Page, x: number, y: number): Promise<number> {
  return page.evaluate(([px, py]) => {
    const wall = document.elementFromPoint(px, py)?.closest('.runner-wall');
    return wall ? [...document.querySelectorAll('.runner-wall')].indexOf(wall) : -1;
  }, [x, y]);
}

async function finishRun(page: Page): Promise<void> {
  const game = page.getByRole('main', { name: 'Learning Runner' });
  for (let n = 1; n <= 5; n += 1) {
    await toReadyStop(page);
    const { right } = await wallIndexes(page);
    await page.locator('.runner-wall').nth(right).click();
    await expect(game).toHaveAttribute('data-right', String(n));
    await advance(page, 1.5);
  }
  await advance(page, 6);
  await expect(game).toHaveAttribute('data-phase', 'finished');
}

async function wallIndexes(page: Page): Promise<{ right: number; wrong: number }> {
  const right = Number(await page.getByRole('main', { name: 'Learning Runner' }).getAttribute('data-answer'));
  return { right, wrong: (right + 1) % 3 };
}

test('home opens Learning Runner and its Home link goes back', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#home');
  await page.getByRole('link', { name: 'Learning Runner' }).click();
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toBeVisible();
  await expect(game).toHaveAttribute('data-phase', 'running');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Hungry Worm' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const size of SIZES) {
  test(`${size.name}: big walls, a wrong tap dims one, a right tap counts`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.goto('/?seed=7#learning-runner');
    const game = page.getByRole('main', { name: 'Learning Runner' });
    await toReadyStop(page);

    const walls = page.locator('.runner-wall');
    for (let i = 0; i < 3; i += 1) {
      const box = (await walls.nth(i).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(size.width * 0.28 - 1);
      expect(box.height).toBeGreaterThanOrEqual(size.height * 0.3);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }
    for (const name of ['Left', 'Right', 'Go']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(80);
      expect(box.height).toBeGreaterThanOrEqual(80);
    }
    // Nothing covers a wall: its middle and all four corners take the tap.
    for (let i = 0; i < 3; i += 1) {
      const box = (await walls.nth(i).boundingBox())!;
      for (const [fx, fy] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
        expect(await wallAt(page, box.x + box.width * fx, box.y + box.height * fy), `wall ${i} at ${fx},${fy}`).toBe(i);
      }
    }

    const { right, wrong } = await wallIndexes(page);
    const tap = (i: number) => (size.touch ? walls.nth(i).tap() : walls.nth(i).click());
    await tap(wrong);
    await expect(game).toHaveAttribute('data-wrongs', '1');
    await expect(walls.nth(wrong)).toHaveAttribute('data-state', 'out');
    await expect(walls.nth(wrong)).toBeDisabled();
    await expect(game).toHaveAttribute('data-right', '0');
    await advance(page, 1);
    await expect(game).toHaveAttribute('data-stop', 'ready');
    await tap(right);
    await expect(game).toHaveAttribute('data-right', '1');
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('turning the tablet mid-question keeps every wall on screen and tappable', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto('/?seed=3#learning-runner');
  await toReadyStop(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(100);
  const walls = page.locator('.runner-wall');
  for (let i = 0; i < 3; i += 1) {
    const box = (await walls.nth(i).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(1024);
    expect(box.y + box.height).toBeLessThanOrEqual(768);
    expect(box.height).toBeGreaterThanOrEqual(768 * 0.3);
  }
  const { right } = await wallIndexes(page);
  await walls.nth(right).tap();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveAttribute('data-right', '1');
  await context.close();
});

test('arrow keys and Enter pick the wall in her lane', async ({ page }) => {
  await page.goto('/?seed=9#learning-runner');
  await toReadyStop(page);
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await page.keyboard.press('ArrowLeft');
  await expect(game).toHaveAttribute('data-lane', '-1');
  await page.keyboard.press('Enter');
  const right = Number(await game.getAttribute('data-answer'));
  if (right === 0) await expect(game).toHaveAttribute('data-right', '1');
  else await expect(game).toHaveAttribute('data-wrongs', '1');
});

test('five right answers finish the run, store the next step, and Run again uses it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=5#learning-runner');
  await page.evaluate(() => window.localStorage.removeItem('learning-runner.ladder-step'));
  await page.reload();
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toHaveAttribute('data-step', '0');
  await finishRun(page);
  await expect(page.getByRole('button', { name: 'Run again' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' }).last()).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('learning-runner.ladder-step'))).toBe('1');
  await advance(page, 30);
  await expect(game).toHaveAttribute('data-stop', 'none');
  await page.getByRole('button', { name: 'Run again' }).click();
  await expect(game).toHaveAttribute('data-phase', 'running');
  await expect(game).toHaveAttribute('data-step', '1');
  await expect(game).toHaveAttribute('data-right', '0');
  expect(errors).toEqual([]);
});

test('a hidden tab pauses the run', async ({ page }) => {
  await page.goto('/?seed=2#learning-runner');
  await page.waitForTimeout(300);
  const clock = () => page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.model().t);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const before = await clock();
  await page.waitForTimeout(800);
  expect(await clock()).toBe(before);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(clock).toBeGreaterThan(before + 0.2);
});

test('Enter on a focused Home link goes home, during the run and on the finish screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=9#learning-runner');
  await page.locator('a.runner-home').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Hungry Worm' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveCount(0);

  await page.goto('/?seed=5#learning-runner');
  await finishRun(page);
  await page.locator('a.runner-finish__home').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Hungry Worm' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
