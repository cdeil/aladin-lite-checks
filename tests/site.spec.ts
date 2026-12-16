import { expect, test, type Page } from '@playwright/test';
import {capture} from './capture.ts';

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
    await capture(page, `${output}/mobile-polar.png`);
    await page.setViewportSize({width: 1440, height: 1040});
    await openCheck(page);
    await page.locator('#shot-after').evaluate(async image => {
      if (image instanceof HTMLImageElement) await image.decode();
    });
    await capture(page, `${output}/desktop.png`);
    await page.goto('/');
    await expect(page.locator('#feature-preview')).toBeVisible();
    await capture(page, `${output}/index.png`);
  }
});

test('all ten checks are reachable from the gallery with local previews', async ({page}) => {
  const issues: string[] = [];
  page.on('pageerror', err => issues.push(err.message));
  page.on('response', r => {if (r.status()>=400) issues.push(r.url());});
  await page.goto('/');
  await expect(page.locator('.feature')).toHaveCount(10);
  await expect(page.locator('#wcs-preview strong')).toHaveText(['489.6 px','91.1 px']);
  await expect(page.locator('#rays-preview strong')).toHaveText(['6.8 px','0.4 px','0.1 px']);
  await expect(page.locator('#render-preview dd')).toHaveText(['387 → 152','379 → 150']);
  const output = process.env.ALADIN_CHECKS_SCREENSHOTS;
  for (const width of [1440,1024,390,320]) {
    await page.setViewportSize({width,height:900});
    await expect(page.locator('#mesh-preview')).toBeVisible();
    await expect(page.locator('#trim-preview')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (output) await capture(page, output+'/home-'+width+'.png');
  }
  for (const path of ['pixel-rays/#rim-north-east','grid-zoom/','cube-frames/','render-cost/','wcs-export/']) {
    await page.locator('a.feature[href="./checks/'+path+'"]').click();
    expect(new URL(page.url()).pathname+new URL(page.url()).hash).toBe('/checks/'+path);
    await expect(page.getByRole('heading',{level:1})).toBeVisible();
    await page.getByRole('link',{name:'All checks'}).click();
  }
  expect(issues).toEqual([]);
});

test('both mesh comparisons use the same rim control', async ({page}) => {
  for (const pageName of ['hips-rim','projection-mesh']) {
    await page.goto('/checks/'+pageName+'/?case=control');
    await expect(page.getByRole('button',{name:'Rim control'})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#case-description')).toContainText('0.9734');
  }
});
