import {test, expect} from 'bun:test';
import {offset, pixels, type View} from './recording.ts';

const url = new URL('../../public/checks/wcs-export/measurements.json', import.meta.url);
const {cases}: {cases: View[]} = await Bun.file(url).json();
const get = (id: View['id']) => cases.find(view => view.id === id)!;

test('all 35 measured PNG header positions agree after the fix with unchanged ring positions', async () => {
  const fixed: {cases: View[]} = await Bun.file(new URL('fixed.json',url)).json();
  expect(fixed.cases.map(v => v.id)).toEqual(cases.map(v => v.id));
  for (const view of fixed.cases) {
    const original = get(view.id);
    expect(view.stars).toHaveLength(7);
    for (const [i,star] of view.stars.entries()) {
      expect(star.sky).toEqual(original.stars[i].sky);
      expect(star.viewer).toEqual(original.stars[i].viewer);
      expect(star.png).toEqual(original.stars[i].png);
      expect(offset(star,'exported')).toBeLessThan(.001);
    }
    expect(view.header.CDELT1).toBeCloseTo(original.correctedHeader.CDELT1,10);
    expect(view.header.LONPOLE).toBe(original.correctedHeader.LONPOLE);
  }
});

test('all 35 PNG rings and calculated reference positions agree at their respective precision', () => {
  expect(cases).toHaveLength(5);
  for (const {stars} of cases) {
    expect(stars.map(s => s.id)).toEqual([...'ABCDEFG']);
    for (const star of stars) {
      expect(offset(star, 'png')).toBeLessThan(1);
      expect(offset(star, 'corrected')).toBeLessThan(.001);
      expect(pixels(offset(star, 'corrected'))).toBe('<0.001');
    }
  }
});

test('the 27° reflection preserves y. Changing only CDELT1 leaves a vertical miss', () => {
  const {stars,header,correctedHeader} = get('mirror');
  expect([header.LONPOLE,correctedHeader.LONPOLE]).toEqual([207,153]);
  expect(header.CDELT1).toBeLessThan(0);
  expect(correctedHeader.CDELT1).toBeGreaterThan(0);
  for (const [i,point] of stars.entries()) {
    const control = get('control').stars[i];
    const zero = get('zero').stars[i];
    expect(point.sky).toEqual(control.sky);
    expect(point.sky).toEqual(zero.sky);
    expect(point.viewer[0] + control.viewer[0]).toBeCloseTo(640, 5);
    expect(point.viewer[1]).toBeCloseTo(control.viewer[1], 5);
    expect(point.signOnly[0] + point.exported[0]).toBeCloseTo(640, 5);
    expect(point.signOnly[1]).toBeCloseTo(point.exported[1], 5);
    expect(offset(zero,'signOnly')).toBeLessThan(.01);
    expect(offset(control,'exported')).toBeLessThan(.01);
  }
  expect(pixels(offset(stars[0],'exported'))).toBe('489.6');
  expect(pixels(offset(stars[0],'signOnly'))).toBe('222.3');
});

test('wide TAN moves out and wide SIN moves in for the same sky coordinates', () => {
  const radius = ([x,y]: number[]) => Math.hypot(x - 320,y - 210);
  for (const [i,tan] of get('tan').stars.entries()) {
    const sin = get('sin').stars[i];
    expect(tan.sky).toEqual(sin.sky);
    expect(radius(tan.exported)).toBeGreaterThan(radius(tan.viewer));
    expect(radius(sin.exported)).toBeLessThan(radius(sin.viewer));
  }
});
