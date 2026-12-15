import {expect, test} from '@playwright/test';

test('select a known sample and follow the captured label to its source cell', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#spectral-preview span')).toHaveCount(3);
  await page.getByRole('link', {name:/One peak, three labels/}).click();
  await expect(page.locator('#comparisons button')).toHaveCount(5);
  await expect(page.locator('#channels [aria-pressed=true]')).toContainText('Value 34');
  await expect(page.locator('#actual')).toHaveText('805.84217600 MHz');
  await expect(page.locator('#comparisons .shift')).toHaveText(['0cells','−1cell','−2cells','−3cells','−3cells']);
  await page.locator('#comparisons [data-view=frequency-246]').click();
  await expect(page.locator('#actual')).toHaveText('1.03663296 GHz');
  await page.locator('#channels [data-cell="248"]').click();
  await page.locator('#comparisons [data-view=velocity-246]').click();
  await expect(page).toHaveURL(/cell=248&view=velocity-246/);
  await page.setViewportSize({width:320,height:780});
  await page.reload();
  await expect(page.locator('#status')).toContainText('Expected −47,842 km/s. The widget shows +201,108 km/s.');
  await expect(page.locator('#expected')).toHaveText('−47842 km/s');
  await expect(page.locator('#actual')).toHaveText('201108.20525179 km/s');
  await expect(page.locator('#image')).toHaveAttribute('src',/velocity-246-248.png$/);
  await page.locator('#image').evaluate(image => (image as HTMLImageElement).decode());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
