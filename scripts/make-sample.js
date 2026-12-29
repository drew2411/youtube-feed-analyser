// Writes sample/watch-history.json so you can test the upload flow.
// Usage: node scripts/make-sample.js
const fs = require('fs');
const path = require('path');
require('../js/sample.js');

const out = path.join(__dirname, '..', 'sample', 'watch-history.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(globalThis.YTR.generateSample(), null, 2));
console.log(`Wrote ${out}`);
