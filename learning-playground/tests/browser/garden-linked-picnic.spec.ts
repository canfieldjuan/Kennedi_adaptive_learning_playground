import { expect, test, type Page } from '@playwright/test';

const walk = (page: Page) => page.getByRole('region', { name: 'Walk to Bear’s linked picnic' });
const carried = (page: Page) => walk(page).locator('.garden-basket-fruit [data-apple]');

async function pickFromBranch(page: Page, id: string): Promise<void> {
  const apple = walk(page).locator(`.garden-tree-apple[data-apple="${id}"]`);
  await apple.click();
  await expect(apple).toBeHidden();
}

async function bringBasketToBear(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Bring apples to Bear', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bring 2 apples to Bear' })).toBeFocused();
}

async function walkToTree(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Walk to the apple tree' }).click();
  await expect(walk(page).getByRole('button', { name: 'Pick apple 1', exact: true })).toBeFocused();
  await expect(page.getByTestId('garden-player')).toHaveAttribute('data-x', '360');
}

test('the same two apples move onto the table and back off it', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#math');
  await page.getByRole('link', { name: /One picnic, two stories/ }).click();

  await expect(walk(page)).toBeVisible({ timeout: 2000 });
  await expect(walk(page).getByRole('status')).toContainText('Pick any 2');
  await expect(walk(page).locator('.garden-order-pile')).toHaveCount(0);
  const explorer = page.getByTestId('garden-player');
  await expect(explorer).toHaveAttribute('data-x', '510');
  await expect(walk(page).locator('.garden-bear-apples img')).toHaveCount(3);
  const orchard = walk(page).locator('.garden-tree-apple');
  await expect(orchard).toHaveCount(4, { timeout: 2000 });
  await expect(walk(page).getByRole('button', { name: 'Pick apple 1', exact: true })).toBeVisible();
  await expect(walk(page).getByRole('button', { name: 'Pick apple 2', exact: true })).toBeVisible();
  const orchardIds = await orchard.evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));
  expect(orchardIds).toEqual(['d', 'e', 'f', 'g']);
  await expect(page.getByRole('heading', { name: 'Bring 2 apples to Bear' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Bring apples to Bear', exact: true }).click();
  await expect(walk(page).getByRole('status')).toContainText('Pick 2 more apples');
  await expect(explorer).toHaveAttribute('data-x', '700');
  await pickFromBranch(page, 'f');
  await expect(explorer).toHaveAttribute('data-x', '360');
  await expect(carried(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Bring apples to Bear', exact: true }).click();
  await expect(walk(page).getByRole('status')).toContainText('Pick 1 more apple');
  await expect(carried(page)).toHaveCount(1);
  await pickFromBranch(page, 'd');
  await pickFromBranch(page, 'g');
  await expect(carried(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Bring apples to Bear', exact: true }).click();
  await expect(walk(page).getByRole('status')).toContainText('Put 1 back');
  await expect(carried(page)).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Bring 2 apples to Bear' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Put an apple back on the tree' }).click();
  await expect(walk(page).getByRole('button', { name: 'Pick apple 4', exact: true })).toBeVisible();
  await expect(carried(page)).toHaveCount(2);
  const picked = await carried(page).evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));
  expect(picked).toEqual(['d', 'f']);
  await page.screenshot({ path: testInfo.outputPath('linked-picnic-garden.png'), animations: 'disabled' });
  await bringBasketToBear(page);
  await expect(walk(page)).toHaveCount(0);

  const table = page.getByRole('group', { name: 'Apples on the table' });
  const yourBasket = page.getByRole('group', { name: 'Your basket' });
  const bearsBasket = page.getByRole('group', { name: 'Bear’s basket' });
  const heading = page.getByRole('heading', { level: 1 });
  const pack = page.getByRole('button', { name: 'Pack your two apples' });
  const sum = page.locator('[data-sum]');
  const difference = page.locator('[data-difference]');
  const answer = (value: number) => page.getByRole('button', { name: `Answer ${value}` });
  const ids = (scope = table) => scope.getByRole('button').evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));

  await expect(heading).toHaveText('Bring 2 apples to Bear');
  expect(await ids()).toEqual(['a', 'b', 'c']);
  expect(await ids(yourBasket)).toEqual(picked);
  await expect(answer(5)).toBeHidden();
  await expect(sum).toBeHidden();
  await expect(difference).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeHidden();
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeDisabled();
  const beforeD = await yourBasket.getByRole('button', { name: 'Bring your apple 1' }).elementHandle();
  const beforeF = await yourBasket.getByRole('button', { name: 'Bring your apple 2' }).elementHandle();
  const beforeTable = await table.elementHandle();
  if (!beforeD || !beforeF || !beforeTable) throw new Error('Could not capture the original table and apples');
  const sameTable = () => beforeTable.evaluate(element => element === document.querySelector('.linked-picnic .takeaway-table'));

  await yourBasket.getByRole('button', { name: 'Bring your apple 2' }).press('Enter');
  expect(await ids()).toEqual(['a', 'b', 'c', 'f']);
  await expect(table.locator('[data-apple="f"]')).toHaveCSS('animation-name', 'takeaway-to-basket');
  await expect(yourBasket.getByRole('button', { name: 'Bring your apple 1' })).toBeFocused();
  await expect(answer(5)).toBeHidden();
  const back = page.getByRole('link', { name: 'Math games' });
  await back.focus();
  await table.locator('[data-apple="f"]').dispatchEvent('click');
  await expect(back).toBeFocused();
  expect(await ids()).toEqual(['a', 'b', 'c', 'f']);
  await yourBasket.getByRole('button', { name: 'Bring your apple 1' }).click();
  await expect(heading).toBeFocused();
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'f']);
  expect(await sameTable()).toBe(true);
  await expect(sum).toHaveText('3 + 2 = ?');

  await answer(3).click();
  await expect(page.getByRole('status')).toHaveText(/count together/);
  await expect(pack).toBeHidden();
  await table.getByRole('button', { name: 'Count apple 1', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeFocused();
  // Intentionally reach the hidden control to exercise the model's admission rule.
  await page.locator('[data-pack]').dispatchEvent('click');
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeFocused();
  await table.getByRole('button', { name: 'Count apple 1', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toHaveAccessibleDescription('Counted as 1');
  await answer(5).click();
  await expect(sum).toHaveText('3 + 2 = 5');

  await pack.click();
  await expect(heading).toBeFocused();
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'f']);
  expect(await sameTable()).toBe(true);
  expect(await beforeD.evaluate(element => element === document.querySelector('[data-table-slot="d"] button'))).toBe(true);
  expect(await beforeF.evaluate(element => element === document.querySelector('[data-table-slot="f"] button'))).toBe(true);
  await expect(table.locator('.is-counted')).toHaveCount(0);
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeDisabled();
  await table.locator('[data-apple="a"]').dispatchEvent('click');
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'f']);

  await table.getByRole('button', { name: 'Pack your apple 1' }).click();
  expect(await ids(bearsBasket)).toEqual(['d']);
  await expect(bearsBasket.getByRole('button', { name: 'Pack your apple 1' })).toBeDisabled();
  await expect(difference).toBeHidden();
  await table.getByRole('button', { name: 'Pack your apple 2' }).press('Space');
  expect(await ids()).toEqual(['a', 'b', 'c']);
  expect(await ids(bearsBasket)).toEqual(picked);
  expect(await beforeD.evaluate(element => element === document.querySelector('[data-basket-slot="d"] button'))).toBe(true);
  expect(await beforeF.evaluate(element => element === document.querySelector('[data-basket-slot="f"] button'))).toBe(true);
  await expect(difference).toHaveText('5 − 2 = ?');
  await expect(bearsBasket.getByRole('button', { name: 'Count apple 4' })).toBeDisabled();

  await answer(5).click();
  await expect(page.getByRole('status')).toHaveText(/count together/);
  await expect(difference).toHaveText('5 − 2 = ?');
  await bearsBasket.locator('[data-apple="d"]').dispatchEvent('click');
  await table.getByRole('button', { name: 'Count apple 1', exact: true }).click();
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toHaveAccessibleDescription('Counted as 1');
  await answer(3).click();
  await expect(sum).toHaveText('3 + 2 = 5');
  await expect(difference).toHaveText('5 − 2 = 3');
  await expect(answer(3)).toBeHidden();
  await expect(heading).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('linked-picnic-complete.png'), animations: 'disabled' });

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(walk(page)).toBeVisible();
  await expect(explorer).toHaveAttribute('data-x', '510');
  await expect(walk(page).locator('.garden-tree-apple:visible')).toHaveCount(4);
  await expect(carried(page)).toHaveCount(0);
  await expect(table).toHaveCount(0);
});

