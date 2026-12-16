import {expect, test} from '@playwright/test';
import type {View} from '../checks/wcs-export/recording.ts';
import {capture} from './capture.ts';

const root = '/checks/wcs-export/';
const output = process.env.ALADIN_CHECKS_SCREENSHOTS;

test('the patch shows measured PNG positions and header values at a shareable URL', async ({page}) => {
  await page.goto(root + '?case=mirror&header=fixed');
  await expect(page.getByRole('radio',{name:/With fix/})).toBeChecked();
  await expect(page.locator('#distance')).toHaveText('A · <0.001 px');
  await expect(page.locator('.positions td')).toHaveText(['536.56','324.21','536.56','324.21','537','324']);
  await page.locator('summary').click();
  await expect(page.locator('#compared')).toHaveText('With fix');
  await expect(page.locator('#parameters tr').last().locator('td')).toHaveText(['207','153']);
  if (output) await capture(page,output+'/wcs-fixed.png');
  await page.getByRole('radio',{name:'TAN',exact:true}).check();
  await expect(page.locator('#permalink')).toHaveAttribute('href','?case=tan&header=fixed');
  await expect(page.locator('#distance')).toHaveText('A · <0.001 px');
  await page.getByRole('radio',{name:/PNG header/}).check();
  await expect(page.locator('#distance')).toHaveText('A · 91.1 px');
});

test('the selected header and star follow the keyboard, marker clicks and browser history', async ({page}) => {
  const issues: string[] = [];
  page.on('pageerror', err => issues.push(err.message));
  page.on('request', req => {if (new URL(req.url()).hostname !== '127.0.0.1') issues.push(req.url());});
  await page.goto(root);
  await expect(page.locator('#distance')).toHaveText('A · 489.6 px');
  await expect(page.locator('.positions td')).toHaveText(['536.56','324.21','100.31','101.93','537','324']);
  await expect(page.getByRole('link',{name:/Measurements/})).toHaveAttribute('href','./measurements.json');
  await expect(page.getByRole('link',{name:/Reproduce/})).toHaveAttribute('href',/\/tools\/wcs-export$/);
  await page.getByRole('radio',{name:/PNG header/}).press('ArrowRight');
  await expect(page.locator('#distance')).toHaveText('A · 222.3 px');
  await expect(page.locator('.positions td')).toHaveText(['536.56','324.21','539.69','101.93','537','324']);
  if (output) await capture(page, output+'/wcs-sign.png');
  await page.locator('[data-star="G"] .source .hit').click();
  await expect(page.locator('#permalink')).toHaveAttribute('href','?case=mirror&star=G&header=signOnly');
  await expect(page.locator('#distance')).toHaveText('G · 181.2 px');
  await expect(page.locator('#finding')).toContainText('star G 391.8 pixels');
  await page.getByRole('radio',{name:'G',exact:true}).press('ArrowLeft');
  await expect(page.locator('#marker')).toHaveText('Star F');
  await page.goBack();
  await expect(page.getByRole('radio',{name:'G',exact:true})).toBeChecked();
  await page.goForward();
  await expect(page.locator('#marker')).toHaveText('Star F');
  await page.getByRole('radio',{name:/Reference/}).check();
  await page.reload();
  await expect(page.locator('#distance')).toHaveText('F · <0.001 px');
  await expect(page.getByRole('radio',{name:/Reference/})).toBeChecked();
  expect(issues).toEqual([]);
});

test('each field plots its own measured vectors and limits sign changes to mirrors', async ({page}) => {
  const {cases}: {cases: View[]} = await (await page.request.get(root + 'measurements.json')).json();
  await page.goto(root + '?case=sin&header=signOnly');
  await expect(page.locator('#distance')).toHaveText('A · 36.7 px');
  await expect(page.getByRole('radio',{name:/Sign only/})).toHaveCount(0);
  await page.locator('summary').click();
  for (const view of cases) {
    await page.locator(`[name="field"][value="${view.id}"]`).check();
    await expect(page.locator('#summary .current a')).toHaveAttribute('href','?case=' + view.id);
    await expect(page.locator('#parameters tr').last().locator('td')).toHaveText(
      [String(view.header.LONPOLE),String(view.correctedHeader.LONPOLE)]);
    for (const key of ['exported', 'signOnly', 'corrected'] as const) {
      const radio = page.locator(`[name="header"][value="${key}"]`);
      if (key === 'signOnly' && !view.mirrored) {
        await expect(radio).toBeHidden();
        continue;
      }
      await radio.check();
      const markers = await page.locator('#field [data-star]').evaluateAll(groups => groups.map(group =>
        [...group.querySelectorAll<SVGGElement>('.source, .target')].map(marker => {
          const {e,f} = marker.transform.baseVal.getItem(0).matrix;
          return [e,f];
        })));
      expect(markers).toHaveLength(7);
      view.stars.forEach((star,i) => {
        [star[key],star.viewer].forEach((pair,j) =>
          pair.forEach((value,k) => expect(markers[i][j][k]).toBeCloseTo(value, 3)));
      });
    }
  }
  await page.getByRole('link',{name:'110° TAN'}).click();
  await expect(page.locator('#distance')).toHaveText('A · 91.1 px');
  await page.getByRole('radio',{name:'TAN',exact:true}).press('ArrowRight');
  await expect(page.locator('#distance')).toHaveText('A · 36.7 px');
  await page.goBack();
  await expect(page.locator('#distance')).toHaveText('A · 91.1 px');
});

test('the field, readouts and header values fit desktop and phone screens', async ({page}) => {
  for (const width of [1440,1024,390,320]) {
    await page.setViewportSize({width,height:900});
    await page.goto(root + '?case=mirror');
    await expect(page.locator('#field')).toBeVisible();
    if (output) await capture(page, output+'/wcs-'+width+'.png');
    await page.locator('summary').click();
    for (const id of ['mirror','tan','sin']) {
      await page.locator(`[name="field"][value="${id}"]`).check();
      await expect(page.locator('#parameters')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (output && (width === 1440 || width === 320)) await capture(page, output+'/wcs-'+id+'-'+width+'.png');
    }
  }
});

test('a nearby marker cannot intercept the selected prediction label on phones', async ({page}) => {
  await page.goto(root + '?case=mirror&star=B&header=signOnly');
  for (const width of [320,390,550]) {
    await page.setViewportSize({width,height:900});
    const label = page.locator('#field [data-star="B"] .target text');
    await expect(label).toBeVisible();
    const box = (await label.boundingBox())!;
    await page.mouse.click(box.x + box.width/2, box.y + box.height/2);
    await expect(page.locator('#marker')).toHaveText('Star B');
  }
});

test('a mismatched recording never labels a SIN field as TAN', async ({page}) => {
  await page.route('**/measurements.json', async route => {
    const data = await (await route.fetch()).json();
    data.cases.find((row: View) => row.id === 'tan').projection = 'SIN';
    await route.fulfill({json:data});
  });
  await page.goto(root + '?case=tan');
  await expect(page.locator('#status')).toContainText('Could not load');
  await expect(page.locator('#check')).toBeHidden();
});
