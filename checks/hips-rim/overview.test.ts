import {expect, test} from "bun:test";
import data from "./overview-data.json";
import {overviewMeasurements} from "./overview-data.ts";

test("the seven-projection overview matches the captured meshes", async () => {
  expect(data).toEqual(await overviewMeasurements());
});
