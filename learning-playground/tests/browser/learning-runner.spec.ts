import { expect, test, type Page } from '@playwright/test';

type Rect = { x: number; y: number; w: number; h: number };
type Model = {
  t: number; dist: number; speed: number; bumps: number; step: number; resting: boolean;
  player: { x: number; target: number; h: number; jumping: boolean };
  gate: { at: number; shown: boolean; question: { correctIndex: number; answer: string | number } };
  objects: Array<{ type: string; at: number; lane: number; resolved: boolean }>;
};
type Debug = { advance(seconds: number): void; model(): Model; gateRects(): Array<Rect | null>; freeze(on: boolean): void };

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

/** Run until the next gate row is on the track; returns the right gate's index. */
async function toGateRow(page: Page): Promise<number> {
  const game = page.getByRole('main', { name: 'Learning Runner' });
  // Step in the page until the row shows, so it stops right there (the attributes lag a frame).
  await page.evaluate(() => {
    const d = (window as unknown as { __learningRunner: Debug }).__learningRunner;
    const before = d.model().gate.shown ? d.model().gate.at : -1;
    for (let i = 0; i < 60 * 40; i += 1) {
      const g = d.model().gate;
      if (g.shown && g.at !== before) return;
      d.advance(1 / 60);
    }
  });
  await expect(game).not.toHaveAttribute('data-gate', 'none');
  await page.waitForTimeout(50);
  return Number(await game.getAttribute('data-answer'));
}

/** Press Left/Right until she is in `lane` (-1..1). */
async function steerWithButtons(page: Page, lane: number, tap: boolean): Promise<void> {
  const game = page.getByRole('main', { name: 'Learning Runner' });
  for (let i = 0; i < 3; i += 1) {
    const now = Number(await game.getAttribute('data-lane'));
    if (now === lane) break;
    const button = page.getByRole('button', { name: now < lane ? 'Right' : 'Left', exact: true });
    await (tap ? button.tap() : button.click());
    await expect(game).not.toHaveAttribute('data-lane', String(now));
  }
  await expect(game).toHaveAttribute('data-lane', String(lane));
}

/** Run through the next row's right gate, steering with the keyboard inside the page. */
async function runThroughRight(page: Page): Promise<void> {
  await page.evaluate(() => {
    const d = (window as unknown as { __learningRunner: Debug }).__learningRunner;
    const key = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    const before = d.model().gate.at;
    for (let i = 0; i < 4000 && d.model().gate.at === before; i += 1) {
      const m = d.model();
      if (m.gate.shown) {
        const want = m.gate.question.correctIndex - 1;
        if (m.player.target < want) key('ArrowRight');
        else if (m.player.target > want) key('ArrowLeft');
      }
      d.advance(1 / 20);
    }
  });
}

