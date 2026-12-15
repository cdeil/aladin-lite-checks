import {expect, test} from '@playwright/test';

test('cube probes stay aligned across both versions and survive reload', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#trim-preview')).toBeVisible();
  await page.getByRole('link',{name:/Missing pixels or a stored/}).click();
  await expect(page.locator('#probes [aria-pressed=true]')).toHaveText('Center −1');
  await page.locator('#images img').evaluateAll(nodes => Promise.all(nodes.map(node => (node as HTMLImageElement).decode())));
  const old = page.locator('#images .before .sample');
  const current = page.locator('#images .after .sample');
  await expect(old).not.toHaveText(await current.innerText());
  const center = await page.locator('#images').getAttribute('style');
  await page.locator('#probes [data-probe=positive]').click();
  await expect(old).toHaveText(await current.innerText());
  await expect(page.locator('#images')).not.toHaveAttribute('style',center!);
  await page.locator('#probes [data-probe=margin]').click();
  await expect(page).toHaveURL(/\?probe=margin$/);
  await page.setViewportSize({width:320,height:780});
  await page.reload();
  await expect(page.locator('#probes [aria-pressed=true]')).toHaveText('No data');
  await expect(old).toHaveText(await current.innerText());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
