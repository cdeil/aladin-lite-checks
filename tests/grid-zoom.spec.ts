import {expect, test} from '@playwright/test';
import {capture} from './capture.ts';

test('a zoom changes the parallel while the original label stays the same', async ({page}) => {
  await page.goto('/checks/grid-zoom/');
  const wide = page.locator('#wide');
  const close = page.locator('#close');
  await expect(page.getByRole('radio', {name:'Both fields'})).toBeChecked();
  await expect(page.getByRole('img')).toHaveCount(4);
  await expect(wide.locator('code')).toHaveText(['−59 17 60.000', '−59 15 00.000']);
  await expect(close.locator('code')).toHaveText(['−59 17 60.000', '−59 20 00.000']);
  const url = await page.getByRole('link',{name:/Full capture/}).getAttribute('href');
  // Check that each SVG crop includes the fixed cross and the correct nearest
  // grid line, using the pixels of the same capture the browser displays.
  const positions = await page.locator('.fields svg').evaluateAll(async (views, url) => {
    const source = new Image();
    source.src = url!;
    await source.decode();
    return views.map((view,index) => {
      const {x,y,width,height} = (view as SVGSVGElement).viewBox.baseVal;
      const image = view.querySelector('image')!;
      if (new URL(image.href.baseVal, document.baseURI).href !== source.src) throw Error('Wrong image');
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.canvas.width = width;
      ctx.canvas.height = height;
      ctx.drawImage(source,-x,-y);
      const data = ctx.getImageData(40,0,1,height).data;
      // The solid horizontal arm sits four pixels right of the antialiased stem.
      const arm = ctx.getImageData(44,0,1,height).data;
      const grid = [], cross = [];
      for (let row = 0; row < height; row++) {
        const [r,g,b] = data.subarray(row*4,row*4+3);
        if (g > 175 && b > 140 && r < 160) grid.push(row);
        if (arm[row*4] === 255 && arm[row*4+1] === 202 && arm[row*4+2] === 105) cross.push(row);
      }
      if (!grid.length || !cross.length) throw Error('Missing line or cross');
      const centre = (values: number[]) => (Math.min(...values)+Math.max(...values)+1)/2;
      // Measure from the top of each 320 px frame. The drawn cross has a
      // small offset from the geometric centre of the viewer.
      const frameTop = index < 2 ? 119 : 478;
      return {line: y - frameTop + centre(grid), cross: centre(cross)};
    });
  },url);
  expect(positions.map(p => p.line)).toEqual([137,137,176,176]);
  expect(positions.map(p => p.cross)).toEqual([44.5,44.5,44.5,44.5]);
  const screen = process.env.ALADIN_CHECKS_SCREENSHOTS;
  for (const width of [1280,390,320]) {
    await page.setViewportSize({width,height:820});
    await page.getByRole('radio',{name:'Both fields'}).check();
    await expect(wide).toBeVisible();
    await expect(close).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (screen) await capture(page, screen+'/grid-'+width+'.png');
    const first = page.getByRole('radio',{name:'1.40°'});
    await first.check();
    await expect(close).toBeHidden();
    const y = (await wide.locator('svg').first().boundingBox())!.y;
    await first.press('ArrowRight');
    await expect(wide).toBeHidden();
    await expect(close).toBeVisible();
    expect((await close.locator('svg').first().boundingBox())!.y).toBe(y);
  }
});
