import {readFileSync} from 'node:fs';

const recording = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const {revisions, viewer, protocol, projections} = recording;
const samples = [];
for (const [key, size] of [['bigMs', '3200 × 1900'], ['smallMs', '640 × 380']]) {
  for (const {code, stats} of projections) {
    samples.push({code, size, values: stats.map(row => row[key])});
  }
}
console.log(JSON.stringify({
  revisions, viewer, protocol, methods: ['stock', 'shared', 'inverse'],
  units: 'ms per draw including one readback, batches kept in execution order', samples,
}, null, 2));
