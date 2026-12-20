/**
 * The parent's session limit stops every game
 * (docs/work-contracts/session-limit-every-game.md). Each test sets a very
 * low limit (0.05 min = 3 s of play).
 */
import { expect, test, type Page } from '@playwright/test';

const LIMIT = { session_limit_minutes: 0.05 };
const breakScreen = (page: Page) => page.getByRole('main', { name: 'Time for a break' });

async function setLimit(page: Page, clock?: { played_ms: number; last_played_at: number }): Promise<void> {
  await page.goto('/#home');
  await page.evaluate(([settings, c]) => {
    localStorage.setItem('lp_parent_settings', JSON.stringify(settings));
    if (c) localStorage.setItem('lp_session_clock', JSON.stringify(c));
    else localStorage.removeItem('lp_session_clock');
  }, [LIMIT, clock ?? null] as const);
  // The app reads the limit when it loads.
  await page.reload();
}

/** A session whose play time is already past the limit. */
async function pastLimit(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await setLimit(page, { played_ms: 10_000, last_played_at: now });
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

for (const [name, hash] of [
  ['a tap-choice activity', '#activity/math-count-stars-three'],
  ['Hungry Worm', '#hungry-worm'],
  ['the video vault', '#activity/video-vault'],
] as const) {
  test(`at the limit, ${name} ends and the break screen appears`, async ({ page }) => {
    const errors = watchErrors(page);
    await setLimit(page);
    await page.goto(`/${hash}`);
    await expect(breakScreen(page)).toHaveCount(0);
    await expect(breakScreen(page)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: 'Time for a break!' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Home' })).toBeVisible();
    // The game is gone: nothing but the break screen in the app, no video.
    await expect(page.locator('#app > *')).toHaveCount(1);
    await expect(page.locator('video')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('the break screen Home button is big and goes Home; Home itself still works', async ({ page }) => {
  await pastLimit(page);
  await page.goto('/#hungry-worm');
  const home = page.getByRole('link', { name: 'Home' });
  const box = await home.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(80);
  expect(box!.height).toBeGreaterThanOrEqual(80);
  await home.click();
  await expect(page).toHaveURL(/#home$/);
  await expect(breakScreen(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Learning Runner' })).toBeVisible();
});

test('after the limit, a game tapped from Home opens the break screen', async ({ page }) => {
  await pastLimit(page);
  await page.goto('/#home');
  await page.locator('a[href="#hungry-worm"]').click();
  await expect(breakScreen(page)).toBeVisible();
  await expect(page.locator('#app > *')).toHaveCount(1);
});

test('the parent area stays reachable after the limit', async ({ page }) => {
  await pastLimit(page);
  await page.goto('/#parent');
  await expect(breakScreen(page)).toHaveCount(0);
  await expect(page.locator('#app')).not.toBeEmpty();
});

test('a reload keeps the session: the game still opens the break screen', async ({ page }) => {
  await setLimit(page);
  await page.goto('/#hungry-worm');
  await expect(breakScreen(page)).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(breakScreen(page)).toBeVisible();
  const played = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock')!).played_ms);
  expect(played).toBeGreaterThanOrEqual(3_000);
});

test('Home does not use up play time', async ({ page }) => {
  await setLimit(page);
  await page.goto('/#home');
  await page.waitForTimeout(5_000);
  const played = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock') ?? '{"played_ms":0}').played_ms);
  expect(played).toBe(0);
  await page.goto('/#hungry-worm');
  await page.waitForTimeout(1_000);
  await expect(breakScreen(page)).toHaveCount(0);
});

test('an hour without play starts a new session; under an hour does not', async ({ page }) => {
  const now = await (async () => { await page.goto('/#home'); return page.evaluate(() => Date.now()); })();
  await setLimit(page, { played_ms: 10_000, last_played_at: now - 59 * 60_000 });
  await page.goto('/#hungry-worm');
  await expect(breakScreen(page)).toBeVisible();

  await setLimit(page, { played_ms: 10_000, last_played_at: now - 61 * 60_000 });
  await page.goto('/#hungry-worm');
  await page.waitForTimeout(1_000);
  await expect(breakScreen(page)).toHaveCount(0);
  const played = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock')!).played_ms);
  expect(played).toBeLessThan(3_000);
});

test('the Learning Runner keeps its own quiet stop, not the break screen', async ({ page }) => {
  await pastLimit(page);
  await page.goto('/?seed=3#learning-runner');
  const game = page.getByRole('main', { name: 'Learning Runner' });
  await expect(game).toHaveAttribute('data-resting', 'true', { timeout: 5_000 });
  await expect(breakScreen(page)).toHaveCount(0);
});

test('a break screen left open unlocks after an hour without play, with no reload', async ({ page }) => {
  await page.clock.install();
  await setLimit(page);
  await page.goto('/#hungry-worm');
  await expect(breakScreen(page)).toBeVisible({ timeout: 10_000 });
  await page.clock.fastForward('59:00');
  await page.locator('a.break-screen__home').click();
  await page.locator('a[href="#hungry-worm"]').click();
  await expect(breakScreen(page)).toBeVisible();
  await page.clock.fastForward('02:00');
  await page.locator('a.break-screen__home').click();
  await page.locator('a[href="#hungry-worm"]').click();
  await expect(page.getByRole('group', { name: 'Hungry Worm arena' })).toBeVisible();
  await expect(breakScreen(page)).toHaveCount(0);
});

test('the resting Learning Runner does not count as play', async ({ page }) => {
  await pastLimit(page);
  await page.goto('/?seed=3#learning-runner');
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveAttribute('data-resting', 'true', { timeout: 5_000 });
  const clock = () => page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock')!));
  const before = await clock();
  await page.waitForTimeout(2_500);
  expect(await clock()).toEqual(before);
});

test('the resting Learning Runner still does not count after the hour resets the session', async ({ page }) => {
  await page.clock.install();
  await pastLimit(page);
  await page.goto('/?seed=3#learning-runner');
  await expect(page.getByRole('main', { name: 'Learning Runner' })).toHaveAttribute('data-resting', 'true', { timeout: 5_000 });
  await page.clock.fastForward('01:01:00');
  await page.waitForTimeout(3_000);
  const played = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock')!).played_ms);
  expect(played).toBe(0);
});

test.describe('Sparkle Snakes', () => {
  const breakPanel = (page: Page) => page.getByRole('dialog', { name: 'Time for a break' });

  test('stops the round at the limit and shows the break message with Home', async ({ page }) => {
    const errors = watchErrors(page);
    await setLimit(page);
    await page.goto('/sparkle-snakes/index.html?test');
    await expect(breakPanel(page)).toBeHidden();
    await page.getByRole('button', { name: 'Play' }).first().click();
    await expect(breakPanel(page)).toBeVisible({ timeout: 10_000 });
    // It shares the app's clock.
    const played = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock')!).played_ms);
    expect(played).toBeGreaterThanOrEqual(3_000);
    // The round is frozen behind the break message: nothing moves, nothing ends it.
    const state = () => page.evaluate(() => {
      const g = (window as unknown as { __ss: { G: { phase: string; her: { segs: { x: number; y: number }[] } } } }).__ss.G;
      return { phase: g.phase, x: g.her.segs[0].x, y: g.her.segs[0].y };
    });
    const frozen = await state();
    expect(frozen.phase).toBe('break');
    await page.waitForTimeout(1_500);
    expect(await state()).toEqual(frozen);
    await expect(breakPanel(page)).toBeVisible();
    await breakPanel(page).getByRole('button', { name: 'Home' }).click();
    await expect(page).toHaveURL(/#home$/);
    expect(errors).toEqual([]);
  });

  test('still stops at the limit when storage refuses the clock', async ({ page }) => {
    await setLimit(page);
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === 'lp_session_clock') throw new DOMException('full', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await page.goto('/sparkle-snakes/index.html');
    await page.getByRole('button', { name: 'Play' }).first().click();
    await expect(breakPanel(page)).toBeVisible({ timeout: 10_000 });
  });

  test('opened after the limit (reached in the app), it shows the break message and will not start', async ({ page }) => {
    await setLimit(page);
    await page.goto('/#hungry-worm');
    await expect(breakScreen(page)).toBeVisible({ timeout: 10_000 });
    await page.goto('/sparkle-snakes/index.html');
    await expect(breakPanel(page)).toBeVisible();
  });

  test('time played in Sparkle Snakes counts in the app, and the menu does not count', async ({ page }) => {
    await setLimit(page);
    await page.goto('/sparkle-snakes/index.html');
    await page.waitForTimeout(3_000);
    const menuPlayed = await page.evaluate(() => JSON.parse(localStorage.getItem('lp_session_clock') ?? '{"played_ms":0}').played_ms);
    expect(menuPlayed).toBe(0);
    await page.getByRole('button', { name: 'Play' }).first().click();
    await expect(breakPanel(page)).toBeVisible({ timeout: 10_000 });
    await page.goto('/#activity/math-count-stars-three');
    await expect(breakScreen(page)).toBeVisible();
  });
});
