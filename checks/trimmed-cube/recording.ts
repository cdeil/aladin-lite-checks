type Pixel = [number,number,number];
type Probe = {id: 'negative'|'positive'|'margin'; x: number; y: number; value: number | null; before: Pixel; after: Pixel};
type Cube = {
  browser: {engine: string; version: string};
  revisions: {before: string; after: string};
  width: number; height: number;
  trim: number[]; naxis: number[]; cuts: number[];
  before: string; after: string;
  probes: Probe[];
};

export async function fetchCube(folder: URL): Promise<Cube> {
  const response = await fetch(new URL('manifest.json',folder));
  if (!response.ok) throw Error('Could not read cube samples');
  const data: Cube = await response.json();
  if (![data.revisions.before,data.revisions.after].every(id => /^[a-f0-9]{40}$/.test(id))) {
    throw Error('Invalid revision');
  }
  for (const {x,y} of data.probes) {
    if (!(x >= 0 && x < data.width && y >= 0 && y < data.height)) throw Error('Invalid probe');
  }
  return data;
}
