import {expect, test, type Page} from '@playwright/test';

const path = '/checks/render-cost/';
test.use({
  launchOptions: {chromiumSandbox: true, args: ['--mute-audio', '--disable-background-networking']},
});

test('switch workloads and timers, then reload the exact frame comparison', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(path);
  const charts = page.locator('#timing-chart article');
  await expect(charts).toHaveCount(3);
  await expect(charts.first()).toContainText('386.7');
  await expect(charts.first()).toContainText('151.7');
  await expect(charts.nth(1)).toContainText('−0.5%');
  await expect(charts.last()).toContainText('−27.4%');
  await expect(page.locator('#readback')).toContainText('2.10 ms');
  await page.getByRole('button', {name: 'GPU timer'}).click();
  await expect(charts.first()).toContainText('331.9');
  await expect(page.locator('#timing-status')).toContainText('exclude readback');
  await page.getByRole('button', {name: '1280 × 640'}).click();
  await expect(charts).toHaveCount(2);
  await page.getByLabel('Layers and sampling').selectOption('linear');
  await page.getByLabel('Geometry').selectOption('analytic');
  await expect(charts.first()).toContainText('1 layer');
  await expect(charts.first()).not.toContainText('1 fused');
  await page.reload();
  await expect(page.getByLabel('Geometry')).toHaveValue('analytic');
  await expect(page.getByLabel('Layers and sampling')).toHaveValue('linear');
  await expect(page.getByRole('button', {name: '1280 × 640'})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', {name: 'GPU timer'})).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', {name: '3200 × 1600'}).click();
  await expect(charts).toHaveCount(2);
  await page.getByLabel('Layers and sampling').selectOption('nearest');
  await expect(charts).toHaveCount(3);
  await page.getByLabel('Geometry').selectOption('base');
  await expect(page.locator('#errors')).toContainText('96');
  await expect(page.locator('#sky')).toHaveJSProperty('naturalWidth', 840);
  expect(errors).toEqual([]);
});

test('show all energy pairs, failed control and uncertainty on small screens', async ({page}) => {
  await page.goto(path);
  await expect(page.locator('.points i')).toHaveCount(32);
  await expect(page.locator('#energy-notes')).toContainText('Idle check failed');
  await expect(page.locator('#energy-notes')).toContainText('12.6%');
  await page.locator('#intervals summary').click();
  await expect(page.locator('#blocks td')).toHaveCount(64);
  await page.locator('#spread summary').click();
  await expect(page.locator('#distributions table')).toHaveCount(3);
  for (const width of [320, 350, 390, 440, 641, 768, 910, 1150, 1440]) {
    await page.setViewportSize({width, height: 780});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const clipped = await page
      .locator('article,table,.bar-row,.slope')
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className || n.tagName)
      );
    expect(clipped).toEqual([]);
  }
});

test('one failed recording leaves the other section usable and can be retried', async ({page}) => {
  await page.route('**/timing.json', (route) => route.abort(), {times: 1});
  await page.goto(path);
  await expect(page.locator('#timing-status')).toContainText('unavailable');
  await expect(page.locator('.points i')).toHaveCount(32);
  await page.getByRole('button', {name: 'Retry'}).click();
  await expect(page.locator('.chart')).toHaveCount(3);
});

async function openWhileLoading(page: Page, section: string, delayed = 'timing') {
  await page.goto('about:blank');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/' + delayed + '.json', async route => {
    await gate;
    await route.continue();
  }, {times: 1});
  await page.goto(path + '#' + section);
  const loaded = delayed === 'timing' ? '#intervals' : '#spread';
  await expect(page.locator(loaded)).toBeVisible();
  return async () => {
    release();
    await expect(page.locator('#spread')).toBeVisible();
    await expect(page.locator('#intervals')).toBeVisible();
  };
}

test('section links settle on the requested heading after the charts load', async ({page}) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height: 820});
    for (const section of ['precision', 'energy', 'method']) {
      const finish = await openWhileLoading(page, section);
      await finish();
      await expect(page.locator('#' + section + ' h2')).toBeInViewport();
    }
    const finish = await openWhileLoading(page, 'method', 'energy');
    await finish();
    await expect(page.locator('#method h2')).toBeInViewport();
  }
});

test('late charts respect reader input and navigation to a different section', async ({page}) => {
  await page.setViewportSize({width: 320, height: 820});
  const afterKey = await openWhileLoading(page, 'precision');
  await page.keyboard.press('Home');
  await afterKey();
  await expect(page.locator('h1')).toBeInViewport();

  const afterWheel = await openWhileLoading(page, 'precision');
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => window.scrollY > 0);
  await afterWheel();
  await expect(page.locator('#frame-title')).toBeInViewport();

  const afterHash = await openWhileLoading(page, 'method');
  await page.evaluate(() => { location.hash = 'time'; });
  await expect(page.locator('#frame-title')).toBeInViewport();
  await afterHash();
  await expect(page.locator('#frame-title')).toBeInViewport();
  await expect(page).toHaveURL(/#time$/);
});
