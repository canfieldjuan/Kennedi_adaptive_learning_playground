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

test('touch release keeps Pip moving and Pause freezes the arena', async ({ browser }) => {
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
  const released = Number(await arena.getAttribute('data-x'));
  await expect.poll(async () => Number(await arena.getAttribute('data-x'))).toBeGreaterThan(released + 10);
  await page.getByRole('button', { name: 'Pause' }).tap();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const stopped = await arena.getAttribute('data-x');
  const clock = await arena.getAttribute('data-clock');
  await page.waitForTimeout(200);
  await expect(arena).toHaveAttribute('data-x', stopped!);
  await expect(arena).toHaveAttribute('data-clock', clock!);
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect.poll(async () => Number(await arena.getAttribute('data-clock'))).toBeGreaterThan(Number(clock));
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

test('touch play unlocks bugs, then bites a tiny worm in pieces', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  const device = await context.newCDPSession(page);
  await page.clock.install({ time: 0 });
  await page.goto('/#hungry-worm');
  await page.clock.pauseAt(60_000);
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  // The clock only moves here, in steps shorter than the 0.18 s a bite shows, so a slow machine skips nothing.
  const playUntil = async (moment: string, reached: (arena: DOMStringMap) => boolean) => {
    for (let step = 0; step < 100; step++) {
      if (reached(await arena.evaluate(node => ({ ...(node as HTMLElement).dataset })))) return;
      await page.clock.runFor(40);
    }
    throw new Error(`Four seconds of play never reached: ${moment}`);
  };
  await expect(page.getByText('Tiny · 0 snacks')).toBeVisible();
  await expect(page.getByText('Fruit first.')).toBeVisible();
  const firstBug = /(?:^| )919:568(?: |$)/;
  const tinyRival = /(?:^| )4(?: |$)/;
  await expect(arena).toHaveAttribute('data-bug-sites', firstBug);
  await expect(arena).toHaveAttribute('data-rivals', tinyRival);
  const tinyZoom = Number(await arena.getAttribute('data-zoom'));
  const box = (await arena.boundingBox())!;
  const x = box.x + 95;
  const y = box.y + box.height - 115;
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 51, y }] });
  await playUntil('Pip beside the first bug', ({ x }) => Number(x) >= 914);
  await expect(page.getByText('Bugs are snacks now.')).toBeVisible();
  await expect(arena).toHaveAttribute('data-bug-sites', firstBug);

  await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 50 }] });
  await playUntil('the first bug eaten', ({ bugSites }) => !firstBug.test(bugSites!));
  await expect(arena).toHaveAttribute('data-tier', 'Small');
  const smallZoom = Number(await arena.getAttribute('data-zoom'));
  expect(smallZoom).toBeLessThan(tinyZoom);
  await playUntil('Medium', ({ tier }) => tier === 'Medium');
  await expect(page.getByText('Tiny worms are snacks now.')).toBeVisible();
  await playUntil('a bite', ({ bite }) => Boolean(bite));
  await expect(arena).toHaveAttribute('data-bite', /^(head|tail):4$/);
  await expect(arena).toHaveAttribute('data-rivals', tinyRival);
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(arena).toHaveAttribute('data-tier', 'Medium');
  await playUntil('the view zoomed out', ({ zoom }) => Number(zoom) < smallZoom - 0.02);
  await page.getByRole('button', { name: 'Pause' }).tap();
  await expect(arena).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(arena).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Resume' })).toBeInViewport();
  const field = (await arena.boundingBox())!;
  const joystick = (await arena.locator('.worm-stick').boundingBox())!;
  expect(joystick.x).toBeGreaterThan(field.x);
  expect(joystick.y + joystick.height).toBeLessThan(field.y + field.height);
  await context.close();
});

test('mouse starts and steers Pip, and a backgrounded run waits for Resume', async ({ page }) => {
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  await expect(arena).toHaveAttribute('data-phase', 'ready');
  await expect(arena).toHaveAttribute('data-clock', '0');
  const box = (await arena.boundingBox())!;
  const initialY = Number(await arena.getAttribute('data-y'));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.25);
  await expect(arena).toHaveAttribute('data-phase', 'playing');
  await expect.poll(async () => Number(await arena.getAttribute('data-y'))).toBeLessThan(initialY - 12);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(arena).toHaveAttribute('data-phase', 'paused');
  const clock = await arena.getAttribute('data-clock');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
  await page.waitForTimeout(160);
  await expect(arena).toHaveAttribute('data-clock', clock!);
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(async () => Number(await arena.getAttribute('data-clock'))).toBeGreaterThan(Number(clock));
});

test('touch steering takes Pip from Tiny through Giant and past the former meadow edge', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  const device = await context.newCDPSession(page);
  await page.goto('/#home');
  await page.getByRole('link', { name: 'Hungry Worm' }).click();
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  await expect(arena).toHaveAttribute('data-tier', 'Tiny');
  const box = (await arena.boundingBox())!;
  const center = { x: box.x + 100, y: box.y + box.height - 110 };
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
  const steer = (x: number, y: number) => device.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ x: center.x + x, y: center.y + y }],
  });
  await steer(51, 0);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.x) >= 914);
  await steer(0, 52);
  await expect(arena).toHaveAttribute('data-tier', 'Medium');
  const mediumZoom = Number(await arena.getAttribute('data-zoom'));
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.y) >= 950);
  await steer(-51, 0);
  await expect(page.getByText('Small worms are snacks now, too.')).toBeVisible();
  await expect(page.getByText('You’re a Giant! Keep exploring.')).toBeVisible({ timeout: 7500 });
  await page.waitForFunction(zoom => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.zoom) < zoom - 0.05, mediumZoom);
  const earned = Number(await arena.getAttribute('data-snacks'));
  await steer(0, 52);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>('.worm-arena')?.dataset.y) > 1105);
  await expect(arena).toHaveAttribute('data-meadow-tile', /:1$/);
  await expect.poll(async () => Number(await arena.getAttribute('data-snacks'))).toBeGreaterThanOrEqual(earned);
  await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.getByRole('button', { name: 'Pause' }).tap();
  await expect(arena).toHaveAttribute('data-tier', 'Giant');
  await expect(arena).toHaveAttribute('data-phase', 'paused');
  await expect.poll(async () => Number(await arena.getAttribute('data-snacks'))).toBeGreaterThanOrEqual(19);
  await context.close();
});

