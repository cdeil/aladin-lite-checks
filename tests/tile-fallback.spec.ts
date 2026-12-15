import {expect, test} from '@playwright/test';

test('wide and zoomed tile captures link to three independent builds', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#tile-preview')).toBeVisible();
  await page.getByRole('link', {name:/HiPS without Allsky/}).click();
  const images = page.locator('#builds img');
  await expect(images).toHaveCount(3);
  await images.evaluateAll(nodes => Promise.all(nodes.map(node => (node as HTMLImageElement).decode())));
  await expect(page.locator('.builds .before img')).toHaveAttribute('src', /wide\/before.png$/);
  await expect(page.locator('.builds .after img')).toHaveAttribute('src', /wide\/after.png$/);
  await expect(page.locator('.builds .develop img')).toHaveAttribute('src', /wide\/develop.png$/);
  await expect(page.locator('#views [data-view=wide]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#builds .before .primary dd')).toHaveText('0.00%');
  await expect(page.locator('#builds .develop .primary dd')).toHaveText('0.00%');
  await expect(page.locator('#builds .after .primary dd')).toHaveText('69.81%');
  await expect(page.locator('#readings')).toContainText('71 116 202 255');
  await page.setViewportSize({width:320,height:780});
  await page.locator('#views [data-view=zoom]').click();
  await expect(page).toHaveURL(/\?view=zoom$/);
  await page.reload();
  await expect(page.locator('#views [data-view=zoom]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#builds .before img')).toHaveAttribute('src', /zoom\/before.png$/);
  await expect(page.locator('#builds .before .primary dd')).not.toHaveText('0.00%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
