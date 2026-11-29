import { expect, test } from '@playwright/test';

test('pack two distinct apples from Math, count what is left, and play again', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#math');
  await page.getByRole('link', { name: /Bear’s take-away picnic/ }).click();
  const basket = page.getByRole('group', { name: 'Bear’s basket' });
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const first = table.getByRole('button', { name: 'Pack apple 4', exact: true });
  const packHeading = page.getByRole('heading', { name: 'Pack 2 apples for Bear' });
  const leftHeading = page.getByRole('heading', { name: 'How many apples are left?' });
  await expect(packHeading).toBeFocused();
  await expect(table.getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Answer 3' })).toBeHidden();
  await expect(basket).toContainText('0 of 2');
  await expect(basket.locator('img:visible')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play again' })).toBeHidden();

  const box = (await first.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(basket).toContainText('1 of 2');
  await expect(basket.locator('img:visible')).toHaveCount(1);
  await expect(table.getByRole('button')).toHaveCount(4);
  await expect(page.locator('.takeaway-packed-apple').first()).toHaveCSS('animation-name', 'takeaway-to-basket');
  const transfer = await page.locator('.takeaway-packed-apple').first().evaluate(img => ({
    x: Number.parseFloat((img as HTMLElement).style.getPropertyValue('--pack-x')),
    y: Number.parseFloat((img as HTMLElement).style.getPropertyValue('--pack-y')),
  }));
  expect(Math.hypot(transfer.x, transfer.y)).toBeGreaterThan(40);
  await expect(page.getByRole('button', { name: 'Answer 3' })).toBeHidden();
  await expect(first).toBeHidden();
  const nextToPack = table.getByRole('button', { name: 'Pack apple 3', exact: true });
  await nextToPack.focus();
  await table.locator('[data-apple="d"]').dispatchEvent('click');
  await expect(nextToPack).toBeFocused();

  await table.getByRole('button', { name: 'Pack apple 1', exact: true }).press('Enter');
  await expect(leftHeading).toBeFocused();
  await expect(basket).toContainText('2 of 2');
  await expect(basket.locator('img:visible')).toHaveCount(2);
  await expect(table.getByRole('button')).toHaveCount(3);
  await expect(page.locator('.garden-equation')).toHaveText('5 − 2 = ?');
  await page.getByRole('button', { name: 'Answer 4' }).click();
  await expect(page.getByRole('status')).toHaveText(/count together/);
  await expect(page.locator('.garden-equation')).toHaveText('5 − 2 = ?');
  await expect(table.getByRole('button')).toHaveCount(3);
  const count = (slot: number) => table.getByRole('button', { name: `Count apple ${slot}`, exact: true });
  for (const slot of [5, 2, 5, 3]) await count(slot).click();
  await expect(count(5)).toHaveAccessibleDescription('Counted as 1');
  await expect(count(2)).toHaveAccessibleDescription('Counted as 2');
  await expect(count(3)).toHaveAccessibleDescription('Counted as 3');
  await page.screenshot({ path: testInfo.outputPath('takeaway-counting.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Answer 3' }).click();
  await expect(page.getByRole('heading', { name: 'You helped Bear!' })).toBeFocused();
  await expect(page.locator('.garden-equation')).toHaveText('5 − 2 = 3');
  await expect(page.getByRole('button', { name: 'Answer 3' })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('takeaway-complete.png'), animations: 'disabled' });

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(packHeading).toBeFocused();
  await expect(basket).toContainText('0 of 2');
  await expect(page.locator('.is-counted')).toHaveCount(0);
  await expect(page.locator('.takeaway-packed-apple').first()).toHaveCSS('animation-name', 'none');
  await expect(table.getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Answer 3' })).toBeHidden();
  await table.getByRole('button', { name: 'Pack apple 1', exact: true }).press('Space');
  await expect(table.getByRole('button', { name: 'Pack apple 2', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'Math games' }).click();
  await expect(page.getByRole('heading', { name: 'What shall we play?' })).toBeVisible();
  await page.getByRole('link', { name: /Bear’s take-away picnic/ }).click();
  await expect(basket).toContainText('0 of 2');
  await expect(table.getByRole('button')).toHaveCount(5);
});

test('portrait round keeps its apples visible and accepts quick taps in reduced motion', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/#garden-takeaway');
  await expect(page.getByRole('heading', { name: 'Pack 2 apples for Bear' })).toBeVisible();
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const boxes = await table.getByRole('button').evaluateAll(buttons => buttons.map(b => {
    const box = b.getBoundingClientRect();
    return { left: box.left, right: box.right, width: box.width };
  }));
  expect(boxes).toHaveLength(5);
  for (const box of boxes) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(320);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: testInfo.outputPath('takeaway-portrait.png') });
  await table.evaluate(el => {
    const buttons = el.querySelectorAll('button');
    buttons[0]!.click();
    buttons[1]!.click();
    buttons[2]!.click();
  });
  await expect(page.locator('.takeaway-packed-apple').first()).toHaveCSS('animation-name', 'none');
  await expect(page.getByRole('group', { name: 'Bear’s basket' })).toContainText('2 of 2');
  await expect(table.getByRole('button')).toHaveCount(3);
  await page.getByRole('button', { name: 'Answer 3' }).click();
  await expect(page.locator('.garden-equation')).toHaveText('5 − 2 = 3');
});
