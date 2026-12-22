import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

const game = (page: Page) => page.getByRole('link', { name: 'Sparkle Snakes 3D', exact: true });
const home = (page: Page) => page.getByRole('link', { name: 'Home', exact: true });

async function returnHome(page: Page) {
  await home(page).tap();
  await expect(page).toHaveURL('/#home');
  await expect(game(page)).toBeVisible();
}

test('Home launches the 3D game separately and returns with the chosen skin', async ({ page }) => {
  const models: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('.glb')) models.push(request.url());
  });
  await page.goto('/#home');
  await expect(page.getByRole('link', { name: 'Sparkle Snakes', exact: true }))
    .toHaveAttribute('href', 'sparkle-snakes/index.html');
  await expect(game(page)).toBeInViewport({ ratio: 1 });
  expect(models).toEqual([]);
  await game(page).tap();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 15000 });
  expect(models.length).toBeGreaterThan(0);
  await expect(page.locator('#stats')).toBeHidden();
  await page.getByRole('button', { name: 'Orchid' }).tap();
  await page.waitForTimeout(2200);
  expect(await page.evaluate(() => JSON.parse(localStorage.lp_session_clock).played_ms)).toBe(0);
  await page.locator('#play').tap();
  await expect(page.locator('#levels .player')).toBeVisible();
  await expect(home(page)).toBeHidden();
  await page.getByRole('button', { name: 'Pause' }).tap();
  // Include the normally touch-transparent label in the stacking check.
  const pauseCoversLevel = await page.locator('#levels .player').evaluate((tag) => {
    const box = tag.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    tag.style.pointerEvents = 'auto';
    const top = document.elementFromPoint(x, y);
    tag.style.removeProperty('pointer-events');
    return Boolean(top?.closest('#rest'));
  });
  expect(pauseCoversLevel).toBe(true);
  await returnHome(page);

  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(game(page)).toBeInViewport({ ratio: 1 });
  await game(page).tap();
  await expect(page.getByRole('button', { name: 'Orchid' })).toHaveAttribute('aria-pressed', 'true');
  await returnHome(page);
});

test('an exhausted Playground session offers Home instead of starting 3D', async ({ page }) => {
  await page.goto('/#home');
  await page.evaluate(() => {
    localStorage.lp_parent_settings = JSON.stringify({ session_limit_minutes: 1 });
    localStorage.lp_session_clock = JSON.stringify({ played_ms: 60000, last_played_at: Date.now() });
  });
  await game(page).tap();
  await expect(page.getByText('Time for a break', { exact: true })).toBeVisible();
  await expect(page.locator('#play')).toBeHidden();
  await returnHome(page);
});

test('a failed 3D model load still leaves a way Home', async ({ page }) => {
  // Let Vite serve its URL module. Only the binary model should fail.
  await page.route('**/*.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto('/#home');
  await game(page).tap();
  await expect(page.getByText(/Could not open the lagoon/)).toBeVisible({ timeout: 15000 });
  await returnHome(page);
});
