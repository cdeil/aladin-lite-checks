import {expect, test} from 'bun:test';
import {shift, type Spectra} from './recording.ts';

const offsets: Record<string,number[]> = {
  'frequency-246':[0,0,0], 'frequency-247':[-1,-1,-1], 'frequency-248':[-2,-2,-2],
  'wavelength-246':[-1,-3,-5], 'velocity-246':[-1,-3,-5],
};

for (const fixed of [false,true]) {
  const name = fixed ? 'all hover labels match the sample after the fix' : 'mislabeled samples reproduce the original offsets';
  test(name, async () => {
    const captures = new URL('../../public/checks/spectral-labels/captures/',import.meta.url);
    const folder = fixed ? new URL('after/',captures) : captures;
    const data: Spectra = await Bun.file(new URL('manifest.json',folder)).json();
    expect(data.cases.map(item => item.id)).toEqual(Object.keys(offsets));
    expect(data.spectralOrder).toBe(8);
    expect(data.restFrequencyHz).toBe(1.15e9);
    for (const view of data.cases) {
      expect(view.labelCount).toBe(fixed ? 300 : 304);
      expect(view.sampleCount).toBe(300);
      expect(view.masked).toBe(297);
      expect(view.channels.map(item => item.value)).toEqual([18,34,11]);
      expect(view.channels.map(item => item.cell)).toEqual([246,247,248]);
      expect(view.channels.map(item => shift(item,data.spectralOrder))).toEqual(fixed ? [0,0,0] : offsets[view.id]);
      for (const item of view.channels) {
        const expectedHz = 10 ** (-18 + 56 * item.cell / 512);
        const expected = view.unit === 'frequency' ? expectedHz
          : view.unit === 'wavelength' ? 299792458 / expectedHz
          : 299792458 * (1 - expectedHz / data.restFrequencyHz);
        expect(item.expected).toBeCloseTo(expected,5);
        expect(item.expectedHz).toBeCloseTo(expectedHz,5);
        const [number, unit] = item.observed.split(' ');
        const raw = Number(number);
        const observedHz = unit === 'MHz' ? raw * 1e6 : unit === 'GHz' ? raw * 1e9
          : unit === 'mm' ? 299792458 / (raw * 1e-3)
          : unit === 'km/s' ? data.restFrequencyHz * (1 - raw * 1e3 / 299792458)
          : NaN;
        expect(Math.abs(observedHz / item.labelHz - 1)).toBeLessThan(1e-7);
        if (fixed) expect(Math.abs(observedHz / expectedHz - 1)).toBeLessThan(1e-7);
        expect(await Bun.file(new URL(item.image,folder)).exists()).toBe(true);
      }
    }
  });
}
