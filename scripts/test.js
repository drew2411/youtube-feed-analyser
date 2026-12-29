// Quick sanity checks for the parser + stats (no browser needed).
// Usage: node scripts/test.js
const assert = require('assert');
require('../js/parser.js');
require('../js/stats.js');
require('../js/enrich.js');
require('../js/sample.js');
const YTR = globalThis.YTR;

// Durations
assert.strictEqual(YTR.parseISODuration('PT1H2M3S'), 3723);
assert.strictEqual(YTR.parseISODuration('PT45S'), 45);
assert.strictEqual(YTR.parseISODuration('P1DT1M'), 86460);
assert.strictEqual(YTR.parseISODuration('garbage'), 0);

// Loose HTML dates
assert.ok(YTR.parseLooseDate('Dec 27, 2026, 10:46:04\u202fPM IST') !== null);

// Parser: real Takeout JSON shape
const real = [
  { header: 'YouTube', title: 'Watched Cool Video', titleUrl: 'https://www.youtube.com/watch?v\u003dabcdefghijk',
    subtitles: [{ name: 'Chan A', url: 'https://www.youtube.com/channel/UC1' }], time: '2026-12-01T10:00:00.000Z', products: ['YouTube'] },
  { header: 'YouTube', title: 'Watched Ad', titleUrl: 'https://www.youtube.com/watch?v=zzzzzzzzzzz',
    time: '2026-12-01T11:00:00.000Z', details: [{ name: 'From Google Ads' }] },
  { header: 'YouTube', title: 'Watched a video that has been removed', time: '2026-12-01T12:00:00.000Z' },
  { header: 'YouTube', title: 'Watched Cool Video', titleUrl: 'https://www.youtube.com/watch?v=abcdefghijk&t=5s',
    subtitles: [{ name: 'Chan A' }], time: '2026-12-02T10:00:00.000Z' },
];
const parsed = YTR.parseTakeoutJSON(JSON.stringify(real));
assert.strictEqual(parsed.entries.length, 2);
assert.deepStrictEqual(parsed.skipped, { ads: 1, removed: 1 });
assert.strictEqual(parsed.entries[0].title, 'Cool Video');
assert.throws(() => YTR.parseTakeoutJSON('not json'));

// Stats
const s = YTR.computeStats(parsed.entries, null);
assert.strictEqual(s.total, 2);
assert.strictEqual(s.uniqueVideos, 1);
assert.strictEqual(s.longestStreak, 2);
assert.strictEqual(s.rewatched[0].count, 2);
assert.strictEqual(s.estHours, null);

const enriched = YTR.computeStats(parsed.entries, new Map([['abcdefghijk', { seconds: 1800, category: 'Gaming' }]]));
assert.strictEqual(enriched.estHours, 1);
assert.strictEqual(enriched.topCategory.name, 'Gaming');
assert.strictEqual(enriched.personality, 'Gamer Brain');

// Sample data end-to-end
const sample = YTR.parseTakeoutJSON(JSON.stringify(YTR.generateSample()));
assert.ok(sample.entries.length > 5000);
assert.deepStrictEqual(sample.skipped, { ads: 20, removed: 20 });
for (const range of Object.keys(YTR.RANGES)) {
  const st = YTR.computeStats(YTR.filterByRange(sample.entries, range), null);
  console.log(`${range.padEnd(3)} ${String(st.total).padStart(5)} videos | top: ${st.topChannels[0].name} (${st.topChannels[0].count}) | ${st.personality}`);
}
assert.strictEqual(YTR.computeStats([], null).personality, 'Nothing to see here');

console.log('All tests passed.');