test('home opens Learning Runner and its Home link goes back', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#home');
  await page.getByRole('link', { name: 'Learning Runner' }).click();
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toBeVisible();
  await expect(game).toHaveAttribute('data-resting', 'false');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Hungry Worm' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const size of SIZES) {
  test(`${size.name}: never stops; a wrong gate costs nothing and glows next time; the right gate counts`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.goto('/?seed=7#learning-runner');
    const game = page.getByRole('main', { name: 'Learning Runner' });
    for (const name of ['Left', 'Right', 'Jump']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(80);
      expect(box.height).toBeGreaterThanOrEqual(80);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }

    let right = await toGateRow(page);
    await steerWithButtons(page, ((right + 1) % 3) - 1, size.touch);
    await advance(page, 8);
    await expect(game).toHaveAttribute('data-wrongs', '1');
    await expect(game).toHaveAttribute('data-right', '0');
    const speed = await page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.model().speed);
    expect(speed).toBeGreaterThan(3);

    right = await toGateRow(page);
    await expect(game).toHaveAttribute('data-hint', 'true');
    await steerWithButtons(page, right - 1, size.touch);
    await advance(page, 8);
    await expect(game).toHaveAttribute('data-right', '1');
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('tapping a gate steers her into its lane', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto('/?seed=4#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.freeze(true));
  await toGateRow(page);
  await advance(page, 3);
  for (const lane of [-1, 1, 0]) {
    await page.waitForTimeout(60);
    const r = await page.evaluate((i) => (window as unknown as { __learningRunner: Debug }).__learningRunner.gateRects()[i], lane + 1);
    expect(r).not.toBeNull();
    await page.touchscreen.tap(r!.x + r!.w / 2, r!.y + r!.h * 0.35);
    await expect(game).toHaveAttribute('data-lane', String(lane));
    // Let the camera follow her before reading the next gate.
    await advance(page, 0.6);
  }
  await context.close();
});

test('Space jumps, and a jump in time clears a hurdle', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=11#learning-runner');
  const result = await page.evaluate(() => {
    const d = (window as unknown as { __learningRunner: Debug }).__learningRunner;
    const key = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    let cleared = 0;
    let jumped = false;
    for (let i = 0; i < 60 * 20; i += 1) {
      const m = d.model();
      const lane = Math.round(m.player.x);
      const ahead = m.objects.find((o) => o.type === 'hurdle' && !o.resolved && o.lane === lane && o.at - m.dist > 0 && o.at - m.dist < 2.8);
      if (ahead) { key('Space'); jumped ||= d.model().player.jumping; }
      const before = m.objects.filter((o) => o.type === 'hurdle' && o.resolved && o.lane === lane).length;
      d.advance(1 / 20);
      cleared += Math.max(0, d.model().objects.filter((o) => o.type === 'hurdle' && o.resolved && o.lane === lane).length - before);
    }
    return { cleared, jumped, bumps: d.model().bumps };
  });
  expect(result.jumped).toBe(true);
  expect(result.cleared).toBeGreaterThan(0);
  expect(result.bumps).toBe(0);
  expect(errors).toEqual([]);
});

