import { test, expect } from "@playwright/test";
import {capture} from './capture.ts';

test("pick a projection and inspect the original pixels and timing spread", async ({ page }) => {
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.goto("/checks/pixel-rays/#polar-south");
  const source = page.locator("#source");
  await expect(source).toHaveValue("polar-south");
  await expect(page.locator("#panes figure")).toHaveCount(3);
  await expect(page.locator("#profile polyline")).toHaveCount(3);
  await expect(page.locator("tbody tr")).toHaveCount(7);
  const screen = process.env.ALADIN_CHECKS_SCREENSHOTS;
  if (screen) {
    await page.goto("/checks/pixel-rays/#rim-north-east");
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({width,height:850});
      await page.locator("#panes img").evaluateAll((imgs) =>
        Promise.all(imgs.map(img => (img as HTMLImageElement).decode())));
      await capture(page, screen+"/rays-"+width+".png");
    }
    await page.setViewportSize({width:1280,height:850});
    await page.goto("/checks/pixel-rays/#polar-south");
  }
  await expect(page.locator("#runs strong")).toHaveText(["531 µs438–625", "594 µs500–672", "500 µs453–797", "438 µs438–563", "500 µs438–734", "688 µs578–750"]);
  const band = page.getByRole("slider", {name: "Inspect radial band"});
  await expect(band).toHaveAttribute("aria-valuetext", /98–100% of radius/);
  const rim = await page.locator("#legend b").allTextContents();
  await band.press("Home");
  await expect(band).toHaveAttribute("aria-valuetext", /0–2% of radius/);
  expect(await page.locator("#legend b").allTextContents()).not.toEqual(rim);
  await page.locator("#profile").click({position:{x:650,y:100}});
  await expect(band).not.toHaveValue("0");
  await page.getByRole("button", { name: "Next source" }).click();
  await expect(source).toHaveValue("polar-north");
  await expect(page).toHaveURL(/#polar-north$/);
  await page.getByRole("button", { name: "Show MOL source" }).click();
  await expect(source).toHaveValue("mol-edge");
  await expect(page.locator("#radial")).toContainText("MOL");
  await expect(page.locator("#projection")).toHaveValue("MOL");
  await page.locator("#size").selectOption("640 × 380");
  await expect(page.locator("#runs strong").last()).toContainText("344 µs");
  await page.locator("#projection").selectOption("TAN");
  await expect(page.locator("#runs strong").last()).toContainText("250 µs");
  await page.locator("#metric").selectOption("missing");
  await expect(page.locator("tr.selected td")).toHaveText(["672", "552", "0"]);
  await page.locator("#metric").selectOption("fold");
  await expect(page.locator("tr.selected td")).toHaveText(["8,654", "12", "0"]);
  await expect(page.locator("#orientation")).toContainText("5,311");
  await page.locator("#metric").selectOption("bytes");
  await expect(page.locator("tr.selected td").last()).toHaveText("66");
  await page.setViewportSize({ width: 360, height: 780 });
  for (const id of [
    "rim-north-east",
    "mol-south",
    "sin-edge",
    "zea-edge",
    "mer-edge",
    "tan-edge",
    "stg-edge",
  ]) {
    await source.selectOption(id);
    await page
      .locator("#panes img")
      .evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode())));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expect(page.locator("tr.selected")).toHaveCount(1);
    expect(
      await page.locator("#panes figure").evaluateAll((figures) =>
        figures.every((figure) => {
          const card = figure.getBoundingClientRect();
          const field = figure.querySelector(".crop")!.getBoundingClientRect();
          const text = figure.querySelector("strong")!.getBoundingClientRect();
          return (
            text.left >= card.left &&
            text.right <= card.right &&
            text.top >= field.bottom &&
            text.bottom <= card.bottom
          );
        }),
      ),
    ).toBe(true);
  }
  await page.setViewportSize({width:320,height:780});
  for (const option of ["peak", "rms", "missing", "extra", "fold", "center", "rim", "bytes"]) {
    await page.locator("#metric").selectOption(option);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  expect(issues).toEqual([]);
});

test('all four comparison selectors retain their touch targets', async ({page}) => {
  await page.goto('/checks/pixel-rays/#timing');
  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height: 820});
    const heights = await page.locator('select').evaluateAll(fields =>
      fields.map(field => field.getBoundingClientRect().height));
    expect(heights).toHaveLength(4);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  }
});
