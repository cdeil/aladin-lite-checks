import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cubeViewer } from '../capture/cube-viewer.mjs';
import { c, frequency, spectralOrder } from '../capture/fits.mjs';
import { channels, properties, restFrequencyHz, slabs, target } from './cube.mjs';

const [scratchArgument, outputArgument] = process.argv.slice(2);
assert(scratchArgument && outputArgument, 'Usage: node check.mjs <scratch> <output>');
const scratch = resolve(scratchArgument), output = resolve(outputArgument);
await mkdir(output, {recursive:true});

const modes = {
  frequency: {label:'f', convert:hz=>hz},
  wavelength: {label:'λ', convert:hz=>c / hz},
  velocity: {label:'v', convert:hz=>c * (1 - hz/restFrequencyHz)},
};

// Observe the actual widget's two highlighted canvas labels, keeping every paint.
function traceLabels() {
  const write = CanvasRenderingContext2D.prototype.fillText;
  window.trace = [];
  CanvasRenderingContext2D.prototype.fillText = function(text,x,y) {
    if (this.canvas.classList.contains('spectra-labels')) {
      const plot = window.aladin.view.spectraDisplayer;
      if (x === 0 && y === plot.height - 100) window.trace.push({text});
      if (window.trace.length && typeof text === 'number') window.trace.at(-1).value = text;
    }
    return write.apply(this, arguments);
  };
}

async function hover(page, row, ch, directory) {
  await page.mouse.move(1,1);
  const marker = await page.evaluate(value=>{
    const plot = window.aladin.view.spectraDisplayer;
    const rect = plot.canvas.getBoundingClientRect();
    const index = plot.data.values.indexOf(value);
    window.trace.length = 0;
    return {
      index, frequencies:Array.from(plot.data.freqs), left:rect.left, top:rect.top,
      width:plot.width, height:plot.height, x:index*plot.scaleX,
    };
  },ch.value);
  assert(marker.index>=0);
  await page.mouse.move(marker.left+marker.x, marker.top+marker.height/2);
  await page.waitForFunction(()=>window.trace.length>0, null, {timeout:3000});
  const label = await page.evaluate(()=>window.trace.at(-1));
  assert.equal(label.value,ch.value);
  const [reading, unit] = label.text.split(' ');
  const scale = {MHz:1e6,GHz:1e9,mm:0.001,'km/s':1000}[unit];
  // Identify the displayed frequency by the painted text, independently
  // of how the widget maps a reversed plot index to a coordinate.
  const matches = marker.frequencies.filter(hz=>
    Math.abs(Number(reading)*scale / modes[row.unit].convert(hz)-1)<1e-6);
  assert.equal(matches.length,1);
  const image = row.id+'-'+ch.cell+'.png';
  await page.screenshot({path:join(directory,image),
    clip:{x:marker.left, y:marker.top, width:marker.width, height:marker.height}});
  const expectedHz = frequency(ch.cell);
  return {...ch, index:marker.index, expectedHz, labelHz:matches[0],
    expected:modes[row.unit].convert(expectedHz), observed:label.text, image};
}

async function capture(page, cell, unit, directory, fixed) {
  const centerHz = frequency(cell+0.5);
  const symbol = modes[unit].label;
  await page.locator('.aladin-spectra-unit select,select.aladin-spectra-unit').first().selectOption(symbol);
  await page.evaluate(value=>window.aladin.getBaseImageLayer().setFrequency({value,unit:'Hz'}),centerHz);
  await page.waitForFunction(({centerHz,channels,symbol})=>{
    const plot = window.aladin.view.spectraDisplayer;
    return plot?.unit.label===symbol && Math.abs(plot.data?.freq/centerHz-1)<1e-6
      && channels.every(({value})=>plot.data.values.includes(value));
  },{centerHz,channels,symbol},{timeout:10000});
  await page.waitForLoadState('networkidle');
  const snapshot = await page.evaluate(()=>{
    const {freqs, values} = window.aladin.view.spectraDisplayer.data;
    return {labelCount:freqs.length,sampleCount:values.length,masked:values.filter(Number.isNaN).length};
  });
  const row = {id:unit+'-'+cell,centerHz,centerCell:cell,unit,...snapshot,channels:[]};
  assert.equal(row.sampleCount-row.masked,channels.length);
  assert.equal(row.labelCount,fixed ? row.sampleCount : 304);
  assert.equal(row.sampleCount,300);
  for (const ch of channels) {
    const result = await hover(page,row,ch,directory);
    const offset = ch.cell-cell;
    assert.equal(result.index,unit==='frequency' ? 150+offset : 149-offset);
    assert.equal(result.labelHz, Math.fround(fixed ? result.expectedHz : frequency(96+result.index)));
    assert.equal(result.labelHz===Math.fround(result.expectedHz), fixed || (cell===246 && unit==='frequency'));
    row.channels.push(result);
  }
  console.log(row.id,row.labelCount,row.sampleCount,row.channels.map(ch=>ch.observed));
  return row;
}

const variants = ['before','after'];
const viewer = await cubeViewer({scratch,variants,properties,slabs,target,fov:1,width:900,height:540});
try {
  assert.notEqual(viewer.revisions.before,viewer.revisions.after);
  for (const variant of variants) {
    const fixed = variant==='after';
    const directory = fixed ? join(output,'after') : output;
    await mkdir(directory,{recursive:true});
    const {page,loaded} = await viewer.open(variant,traceLabels);
    const cases = [];
    for (const {cell} of channels) cases.push(await capture(page,cell,'frequency',directory,fixed));
    for (const unit of ['wavelength','velocity']) cases.push(await capture(page,246,unit,directory,fixed));
    const tiles = [...loaded].sort();
    assert.equal(tiles.filter(path=>path.includes('/Norder2_6/')).length,2);
    assert.deepEqual(viewer.errors,[]);
    const manifest = {browser:viewer.info,revision:viewer.revisions[variant],spectralOrder,restFrequencyHz,tiles,cases};
    await writeFile(join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    await page.close();
  }
} finally {
  await viewer.close();
}