test('five right gates move her up a stage: the scenery changes and the stage is remembered', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=5#learning-runner');
  await page.evaluate(() => window.localStorage.removeItem('learning-runner.ladder-step'));
  await page.reload();
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toHaveAttribute('data-step', '0');
  await expect(game).toHaveAttribute('data-scene', 'meadow');
  for (let n = 1; n <= 5; n += 1) {
    await runThroughRight(page);
    await expect(game).toHaveAttribute('data-right', String(n));
  }
  await expect(game).toHaveAttribute('data-step', '1');
  await expect(game).toHaveAttribute('data-scene', 'beach');
  expect(await page.evaluate(() => window.localStorage.getItem('learning-runner.ladder-step'))).toBe('1');
  // No finish: nothing to dismiss, and she keeps running.
  await expect(page.getByRole('button', { name: 'Run again' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Jump', exact: true })).toBeVisible();
  await page.reload();
  await expect(game).toHaveAttribute('data-step', '1');
  await expect(game).toHaveAttribute('data-scene', 'beach');
  expect(errors).toEqual([]);
});

test('a letter row spells her name: K E N N E D I, one gate row per letter, then back to the mix', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=3#learning-runner');
  await page.evaluate(() => window.localStorage.setItem('learning-runner.ladder-step', '4'));
  await page.reload();
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toHaveAttribute('data-step', '4');
  for (let i = 0; i < 20 && (await game.getAttribute('data-spell')) !== '0'; i += 1) {
    await toGateRow(page);
    if ((await game.getAttribute('data-spell')) === '0') break;
    await runThroughRight(page);
  }
  const letters: string[] = [];
  for (let at = 0; at < 7; at += 1) {
    if (at > 0) await toGateRow(page);
    await expect(game).toHaveAttribute('data-spell', String(at));
    await expect(game).toHaveAttribute('data-kind', 'letter');
    letters.push(await page.evaluate(() => String((window as unknown as { __learningRunner: Debug }).__learningRunner.model().gate.question.answer)));
    await expect(page.getByRole('status')).toHaveText(`Find letter ${letters.at(-1)}`);
    await runThroughRight(page);
  }
  expect(letters.join('')).toBe('KENNEDI');
  await toGateRow(page);
  await expect(game).not.toHaveAttribute('data-kind', 'letter');
  await expect(game).toHaveAttribute('data-spell', '');
  expect(errors).toEqual([]);
});

test('at the parent session limit she slows to a quiet stop with only Home, also after coming back', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#home');
  await page.evaluate(() => window.localStorage.setItem('lp_parent_settings', JSON.stringify({ session_limit_minutes: 0.03 })));
  await page.goto('/?seed=3#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toHaveAttribute('data-resting', 'true', { timeout: 5000 });
  for (const name of ['Left', 'Right', 'Jump', 'Pause']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await advance(page, 5);
  const m = await page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.model());
  expect(m.speed).toBe(0);
  await expect(game).toHaveAttribute('data-gate', 'none');
  await page.getByRole('link', { name: 'Home' }).click();
  await page.getByRole('link', { name: 'Learning Runner' }).click();
  await expect(game).toHaveAttribute('data-resting', 'true');
  await expect(page.getByRole('button', { name: 'Jump', exact: true })).toBeHidden();
  await page.evaluate(() => window.localStorage.removeItem('lp_parent_settings'));
  expect(errors).toEqual([]);
});

test('Pause stops everything until Play; Play carries on and says the prompt again', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=2#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  const clock = () => page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.model().t);
  await expect(game).not.toHaveAttribute('data-gate', 'none', { timeout: 15000 });
  const lane = await game.getAttribute('data-lane');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(game).toHaveAttribute('data-paused', 'true');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  for (const name of ['Left', 'Right', 'Jump']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Paused');
  const before = await clock();
  await page.keyboard.press(lane === '-1' ? 'ArrowRight' : 'ArrowLeft');
  await page.keyboard.press('KeyW');
  await page.waitForTimeout(800);
  expect(await clock()).toBe(before);
  await expect(game).toHaveAttribute('data-lane', lane!);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(game).toHaveAttribute('data-paused', 'false');
  await expect(page.getByRole('status')).toHaveText(/^Find /);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeHidden();
  for (const name of ['Left', 'Right', 'Jump']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await expect.poll(clock).toBeGreaterThan(before + 0.2);
  expect(errors).toEqual([]);
});

test('P and Escape pause and resume; tapping Pause again resumes too', async ({ page }) => {
  await page.goto('/?seed=2#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyP');
  await expect(game).toHaveAttribute('data-paused', 'true');
  await page.keyboard.press('Escape');
  await expect(game).toHaveAttribute('data-paused', 'false');
  await page.keyboard.press('Escape');
  await expect(game).toHaveAttribute('data-paused', 'true');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(game).toHaveAttribute('data-paused', 'false');
});

test('her own pause holds when the tab comes back, and Home still works while paused', async ({ page }) => {
  await page.goto('/?seed=2#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  const clock = () => page.evaluate(() => (window as unknown as { __learningRunner: Debug }).__learningRunner.model().t);
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  await setHidden(false);
  const before = await clock();
  await page.waitForTimeout(800);
  expect(await clock()).toBe(before);
  await expect(game).toHaveAttribute('data-paused', 'true');
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/#home$/);
  await expect(page.getByRole('link', { name: 'Learning Runner' })).toBeVisible();
});

test('if the session limit passes during a pause, Play leads to the quiet stop', async ({ page }) => {
  await page.goto('/#home');
  await page.evaluate(() => window.localStorage.setItem('lp_parent_settings', JSON.stringify({ session_limit_minutes: 0.03 })));
  await page.goto('/?seed=3#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(game).toHaveAttribute('data-resting', 'true', { timeout: 5000 });
  await expect(game).toHaveAttribute('data-paused', 'true');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(game).toHaveAttribute('data-paused', 'false');
  for (const name of ['Left', 'Right', 'Jump', 'Pause']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Time for a break');
  await page.evaluate(() => window.localStorage.removeItem('lp_parent_settings'));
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

test('Enter on the focused Home link goes home', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?seed=9#learning-runner');
  await page.locator('a.runner-home').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Hungry Worm' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
