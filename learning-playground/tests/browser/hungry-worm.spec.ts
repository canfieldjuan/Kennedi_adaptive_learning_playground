import { expect, test } from '@playwright/test';

test('the child home opens the roaming arena for keyboard play', async ({ page }) => {
  await page.goto('/#home');
  await page.getByRole('link', { name: 'Hungry Worm' }).click();
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  await expect(arena).toBeVisible();
  await expect(arena).toBeFocused();
  await expect(page.getByText('Red glow means a bonk.')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect.poll(async () => Number(await arena.getAttribute('data-x'))).toBeGreaterThan(810);
  await page.keyboard.up('ArrowRight');
  await expect.poll(async () => Number(await arena.getAttribute('data-snacks'))).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Playground' }).click();
  await expect(page.getByRole('link', { name: 'Math', exact: true })).toBeVisible();
});

test('a big worm boings immediately and recovery keeps earned snacks', async ({ page }) => {
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const oscillator = create.call(this);
      oscillator.addEventListener('ended', () => document.documentElement.setAttribute('data-boing-played', 'true'));
      return oscillator;
    };
  });
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  await page.keyboard.down('ArrowRight');
  const status = page.getByRole('status');
  await expect(status).toHaveText('Boing!');
  const tucked = Number(await arena.getAttribute('data-length'));
  const earned = Number(await arena.getAttribute('data-snacks'));
  expect(earned).toBeGreaterThan(0);
  await page.keyboard.up('ArrowRight');
  const contact = Number(await arena.getAttribute('data-x'));
  await page.keyboard.down('ArrowLeft');
  await expect.poll(async () => Number(await arena.getAttribute('data-x'))).toBeLessThan(contact - 12);
  await page.keyboard.up('ArrowLeft');
  await expect(arena).toHaveAttribute('data-length', String(tucked + 1));
  await expect(arena).toHaveAttribute('data-snacks', String(earned));
  await expect(status).toBeEmpty();
  await expect(page.locator('html')).toHaveAttribute('data-boing-played', 'true');
});

test('on a phone a touch drag steers, and releasing it lets Pip stop', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const device = await context.newCDPSession(page);
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  const box = (await arena.boundingBox())!;
  const { x, y } = { x: box.x + 95, y: box.y + box.height - 90 };
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 50, y }] });
  await expect.poll(async () => Number(await arena.getAttribute('data-x'))).toBeGreaterThan(800);
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(arena.locator('.worm-stick--held')).toHaveCount(0);
  const stopped = await arena.getAttribute('data-x');
  await expect.poll(() => arena.getAttribute('data-x')).toBe(stopped);
  await context.close();
});

test('eating snacks increases the painted width and length of Pip', async ({ page }) => {
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  const canvas = arena.locator('canvas');
  const paintedWidth = () => canvas.evaluate(canvas => {
    const board = canvas as HTMLCanvasElement;
    const x = Math.floor(board.width / 2);
    const y = Math.floor(board.height / 2);
    const pixels = board.getContext('2d')!.getImageData(x, y - 36, 1, 72).data;
    const rows: number[] = [];
    for (let offset = 0; offset < pixels.length; offset += 4) {
      if (pixels[offset] === 252 && pixels[offset + 1] === 154 && pixels[offset + 2] === 211) {
        rows.push(offset / 4);
      }
    }
    return rows.length ? rows.at(-1)! - rows[0] + 1 : 0;
  });
  await expect(arena).toHaveAttribute('data-length', '6');
  await expect.poll(paintedWidth).toBeGreaterThan(0);
  const initialWidth = await paintedWidth();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.snacks) >= 2);
  await page.keyboard.up('ArrowRight');
  await expect.poll(async () => Number(await arena.getAttribute('data-length'))).toBeGreaterThanOrEqual(8);
  await expect.poll(paintedWidth).toBeGreaterThan(initialWidth + 3);
});

test('touch play unlocks bugs and then tiny worms', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  const device = await context.newCDPSession(page);
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  await expect(page.getByText('Tiny · 0 snacks')).toBeVisible();
  await expect(page.getByText('Fruit first.')).toBeVisible();
  const bugs = Number(await arena.getAttribute('data-bugs'));
  const worms = Number(await arena.getAttribute('data-tiny-worms'));
  const box = (await arena.boundingBox())!;
  const x = box.x + 95;
  const y = box.y + box.height - 115;
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 51, y }] });
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.x) >= 914);
  await expect(page.getByText('Bugs are snacks now.')).toBeVisible();
  await expect(arena).toHaveAttribute('data-bugs', String(bugs));

  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 50 }] });
  await expect.poll(async () => Number(await arena.getAttribute('data-bugs'))).toBeLessThan(bugs);
  await expect(page.getByText('Tiny worms are snacks now.')).toBeVisible();
  await expect.poll(async () => Number(await arena.getAttribute('data-tiny-worms'))).toBeLessThan(worms);
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(arena).toHaveAttribute('data-tier', 'Medium');
  await context.close();
});
