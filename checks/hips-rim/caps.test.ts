import {expect, test} from "bun:test";
import {measureAitCaps} from "./caps.ts";
import {readCapture} from "./measure.ts";

test("AIT cap RMS falls despite locally worse rays in both hemispheres", async () => {
  const mesh = await readCapture("AIT");
  const defaultGrid = measureAitCaps(mesh);
  expect([defaultGrid.width, defaultGrid.height]).toEqual([640, 320]);
  expect(defaultGrid.north).toMatchObject({domainCenters: 312, covered: 312, worse: 109});
  expect(defaultGrid.south).toMatchObject({domainCenters: 312, covered: 312, worse: 129});
  expect(defaultGrid.north.beforeRms).toBeCloseTo(0.98581, 5);
  expect(defaultGrid.north.afterRms).toBeCloseTo(0.62392, 5);
  expect(defaultGrid.south.beforeRms).toBeCloseTo(0.97846, 5);
  expect(defaultGrid.south.afterRms).toBeCloseTo(0.70823, 5);

  const fineGrid = measureAitCaps(mesh, 3200);
  expect(fineGrid.height).toBe(1600);
  expect(fineGrid.north).toMatchObject({domainCenters: 7666, covered: 7656, worse: 2763});
  expect(fineGrid.south).toMatchObject({domainCenters: 7666, covered: 7656, worse: 3315});
  expect(fineGrid.north.beforeRms).toBeCloseTo(0.95002, 5);
  expect(fineGrid.north.afterRms).toBeCloseTo(0.62997, 5);
  expect(fineGrid.south.beforeRms).toBeCloseTo(0.94300, 5);
  expect(fineGrid.south.afterRms).toBeCloseTo(0.71495, 5);
});
