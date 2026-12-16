type Channel = {
  cell: number; value: number; index: number;
  expectedHz: number; labelHz: number; expected: number; observed: string; image: string;
};
type Row = {
  id: string; unit: 'frequency' | 'wavelength' | 'velocity'; centerCell: number; centerHz: number;
  labelCount: number; sampleCount: number; masked: number; channels: Channel[];
};
export type Spectra = {
  browser: {engine: string; version: string};
  revision: string;
  spectralOrder: number;
  restFrequencyHz: number;
  cases: Row[];
};

export function shift(channel: Channel, order: number) {
  const offset = Math.log10(channel.labelHz / channel.expectedHz) * 2 ** (order + 1) / 56;
  if (Math.abs(offset - Math.round(offset)) > 1e-5) throw Error('Hover label falls between spectral cells');
  return Math.round(offset) || 0;
}

export async function fetchSpectra(folder: URL): Promise<Spectra> {
  const response = await fetch(new URL('manifest.json', folder));
  if (!response.ok) throw Error('Missing spectra');
  const data: Spectra = await response.json();
  if (!/^[0-9a-f]{40}$/.test(data.revision)) throw Error('Invalid revision');
  return data;
}