test('portrait and reduced motion preserve the linked table and retire it on exit', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const history: string[] = [];
    Object.assign(window, { linkedSpeech: history });
    window.speechSynthesis.speak = utterance => {
      history.push(utterance.text);
      queueMicrotask(() => utterance.dispatchEvent(new Event('end')));
    };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto('/#garden-linked-picnic');
  await expect(walk(page)).toBeVisible();
  await walkToTree(page);
  await expect(carried(page)).toHaveCount(0);
  const orchard = walk(page).locator('.garden-tree-apple');
  const targets = await orchard.evaluateAll(buttons => buttons.map(button => {
    const { left, width, top, height, right } = button.getBoundingClientRect();
    const target = document.elementFromPoint(left + width / 2, top + height / 2);
    return { fits: left >= 0 && right <= window.innerWidth, size: Math.min(width, height), hits: button.contains(target) };
  }));
  expect(targets).toHaveLength(4);
  expect(targets.every(target => target.fits && target.size >= 44 && target.hits)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('choose-any-two-portrait.png'), animations: 'disabled' });
  for (const number of [2, 3, 4]) {
    await page.keyboard.press('Tab');
    await expect(walk(page).getByRole('button', { name: `Pick apple ${number}`, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(carried(page)).toHaveCount(1);
  await expect(walk(page).getByRole('button', { name: 'Pick apple 1', exact: true })).toBeFocused();
  await pickFromBranch(page, 'e');
  await bringBasketToBear(page);
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const basket = page.getByRole('group', { name: 'Your basket' });
  const first = basket.getByRole('button', { name: 'Bring your apple 1' });
  await expect(basket.locator('[data-apple]')).toHaveCount(2);
  await expect(first).toHaveAttribute('data-apple', 'e');
  await expect(basket.getByRole('button', { name: 'Bring your apple 2' })).toHaveAttribute('data-apple', 'g');
  await first.click();
  await basket.getByRole('button', { name: 'Bring your apple 2' }).click();
  await expect(table.locator('[data-apple="e"]')).toHaveCSS('animation-name', 'none');
  const widths = await table.getByRole('button').evaluateAll(buttons => buttons.map(button => {
    const { left, right, width } = button.getBoundingClientRect();
    return { left, right, width };
  }));
  expect(widths).toHaveLength(5);
  expect(widths.every(box => box.left >= 0 && box.right <= 320 && box.width >= 44)).toBe(true);
  await page.getByRole('button', { name: 'Answer 5' }).click();
  await page.screenshot({ path: testInfo.outputPath('linked-picnic-portrait.png'), animations: 'disabled' });
  const retired = await page.getByRole('button', { name: 'Pack your two apples' }).elementHandle();
  if (!retired) throw new Error('Could not capture the packing button before leaving');
  await page.getByRole('link', { name: 'Math games' }).click();
  await expect(page.getByRole('heading', { name: 'What shall we play?' })).toBeVisible();
  const spoken = () => page.evaluate(() => (window as unknown as { linkedSpeech: string[] }).linkedSpeech);
  const before = await spoken();
  await retired.evaluate(el => (el as HTMLButtonElement).click());
  expect(await spoken()).toEqual(before);
  await page.getByRole('link', { name: /One picnic, two stories/ }).click();
  await expect(walk(page)).toBeVisible();
  await expect(carried(page)).toHaveCount(0);
  await expect(table).toHaveCount(0);
});

test('an interrupted walk cannot open a retired picnic', async ({ page }) => {
  await page.goto('/#garden-linked-picnic');
  await walkToTree(page);
  for (const id of ['d', 'e', 'f', 'g']) await pickFromBranch(page, id);
  await expect(carried(page)).toHaveCount(4);
  await expect(walk(page).locator('.garden-viewport')).toBeFocused();
  const putBack = page.getByRole('button', { name: 'Put an apple back on the tree' });
  await putBack.click();
  await expect(carried(page)).toHaveCount(3);
  await putBack.click();
  await expect(carried(page)).toHaveCount(2);

  const explorer = page.getByTestId('garden-player');
  const destination = walk(page).locator('.garden-destination');
  const bring = page.getByRole('button', { name: 'Bring apples to Bear', exact: true });
  await bring.click();
  await expect(destination).toBeVisible();
  await page.keyboard.down('ArrowDown');
  await expect.poll(async () => Number(await explorer.getAttribute('data-y'))).toBeGreaterThan(510);
  await page.keyboard.up('ArrowDown');
  await expect(explorer).not.toHaveClass(/is-walking/);
  await expect(walk(page)).toBeVisible();
  await expect(destination).toBeHidden();
  await expect(carried(page)).toHaveCount(2);

  await bring.click();
  await expect(destination).toBeVisible();
  await page.getByRole('link', { name: 'Back to math games' }).click();
  await expect(page.getByRole('heading', { name: 'What shall we play?' })).toBeVisible();
  await page.getByRole('link', { name: /One picnic, two stories/ }).click();
  await expect(explorer).toHaveAttribute('data-x', '510');
  await expect(carried(page)).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Apples on the table' })).toHaveCount(0);
});

test('Play again changes Bear’s pile and keeps the two-apple choice', async ({ page }, testInfo) => {
  await page.goto('/#garden-linked-picnic');
  const basePile = walk(page).locator('.garden-bear-apples img');
  const orchard = walk(page).locator('.garden-tree-apple:visible');
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const yourBasket = page.getByRole('group', { name: 'Your basket' });
  const bearsBasket = page.getByRole('group', { name: 'Bear’s basket' });
  const ids = (scope: typeof table) => scope.getByRole('button').evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));
  const replay = page.getByRole('button', { name: 'Play again' });
  const sum = page.locator('[data-sum]');
  const difference = page.locator('[data-difference]');
  const answer = (value: number) => page.getByRole('button', { name: `Answer ${value}` });

  async function completeFirstPile(): Promise<void> {
    await page.getByRole('button', { name: 'Bring your apple 1' }).click();
    await page.getByRole('button', { name: 'Bring your apple 2' }).click();
    await answer(5).click();
    await page.getByRole('button', { name: 'Pack your two apples' }).click();
    await page.getByRole('button', { name: 'Pack your apple 1' }).click();
    await page.getByRole('button', { name: 'Pack your apple 2' }).click();
    await answer(3).click();
  }

  await expect(basePile).toHaveCount(3);
  await walkToTree(page);
  await pickFromBranch(page, 'f');
  await pickFromBranch(page, 'd');
  await bringBasketToBear(page);
  expect(await ids(table)).toEqual(['a', 'b', 'c']);
  expect(await ids(yourBasket)).toEqual(['d', 'f']);
  await completeFirstPile();
  await expect(sum).toHaveText('3 + 2 = 5');
  await expect(difference).toHaveText('5 − 2 = 3');
  const retiredReplay = await replay.elementHandle();
  if (!retiredReplay) throw new Error('Missing first-round replay control');
  await replay.click();

  await expect(basePile).toHaveCount(2);
  await expect(walk(page).getByRole('status')).toContainText('Bear has 2 apples. Pick any 2');
  await expect(orchard).toHaveCount(4);
  await expect(carried(page)).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 820 });
  await walkToTree(page);
  await pickFromBranch(page, 'e');
  await retiredReplay.evaluate(button => (button as HTMLButtonElement).click());
  await expect(basePile).toHaveCount(2);
  await expect(carried(page)).toHaveCount(1);
  await pickFromBranch(page, 'g');
  await bringBasketToBear(page);
  expect(await ids(table)).toEqual(['a', 'b']);
  expect(await ids(yourBasket)).toEqual(['e', 'g']);
  // A hidden control must never skip the new round.
  await expect(replay).toBeHidden();
  await page.locator('[data-replay]').dispatchEvent('click');
  await expect(table).toBeVisible();
  await page.getByRole('button', { name: 'Bring your apple 2' }).click();
  await page.getByRole('button', { name: 'Bring your apple 1' }).click();
  expect(await ids(table)).toEqual(['a', 'b', 'e', 'g']);
  await expect(sum).toHaveText('2 + 2 = ?');
  await expect(answer(5)).toHaveCount(0);
  await answer(3).click();
  await expect(sum).toHaveText('2 + 2 = ?');
  await answer(4).click();
  await expect(sum).toHaveText('2 + 2 = 4');
  await page.getByRole('button', { name: 'Pack your two apples' }).click();
  await page.getByRole('button', { name: 'Pack your apple 2' }).click();
  await page.getByRole('button', { name: 'Pack your apple 1' }).click();
  expect(await ids(table)).toEqual(['a', 'b']);
  expect(await ids(bearsBasket)).toEqual(['e', 'g']);
  await expect(difference).toHaveText('4 − 2 = ?');
  await answer(3).click();
  await expect(difference).toHaveText('4 − 2 = ?');
  await answer(2).click();
  await expect(difference).toHaveText('4 − 2 = 2');
  await page.screenshot({ path: testInfo.outputPath('bear-two-apple-replay.png'), animations: 'disabled' });

  await replay.click();
  await expect(basePile).toHaveCount(3);
  await expect(orchard).toHaveCount(4);
  await expect(carried(page)).toHaveCount(0);
  await walkToTree(page);
  await pickFromBranch(page, 'f');
  await pickFromBranch(page, 'g');
  await bringBasketToBear(page);
  await completeFirstPile();
  await replay.click();
  await expect(basePile).toHaveCount(2);
  await page.getByRole('link', { name: 'Back to math games' }).click();
  await page.getByRole('link', { name: /One picnic, two stories/ }).click();
  await expect(basePile).toHaveCount(3);
  await expect(orchard).toHaveCount(4);
});

