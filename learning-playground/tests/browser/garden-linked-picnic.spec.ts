import { expect, test } from '@playwright/test';

test('the same two apples move onto the table and back off it', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#math');
  await page.getByRole('link', { name: /One picnic, two stories/ }).click();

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
  expect(await ids(yourBasket)).toEqual(['d', 'e']);
  await expect(answer(5)).toBeHidden();
  await expect(sum).toBeHidden();
  await expect(difference).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeHidden();
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeDisabled();
  const beforeD = await yourBasket.getByRole('button', { name: 'Bring your apple 1' }).elementHandle();
  const beforeE = await yourBasket.getByRole('button', { name: 'Bring your apple 2' }).elementHandle();
  const beforeTable = await table.elementHandle();
  if (!beforeD || !beforeE || !beforeTable) throw new Error('Could not capture the original table and apples');
  const sameTable = () => beforeTable.evaluate(element => element === document.querySelector('.linked-picnic .takeaway-table'));

  await yourBasket.getByRole('button', { name: 'Bring your apple 2' }).press('Enter');
  expect(await ids()).toEqual(['a', 'b', 'c', 'e']);
  await expect(table.locator('[data-apple="e"]')).toHaveCSS('animation-name', 'takeaway-to-basket');
  await expect(yourBasket.getByRole('button', { name: 'Bring your apple 1' })).toBeFocused();
  await expect(answer(5)).toBeHidden();
  const back = page.getByRole('link', { name: 'Math games' });
  await back.focus();
  await table.locator('[data-apple="e"]').dispatchEvent('click');
  await expect(back).toBeFocused();
  expect(await ids()).toEqual(['a', 'b', 'c', 'e']);
  await yourBasket.getByRole('button', { name: 'Bring your apple 1' }).click();
  await expect(heading).toBeFocused();
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'e']);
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
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(await sameTable()).toBe(true);
  expect(await beforeD.evaluate(element => element === document.querySelector('[data-table-slot="d"] button'))).toBe(true);
  expect(await beforeE.evaluate(element => element === document.querySelector('[data-table-slot="e"] button'))).toBe(true);
  await expect(table.locator('.is-counted')).toHaveCount(0);
  await expect(table.getByRole('button', { name: 'Count apple 1', exact: true })).toBeDisabled();
  await table.locator('[data-apple="a"]').dispatchEvent('click');
  expect(await ids()).toEqual(['a', 'b', 'c', 'd', 'e']);

  await table.getByRole('button', { name: 'Pack your apple 1' }).click();
  expect(await ids(bearsBasket)).toEqual(['d']);
  await expect(bearsBasket.getByRole('button', { name: 'Pack your apple 1' })).toBeDisabled();
  await expect(difference).toBeHidden();
  await table.getByRole('button', { name: 'Pack your apple 2' }).press('Space');
  expect(await ids()).toEqual(['a', 'b', 'c']);
  expect(await ids(bearsBasket)).toEqual(['d', 'e']);
  expect(await beforeD.evaluate(element => element === document.querySelector('[data-basket-slot="d"] button'))).toBe(true);
  expect(await beforeE.evaluate(element => element === document.querySelector('[data-basket-slot="e"] button'))).toBe(true);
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
  expect(await ids()).toEqual(['a', 'b', 'c']);
  expect(await ids(yourBasket)).toEqual(['d', 'e']);
  await expect(sum).toBeHidden();
  await expect(difference).toBeHidden();
  await expect(table.locator('.is-counted')).toHaveCount(0);
  await expect(heading).toHaveText('Bring 2 apples to Bear');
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
  const table = page.getByRole('group', { name: 'Apples on the table' });
  const basket = page.getByRole('group', { name: 'Your basket' });
  const first = basket.getByRole('button', { name: 'Bring your apple 1' });
  await first.click();
  await basket.getByRole('button', { name: 'Bring your apple 2' }).click();
  await expect(table.locator('[data-apple="d"]')).toHaveCSS('animation-name', 'none');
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
  await expect(table.getByRole('button')).toHaveCount(3);
});
