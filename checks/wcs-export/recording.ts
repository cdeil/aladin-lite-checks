type Pair = [number, number];
type Header = {CTYPE1: string; CTYPE2: string; CDELT1: number; CDELT2: number; LONPOLE: number};
export type Prediction = 'exported' | 'signOnly' | 'corrected';
export type Star = {
  id: string;
  sky: Pair;
  viewer: Pair;
  png: Pair;
} & Record<Prediction, Pair>;

// These views correspond to the two catalogues and the controls on the page.
export const views = {
  mirror:  {projection: 'TAN', fov: 1,   mirrored: true,  roll: 27},
  zero:    {projection: 'TAN', fov: 1,   mirrored: true,  roll: 0},
  control: {projection: 'TAN', fov: 1,   mirrored: false, roll: 27},
  tan:     {projection: 'TAN', fov: 110, mirrored: false, roll: 0},
  sin:     {projection: 'SIN', fov: 110, mirrored: false, roll: 0},
};
export type View = (typeof views)[keyof typeof views] & {
  id: keyof typeof views;
  header: Header;
  correctedHeader: Header;
  stars: Star[];
};
type Recording = {version: string; revision?: string; width: number; height: number; center: Pair; cases: View[]};

export function offset(star: Star, key: Prediction | 'png') {
  const [x,y] = star[key];
  return Math.hypot(x - star.viewer[0], y - star.viewer[1]);
}

export function pixels(value: number) {
  if (value < 0.001) return '<0.001';
  return value.toFixed(value < 0.1 ? 3 : 1);
}

export async function fetchViews(folder: URL, fixed = false): Promise<View[]> {
  const response = await fetch(new URL(fixed ? 'fixed.json' : 'measurements.json', folder));
  if (!response.ok) throw Error('Could not read the PNG measurements');
  const {version, revision, width, height, center, cases}: Recording = await response.json();
  if (fixed && revision !== '97c26d3831fc862b7719f7213a5d0483ba4b28a7') throw Error('Unexpected patch');
  if (version !== '3.9.5' || width !== 640 || height !== 420 || center[0] !== 125 || center[1] !== -17) {
    throw Error('Unexpected viewer or field');
  }
  return Object.entries(views).map(([id, expected]) => {
    const view = cases.find(row => row.id === id);
    if (!view || view.projection !== expected.projection || view.fov !== expected.fov ||
        view.mirrored !== expected.mirrored || view.roll !== expected.roll ||
        view.stars.length !== 7 || view.stars.some((star,i) => star.id !== 'ABCDEFG'[i])) {
      throw Error('Unexpected view');
    }
    for (const header of [view.header, view.correctedHeader]) {
      if (header.CTYPE1 !== 'RA---' + view.projection || header.CTYPE2 !== 'DEC--' + view.projection ||
          ![header.CDELT1, header.CDELT2, header.LONPOLE].every(Number.isFinite)) {
        throw Error('Unexpected header');
      }
    }
    for (const {viewer, png, exported, signOnly, corrected, sky} of view.stars) {
      if (![viewer,png,exported,signOnly,corrected,sky].every(pair =>
          pair.length === 2 && pair.every(Number.isFinite)) ||
          ![viewer,png,exported,signOnly,corrected].every(([x,y]) => x > 0 && x < width && y > 0 && y < height)) {
        throw Error('Invalid marker');
      }
    }
    return view;
  });
}
