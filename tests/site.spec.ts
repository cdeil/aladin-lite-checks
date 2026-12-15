import { expect, test, type Page } from '@playwright/test';

async function openCheck(page: Page, query = '') {
  await page.goto(`/checks/hips-rim/${query}`);
  await expect(page.locator('#maps')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#map-load')).toBeEmpty();
}

test('the index previews and links to the check', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#feature-preview')).toBeVisible();
  await page.getByRole('link', {name: /HiPS distortion at the rim/}).click();
  await expect(page).toHaveURL(/\/checks\/hips-rim\/$/);
  await expect(page.getByRole('heading', {name: 'HiPS distortion at the rim'})).toBeVisible();
});

test('the same source has synchronized captures, mesh and deep links', async ({page}) => {
  const issues: string[] = [];
  page.on('pageerror', error => issues.push(error.message));
  await openCheck(page);
  await expect(page.locator('#centroid-metric')).toHaveText('6.8 → 0.2 px');
  await expect(page.locator('#shot-before')).toHaveAttribute('src', /rim-north-east\/before.png$/);
  await expect(page.locator('#shot-after')).toHaveAttribute('src', /rim-north-east\/after.png$/);
  await expect(page.locator('#map-before')).toHaveAttribute('width', '640');
  await expect(page.locator('#profile-before')).toBeVisible();
  await expect(page.locator('#polar-summary')).toContainText('40% of covered samples had higher error');
  await expect(page.getByRole('link', {name: 'View both polar caps'})).toHaveAttribute('href', /#polar-cap-ray-errors$/);
  await page.getByRole('button', {name: 'North polar cap'}).click();
  await expect(page.locator('#centroid-metric')).toHaveText('5.7 → 13.5 px');
  await expect(page.getByRole('button', {name: 'Difference'})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#rim-after-band')).toBeHidden();
  await expect(page.getByRole('link', {name: 'Link to this capture'})).toHaveAttribute('href', /case=polar-north$/);
  await page.reload();
  await expect(page.getByRole('button', {name: 'North polar cap'})).toHaveAttribute('aria-pressed', 'true');
  await expect(issues).toEqual([]);
});

test('all seven projections can be inspected with mouse and keyboard', async ({page}) => {
  await openCheck(page);
  for (const code of ['TAN', 'STG', 'MER', 'SIN', 'ZEA', 'MOL']) {
    await page.locator(`#projections [data-projection="${code}"]`).click();
    await expect(page.locator('#projection-status')).toHaveText('Recorded meshes identical');
    await expect(page.locator('#rms-before')).toHaveText(await page.locator('#rms-after').innerText());
  }
  await expect(page.locator('#profile-before')).toBeVisible();
  await expect(page.locator('#polar-summary')).toBeHidden();
  await page.locator('#projections [data-projection="AIT"]').click();
  await expect(page.locator('#projection-status')).toContainText('triangles changed');
  const map = page.locator('#map-before');
  await map.focus();
  const coordinates = await page.locator('#point-coordinates').innerText();
  await map.press('ArrowRight');
  await expect(page.locator('#point-coordinates')).not.toHaveText(coordinates);
  await expect(page).toHaveURL(/projection=AIT.*[?&]x=/);
  await page.getByRole('button', {name: 'Reversals'}).click();
  await expect(page.locator('#legend-title')).toHaveText('Triangle orientation');
});

test('a narrow screen retains both captures and interactive controls', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await openCheck(page, '?case=polar-south');
  await expect(page.locator('#centroid-metric')).toHaveText('9.8 → 18.7 px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.locator('#shot-before')).toBeVisible();
  await expect(page.locator('#shot-after')).toBeVisible();
  const output = process.env.ALADIN_CHECKS_SCREENSHOTS;
  if (output) {
    await page.screenshot({path: `${output}/mobile-polar.png`, fullPage: true});
    await page.setViewportSize({width: 1440, height: 1040});
    await openCheck(page);
    await page.locator('#shot-after').evaluate(async image => {
      if (image instanceof HTMLImageElement) await image.decode();
    });
    await page.screenshot({path: `${output}/desktop.png`, fullPage: true});
    await page.goto('/');
    await expect(page.locator('#feature-preview')).toBeVisible();
    await page.screenshot({path: `${output}/index.png`, fullPage: true});
  }
});
