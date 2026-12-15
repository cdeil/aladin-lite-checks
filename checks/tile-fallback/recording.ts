export const versions = ['before', 'after', 'develop'] as const;
type Image = {
  image: string;
  tilesLoaded: number; baseTilesLoaded: number;
  allskyRequests: number; allskyLoaded: number;
  cellsSeen: number; probe: number[] | null; centerPixel: number[]; filledPercent: number;
};
export type View = {id: 'wide' | 'zoom'; projection: string; fovDegrees: number; title: string}
  & Record<typeof versions[number], Image>;

type Recording = {
  browser: {engine: string; version: string; cssViewport: [number,number]};
  revisions: Record<typeof versions[number],string>;
  tileWidth: number;
  cases: View[];
};

export async function fetchTiles(folder: URL): Promise<Recording> {
  const response = await fetch(new URL('manifest.json', folder));
  if (!response.ok) throw Error('Could not load tile check');
  const data: Recording = await response.json();
  if (data.tileWidth !== 64 || !['wide','zoom'].every(id => data.cases.some(item => item.id === id))) {
    throw Error('Missing tile view');
  }
  for (const version of versions) {
    if (!/^[0-9a-f]{40}$/.test(data.revisions[version])) throw Error('Invalid revision');
    for (const view of data.cases) {
      const row = view[version];
      if (row.allskyLoaded || !(row.filledPercent >= 0 && row.filledPercent <= 100)) {
        throw Error('Invalid tile recording');
      }
    }
  }
  return data;
}