test('portrait touch catches the warning, pauses it, and steers away from a larger worm', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  const device = await context.newCDPSession(page);
  await page.goto('/#hungry-worm');
  const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
  const box = (await arena.boundingBox())!;
  const center = { x: box.x + 104, y: box.y + box.height - 105 };
  const hold = () => device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
  const release = () => device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const steer = (x: number, y: number) => device.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ x: center.x + x, y: center.y + y }],
  });
  await hold();
  await steer(-53, 0);
  await expect(arena).toHaveAttribute('data-pursuit', 'warning:west-large');
  await expect(page.getByText('Heads up!')).toBeVisible();
  await release();
  await page.getByRole('button', { name: 'Pause' }).tap();
  const frozen = (await arena.getAttribute('data-clock'))!;
  await page.waitForTimeout(200);
  await expect(arena).toHaveAttribute('data-clock', frozen);
  await expect(arena).toHaveAttribute('data-pursuit', 'warning:west-large');
  await testInfo.attach('pursuit-warning', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Resume' }).tap();
  await hold();
  await steer(-53, 0);
  await expect(arena).toHaveAttribute('data-pursuit', 'chasing:west-large');
  await expect(page.getByText('Steer away!')).toBeVisible();
  const earned = Number(await arena.getAttribute('data-snacks'));
  const before = Number(await arena.getAttribute('data-y'));
  // Head into open ground to the southwest of the two rivals.
  await steer(-48, 48);
  await expect.poll(async () => Number(await arena.getAttribute('data-y'))).toBeGreaterThan(before + 65);
  await expect(arena).toHaveAttribute('data-pursuit', 'resting');
  await expect(page.getByRole('status')).toBeEmpty();
  expect(Number(await arena.getAttribute('data-snacks'))).toBeGreaterThanOrEqual(earned);
  await release();
  await context.close();
});

test('portrait play pauses the boss clock and finishes a round without resetting Pip', async ({ browser }, testInfo) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const device = await context.newCDPSession(page);
    await page.clock.install();
    await page.goto('/#hungry-worm');
    const arena = page.getByRole('group', { name: 'Hungry Worm arena' });
    const timer = page.getByRole('timer');
    await expect(timer).toHaveText('0:45');
    const box = (await arena.boundingBox())!;
    const center = { x: box.x + 105, y: box.y + box.height - 108 };
    const hold = () => device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    const release = () => device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const steer = (x: number, y: number) => device.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: center.x + x, y: center.y + y }],
    });
    const read = () => arena.evaluate(node => {
      const { round, roundPhase, bossPieces, bossTarget, clock, snacks, x, y } = node.dataset;
      return { round, roundPhase, bossPieces: Number(bossPieces), bossTarget, clock: Number(clock),
        snacks: Number(snacks), x: Number(x), y: Number(y) };
    });
    await hold();
    await steer(51, 0);
    await page.clock.runFor(1500);
    await release();
    await page.getByRole('button', { name: 'Pause' }).tap();
    const paused = await read();
    const pausedTimer = await timer.textContent();
    expect(paused.snacks).toBeGreaterThan(0);
    await page.clock.runFor(5000);
    expect((await read()).clock).toBe(paused.clock);
    await expect(timer).toHaveText(pausedTimer!);
    await page.getByRole('button', { name: 'Resume' }).tap();

    await page.clock.runFor(Math.floor((44.85 - paused.clock) * 1000));
    const before = await read();
    expect(before.roundPhase).toBe('countdown');
    await page.clock.runFor(280);
    const appeared = await read();
    expect(appeared.roundPhase).toBe('boss');
    expect(appeared.bossPieces).toBe(7);
    expect(appeared.snacks).toBeGreaterThanOrEqual(before.snacks);
    expect(Math.hypot(appeared.x - before.x, appeared.y - before.y)).toBeLessThan(70);
    await expect(page.getByText('Nibble the glowing tail.')).toBeVisible();
    await testInfo.attach('boss-portrait', { body: await page.screenshot(), contentType: 'image/png' });

    await hold();
    let after = appeared;
    for (let move = 0; move < 160 && after.bossTarget; move++) {
      const [targetX, targetY] = after.bossTarget.split(':').map(Number);
      const dx = targetX - after.x;
      const dy = targetY - after.y;
      const length = Math.hypot(dx, dy) || 1;
      await steer(dx / length * 50, dy / length * 50);
      await page.clock.runFor(70);
      after = await read();
    }
    await release();
    expect(after.round).toBe('2');
    expect(after.roundPhase).toBe('countdown');
    expect(after.snacks).toBeGreaterThanOrEqual(appeared.snacks + 7);
    await testInfo.attach('boss-round-receipt', {
      body: JSON.stringify({ paused, before, appeared, after }),
      contentType: 'application/json',
    });
    await expect(page.getByText('Boss cleared!')).toBeVisible();
    await expect(timer).toHaveText('0:45');
  } finally {
    await context.close();
  }
});
