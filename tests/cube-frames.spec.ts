import {expect, test} from '@playwright/test';
import {capture} from './capture.ts';

test('switching the display frame moves neither the target nor the fixed marker', async ({page}) => {
  await page.goto('/checks/cube-frames/?case=map');
  const metrics = page.locator('.metric strong');
  await expect(metrics).toHaveText(['60','222']);
  await expect(page.locator('.after img')).toHaveAttribute('src', /galactic-icrs-map.png$/);
  await expect(page.getByRole('link',{name:/View the patch/})).toHaveAttribute('href',/5ef66b2c/);
  const output = process.env.ALADIN_CHECKS_SCREENSHOTS;
  if (output) await capture(page, output+'/map.png');
  await page.getByRole('button',{name:'Galactic'}).click();
  await expect(metrics).toHaveText(['222','222']);
  await expect(page).toHaveURL(/case=map&control=1$/);
  await page.reload();
  await expect(page.locator('#context')).toContainText('Control');
  await page.getByRole('button',{name:'ICRS'}).press('Enter');
  await expect(metrics).toHaveText(['60','222']);
});

test('the spectrum compares the four channel values and offers an ICRS control', async ({page}) => {
  await page.goto('/checks/cube-frames/');
  await page.getByRole('button',{name:'Spectrum'}).click();
  await expect(page).toHaveURL(/case=spectrum$/);
  await page.reload();
  const values = ['9','20','35','13'];
  await expect(page.locator('.before .bars')).toHaveText('No finite values');
  await expect(page.locator('.after .bars span')).toHaveText(values);
  await expect(page.locator('.after img')).toHaveAttribute('src', /galactic-gal-spectrum.png$/);
  await expect(page.getByRole('link',{name:/View the patch/})).toHaveAttribute('href',/1a950300/);
  for (const width of [1220,390,320]) {
    await page.setViewportSize({width,height:800});
    await page.locator('#pair img').evaluateAll(nodes=>Promise.all(nodes.map(n=>(n as HTMLImageElement).decode())));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    const output = process.env.ALADIN_CHECKS_SCREENSHOTS;
    if (output) await capture(page, output+'/spectrum-'+width+'.png');
  }
  await page.getByRole('button',{name:'ICRS'}).click();
  await expect(page.locator('.before .bars span')).toHaveText(values);
  await expect(page.locator('.after .bars span')).toHaveText(values);
  await expect(page.locator('#context')).toContainText('Tile 3');
});