test('Bear’s picnic order uses the three apples Kennedi works out', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto('/#math');
  const order = page.getByRole('link', { name: /Bear’s picnic order/ });
  await expect(order).toBeVisible({ timeout: 2000 });
  await order.click();
  await expect(page).toHaveURL(/#garden-picnic-order$/);
  const walk = page.getByRole('region', { name: 'Walk for Bear’s picnic order' });
  const status = walk.getByRole('status');
  const orchard = walk.locator('.garden-tree-apple:visible');
  const carried = walk.locator('.garden-basket-fruit [data-apple]');
  const basePile = walk.locator('.garden-bear-apples img');
  const bring = walk.getByRole('button', { name: 'Bring apples to Bear', exact: true });
  const back = walk.getByRole('link', { name: 'Back to math games' });
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const yourBasket = page.getByRole('group', { name: 'Your basket' });
  const bearsBasket = page.getByRole('group', { name: 'Bear’s basket' });
  const ids = (scope: typeof table) => scope.getByRole('button').evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));
  const sum = page.locator('[data-sum]');
  const difference = page.locator('[data-difference]');
  const answer = (value: number) => page.getByRole('button', { name: `Answer ${value}` });
  const pick = async (id: string) => {
    const control = walk.locator(`.garden-tree-apple[data-apple="${id}"]`);
    await control.click();
    await expect(control).toBeHidden();
  };

  await expect(status).toHaveText('I have 2 apples. I need 5 altogether. How many more should you bring?');
  await expect(basePile).toHaveCount(2);
  await expect(orchard).toHaveCount(4);
  await walk.getByRole('button', { name: 'Walk to the apple tree' }).click();
  const first = walk.getByRole('button', { name: 'Pick apple 1', exact: true });
  await expect(first).toBeFocused();
  await expect(carried).toHaveCount(0);
  const picturedPile = walk.getByRole('img', { name: '2 of 5 apples on Bear’s table' });
  await expect(picturedPile).toBeInViewport({ timeout: 2000 });
  await expect(picturedPile.locator('img')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('bears-picnic-order.png'), animations: 'disabled' });
  await first.press('Enter');
  await expect(carried).toHaveCount(1);
  await pick('e');
  await bring.click();
  await expect(status).toContainText('Pick 1 more apple');
  await expect(carried).toHaveCount(2);
  await expect(picturedPile).toBeInViewport();
  await expect(table).toHaveCount(0);

  await walk.getByRole('button', { name: 'Walk to the apple tree' }).click();
  await expect(walk.getByRole('button', { name: 'Pick apple 3', exact: true })).toBeFocused();
  await pick('f');
  await pick('g');
  await bring.click();
  await expect(status).toContainText('Put 1 back');
  await expect(carried).toHaveCount(4);
  await expect(table).toHaveCount(0);
  const putBack = walk.getByRole('button', { name: 'Put an apple back on the tree' });
  await putBack.click();
  await expect(carried).toHaveCount(3);
  await putBack.click();
  await expect(carried).toHaveCount(2);
  await pick('g');
  await expect(carried).toHaveCount(3);
  const picked = await carried.evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.apple));
  expect(picked).toEqual(['d', 'e', 'g']);
  await bring.click();

  await expect(page.getByRole('heading', { name: 'Bring 3 apples to Bear' })).toBeFocused();
  expect(await ids(table)).toEqual(['a', 'b']);
  expect(await ids(yourBasket)).toEqual(picked);
  await page.getByRole('button', { name: 'Bring your apple 3' }).click();
  await page.getByRole('button', { name: 'Bring your apple 1' }).click();
  expect(await ids(table)).toEqual(['a', 'b', 'd', 'g']);
  await expect(sum).toBeHidden();
  await page.getByRole('button', { name: 'Bring your apple 2' }).click();
  expect(await ids(table)).toEqual(['a', 'b', 'd', 'e', 'g']);
  await expect(sum).toHaveText('2 + 3 = ?');
  await answer(4).click();
  await expect(sum).toHaveText('2 + 3 = ?');
  await answer(5).click();
  await expect(sum).toHaveText('2 + 3 = 5');

  await page.getByRole('button', { name: 'Pack your 3 apples', exact: true }).click();
  await page.getByRole('button', { name: 'Pack your apple 2' }).click();
  await page.getByRole('button', { name: 'Pack your apple 3' }).click();
  expect(await ids(bearsBasket)).toEqual(['e', 'g']);
  await expect(difference).toBeHidden();
  await page.getByRole('button', { name: 'Pack your apple 1' }).click();
  expect(await ids(table)).toEqual(['a', 'b']);
  expect(await ids(bearsBasket)).toEqual(picked);
  await expect(difference).toHaveText('5 − 3 = ?');
  await answer(4).click();
  await expect(difference).toHaveText('5 − 3 = ?');
  await answer(2).click();
  await expect(difference).toHaveText('5 − 3 = 2');
  await page.screenshot({ path: testInfo.outputPath('bears-picnic-order-complete.png'), animations: 'disabled' });

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(basePile).toHaveCount(2);
  await expect(orchard).toHaveCount(4);
  await expect(carried).toHaveCount(0);
  await back.click();
  await page.goto('/#garden-picnic-order');
  await expect(status).toContainText('I need 5 altogether');
  await expect(basePile).toHaveCount(2);
});
