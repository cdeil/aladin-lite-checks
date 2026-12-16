import {expect, test, type Page} from '@playwright/test';

async function ready(page: Page) {
  await expect(page.locator('#maps')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#map-load')).toBeEmpty();
  await page.locator('#shot-pair img').evaluateAll(images =>
    Promise.all(images.map(image => (image as HTMLImageElement).decode())));
}

test('polar comparison links to the measured source and a full cost breakdown', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#mesh-preview')).toBeVisible();
  await expect(page.locator('#mesh-preview strong')).toHaveCount(3);
  const table = page.locator('#cost');
  await expect(table.locator('tbody tr')).toHaveCount(7);
  await expect(table.locator('thead')).toContainText('Draw + read (ms)');
  await table.getByRole('button', {name:'Geometry'}).click();
  await expect(table.locator('thead')).toContainText('Triangles');
  await table.getByRole('button', {name:'Timing'}).click();
  await expect(table.locator('tbody tr:first-child td small')).toHaveCount(4);
  await table.getByRole('button', {name:'AIT rim only'}).click();
  await expect(table.locator('tbody a').first()).toHaveAttribute('href',/hips-rim\/\?projection=AIT#inspect$/);
  await table.getByRole('button', {name:'Projection mesh'}).click();
  await expect(table.locator('tbody a').first()).toHaveAttribute('href',/projection-mesh\/\?projection=AIT#inspect$/);
  await page.getByRole('link', {name:/HiPS at the poles and rim/}).click();
  await ready(page);
  await expect(page.locator('[data-case="polar-south"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#centroid-metric')).toContainText('9.8 →');
  await expect(page.locator('#polar-summary')).toContainText('North');
  await expect(page.locator('#polar-summary')).toContainText('South');
  await page.locator('#cases [data-case=polar-north]').click();
  await expect(page.locator('#centroid-metric')).toContainText('5.7 →');
  await expect(page.locator('#shot-after')).toHaveAttribute('src', /polar-north\/after.png$/);
  await page.locator('#polar-summary a').click();
  await expect(page.locator('#poles table')).toHaveCount(2);
  await expect(page.locator('#poles tbody tr')).toHaveCount(12);
  await expect(page.locator('#poles tbody tr:last-child').first()).toContainText('89.99°');
  await page.locator('#poles a[href="?case=mol-south"]').click();
  await ready(page);
  await expect(page.locator('#projections [aria-pressed=true] strong')).toHaveText('MOL');
  await expect(page.locator('#shot-after')).toHaveAttribute('src',/mol-south\/after.png$/);
});

test('coverage and unwrapped rim inspections follow the projection across all seven maps', async ({page}) => {
  const issues: string[] = [];
  page.on('pageerror',error => issues.push(error.message));
  await page.goto('/checks/projection-mesh/?view=coverage');
  await ready(page);
  await expect(page.locator('#map-title-before')).toHaveText('Coverage change');
  await expect(page.locator('#rim-before-label')).toContainText('Coverage');
  await expect(page.locator('#rim-profile .section-top')).toContainText('0.05%');
  const gaps = await page.locator('#profile-before').evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
    return pixels.some((channel,i) => i % 4 === 0 && channel > 80);
  });
  expect(gaps).toBe(true);
  await expect(page.locator('#rim-after-band')).toBeHidden();
  await page.getByRole('button',{name:'Inspect a lost sample'}).click();
  await expect(page.locator('#point-context')).toContainText('Only the original mesh');
  await expect(page.locator('#point-after')).toHaveText('—');
  await page.getByRole('button',{name:'Inspect a gained sample'}).click();
  await expect(page.locator('#point-context')).toContainText('Only the new mesh');
  await expect(page.locator('#point-before')).toHaveText('—');
  await page.locator('#profile-before').press('ArrowRight');
  const point = await page.locator('#point-coordinates').innerText();
  await page.reload();
  await ready(page);
  await expect(page.locator('#point-coordinates')).toHaveText(point);
  await page.locator('[data-layer=difference]').click();
  await expect(page.locator('#legend-title')).toHaveText('Change in angular error');
  for (const code of ['MOL','SIN','ZEA','MER','TAN','STG','AIT']) {
    await page.locator(`#projections [data-projection="${code}"]`).click();
    await ready(page);
    await expect(page.locator('#coverage-note')).toContainText(/common samples .* gained .* lost/);
    await expect(page.locator('#quick dd')).toHaveCount(4);
    await expect(page.locator('#projection-status')).toContainText('triangles');
    if (['STG','TAN'].includes(code)) {
      await expect(page.locator('#centroid-metric')).toHaveText('Identical pixels');
      await expect(page.locator('#rms-before')).toHaveText(await page.locator('#rms-after').innerText());
    } else {
      await expect(page.locator('#rms-before')).not.toHaveText(await page.locator('#rms-after').innerText());
    }
  }
  await page.locator('#cost button[data-code="MER"]').click();
  await ready(page);
  await expect(page.locator('#rim-profile')).toBeHidden();
  await expect(page.locator('#shot-after')).toHaveAttribute('src',/mer-edge\/after.png$/);
  expect(issues).toEqual([]);
});

test('small screens keep projection controls and measurement tables within the viewport', async ({page}) => {
  for (const width of [320,360]) {
    await page.setViewportSize({width,height:800});
    await page.goto('/');
    await expect(page.locator('#cost table')).toBeVisible();
    await expect(page.locator('#mesh-preview')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.goto('/checks/projection-mesh/?case=mol-north');
    await ready(page);
    for (const name of ['Overview','Geometry','Timing','Accuracy']) {
      await page.locator('#cost').getByRole('button',{name}).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.locator('#cost th, #cost td, #poles th, #poles td').evaluateAll(cells =>
        cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1))).toBe(true);
    }
  }
});

for (const [name, asset] of [
  ['mesh','projection-mesh/captures/spots/polar-south/after.png'],
  ['wcs','wcs-export/measurements.json'],
]) test(`the cost fragment settles on the table after a delayed ${name} preview`, async ({page}) => {
  for (const width of [390,1280]) {
    await page.setViewportSize({width,height:800});
    await page.goto('about:blank');
    let release!: () => void;
    const pending = new Promise<void>(resolve => {release = resolve;});
    await page.route('**/' + asset, async route => {
      await pending;
      await route.continue();
    }, {times:1});
    await page.goto('/#cost', {waitUntil:'domcontentloaded'});
    await expect(page.locator('#cost thead')).toBeVisible();
    await expect(page.locator('#' + name + '-preview')).toBeHidden();
    release();
    await expect(page.locator('#mesh-preview')).toBeVisible();
    await expect(page.locator('#wcs-preview')).toBeVisible();
    await expect(page.locator('#tile-preview')).toBeVisible();
    await expect(page.locator('#trim-preview')).toBeVisible();
    await expect(page.locator('#cost thead')).toBeInViewport();
    await expect(page.locator('#cost tbody tr').first()).toBeInViewport();
  }
});
