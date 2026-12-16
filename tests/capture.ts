import type {Page} from '@playwright/test';

// Settle the responsive layout and fit it into one viewport for optional captures.
export async function capture(page: Page, path: string) {
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  try {
    await page.setViewportSize({width: size.width, height});
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({path});
  } finally {
    await page.setViewportSize(size);
  }
}
