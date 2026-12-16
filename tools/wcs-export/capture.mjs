import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';

const [, , directory, imageDir, revision] = process.argv;
if (revision) {
    assert.match(revision, /^[0-9a-f]{40}$/);
    assert.equal((await readFile(join(directory,'revision'),'utf8')).trim(), revision);
}
const source = revision ? join(directory, 'source-' + revision) : directory;
const { name, version } = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
assert.equal(name, 'aladin-lite');
assert.equal(version, '3.9.5');
const bundle = await readFile(join(directory, 'dist/aladin.js'));

const width = 640, height = 420, center = [125, -17];
const narrow = [
    [125.4, -17.005], [125.095, -16.789], [124.807, -16.864], [124.901, -17.065],
    [124.761, -17.148], [125.093, -17.216], [125.32, -16.94],
];
const wide = [[167, -24], [146, 6], [91, 0], [106, -18], [101, -37], [134, -40], [86, -19]];
const views = [
    { id: 'mirror', projection: 'TAN', fov: 1, roll: 27, mirrored: true, sky: narrow },
    { id: 'tan', projection: 'TAN', fov: 110, roll: 0, mirrored: false, sky: wide },
    { id: 'sin', projection: 'SIN', fov: 110, roll: 0, mirrored: false, sky: wide },
    { id: 'zero', projection: 'TAN', fov: 1, roll: 0, mirrored: true, sky: narrow },
    { id: 'control', projection: 'TAN', fov: 1, roll: 27, mirrored: false, sky: narrow },
];

// Everything, including the empty HiPS survey, stays inside Playwright.
const origin = 'http://127.0.0.1:8080';
const html = '<!doctype html><style>body{margin:0}#sky{height:100vh}</style><div id="sky"></div>';
const properties = `creator_did = ivo://example.test/sky
obs_title = Blank sky
hips_version = 1.4
hips_frame = equatorial
hips_order = 3
hips_order_min = 3
hips_tile_width = 64
hips_tile_format = png
`;
function black(width, height) {
    const png = new PNG({ width, height });
    for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
    return PNG.sync.write(png);
}
const tile = black(64, 64), allsky = black(27 * 64, 29 * 64);
function respond(route) {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    const send = (contentType, body) => route.fulfill({ contentType, body });
    if (path === '/') return send('text/html', html);
    if (path === '/viewer.js') return send('text/javascript', bundle);
    if (path === '/sky/properties') return send('text/plain', properties);
    if (path.endsWith('.png')) return send('image/png', path.endsWith('Allsky.png') ? allsky : tile);
    return route.fulfill({ status: 404 });
}

async function observe({ projection, fov, roll, mirrored, center, sky }) {
    const { default: A } = await import('/viewer.js');
    await A.init;
    const survey = A.imageHiPS('sky', {
        url: location.origin + '/sky', name: 'Blank sky', requestMode: 'same-origin', imgFormat: 'png',
    });
    await survey.query;
    const view = A.aladin('#sky', {
        survey, projection, fov, target: center.join(' '), cooFrame: 'ICRS',
        hipsList: [], log: false, samp: false, showReticle: false, backgroundColor: '#000000',
    });
    // Wait for the first resize, when the viewer adopts the landscape aspect ratio.
    for (let frame = 0; !(view.getFov()[1] < view.getFov()[0]); frame++) {
        if (frame === 120) throw Error('Layout did not settle');
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
    view.setRotation(roll);
    view.reverseLongitude(mirrored);
    const colors = ['#0000ff', '#00ff00', '#00ffff', '#ff0000', '#ff00ff', '#ffff00', '#ffffff'];
    const catalog = A.catalog({ shape: 'circle', sourceSize: 12, color: star => star.data.color });
    view.addCatalog(catalog);
    catalog.addSources(sky.map(([ra, dec], i) => A.source(ra, dec, { color: colors[i] })));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
        version: view.constructor.VERSION,
        header: view.getViewWCS(),
        viewer: sky.map(([ra, dec]) => Array.from(view.world2pix(ra, dec, 'ICRS'))),
        image: await view.getViewDataURL(),
    };
}

// The release writes an uncompressed AVM packet with no language tag or translation.
function metadata(bytes) {
    const prefix = Buffer.from('XML:com.adobe.xmp\0\0\0\0\0');
    for (let i = 8; i < bytes.length; i += 12 + bytes.readUInt32BE(i)) {
        if (bytes.toString('ascii', i + 4, i + 8) !== 'iTXt') continue;
        const chunk = bytes.subarray(i + 8, i + 8 + bytes.readUInt32BE(i));
        if (chunk.subarray(0, prefix.length).equals(prefix)) return chunk.toString('utf8', prefix.length);
    }
    throw Error('No XMP metadata in PNG');
}

// Identify each ring by colour alone. Pixel (0, 0) has its centre at (0.5, 0.5).
function locate(bytes) {
    const png = PNG.sync.read(bytes);
    assert.equal(png.width, width);
    assert.equal(png.height, height);
    const rings = Array.from({ length: 7 }, () => []);
    for (let i = 0; i < width * height; i++) {
        // The default export places its 142 × 83 logo here, clear of the catalogue.
        if (i % width >= width - 142 && Math.floor(i / width) >= height - 83) continue;
        const channel = j => png.data[4 * i + j] > 127;
        const code = 4 * channel(0) + 2 * channel(1) + channel(2);
        if (code) rings[code - 1].push([i % width + 0.5, Math.floor(i / width) + 0.5]);
    }
    return rings.map(points => {
        assert(points.length >= 36 && points.length <= 90, `Unexpected ring area ${points.length}`);
        return [0, 1].map(axis => {
            const values = points.map(p => p[axis]);
            return (Math.min(...values) + Math.max(...values)) / 2;
        });
    });
}

const browser = await chromium.launch({
    channel: 'chromium', headless: true, args: ['--mute-audio', '--enable-unsafe-swiftshader'],
});
try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const cases = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', respond);
    for (const { sky, ...view } of views) {
        await page.goto(origin);
        const snapshot = await page.evaluate(observe, { ...view, sky, center });
        assert.deepEqual(errors, []);
        assert.equal(snapshot.version, version);
        const bytes = Buffer.from(snapshot.image.split(',')[1], 'base64');
        const png = locate(bytes);
        if (imageDir) await writeFile(join(imageDir, view.id + '.png'), bytes);
        const stars = sky.map((point, i) => ({
            id: 'ABCDEFG'[i], sky: point, viewer: snapshot.viewer[i], png: png[i],
        }));
        cases.push({ ...view, header: snapshot.header, xmp: metadata(bytes), stars });
    }
    console.log(JSON.stringify({ version, revision, width, height, center, cases }));
} finally {
    await browser.close();
}
