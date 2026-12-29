// Generates fake Google Takeout watch history (same JSON shape as the real export) for demos/testing.
// All channels and videos are fictional.
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});
  const DAY = 86400000;

  const CHANNELS = [
    ['Pixel Forge Gaming', 26, ['Speedrunning Every Boss', 'I Beat The Game Blindfolded', 'Ranking Every Weapon', '100 Days In Hardcore']],
    ['Lofi Lagoon', 18, ['beats to study to', 'rainy night jazz mix', '3am coding playlist']],
    ['Quantum Kitchen', 14, ['Perfect Ramen In 10 Minutes', 'I Tried Every Instant Noodle', 'Science Of Crispy Fries']],
    ['The Byte Lab', 13, ['Building A PC From Scraps', 'Why Your Wifi Is Slow', 'I Coded An OS In A Week']],
    ['Orbit Explained', 11, ['How Big Is The Universe Really', 'What If The Moon Disappeared', 'Black Holes In 8 Minutes']],
    ['Daily Drip News', 9, ['Morning Briefing', 'This Week In 5 Minutes', 'Explained: The Election']],
    ['Midnight Sketch Club', 8, ['Unhinged Office Sketch', 'When Your Group Chat Goes Silent', 'Customer Service Hotline']],
    ['Trail & Tread', 7, ['Solo Camping In A Storm', 'Hiking The Hidden Ridge', 'Van Life Tour']],
    ['Fretboard Friend', 6, ['Learn This Riff In 5 Minutes', 'Guitar Gear Under $100', 'Every Chord Explained']],
    ['Court Vision', 6, ['Top 10 Plays Of The Week', 'Breaking Down The Finals', 'Rookie Highlights']],
    ['Paws & Whiskers', 5, ['Cat Discovers Cucumber', 'Dog Learns To Skateboard', 'Rescue Kitten Update']],
    ['Minimal Mondays', 5, ['My Morning Routine', 'Decluttering My Whole Apartment', 'Desk Setup Tour']],
    ['History Unboxed', 5, ['The Weirdest Ancient Inventions', 'Why Rome Really Fell', 'Lost Cities']],
    ['Gearhead Garage', 4, ['Restoring A Rusty Classic', 'Engine Rebuild Timelapse', 'Cheapest Track Car']],
    ['Film Frame', 4, ['Why This Scene Works', 'Every Oscar Winner Ranked', 'The Art Of Colour Grading']],
  ];

  // Rough share of watching by hour of day (evening/late-night heavy).
  const HOUR_WEIGHTS = [6, 4, 3, 2, 1, 1, 1, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 6, 7, 8, 9, 10, 10, 8];

  function mulberry32(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function weightedPick(rand, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    let x = rand() * total;
    for (let i = 0; i < weights.length; i++) {
      x -= weights[i];
      if (x < 0) return i;
    }
    return weights.length - 1;
  }

  const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function fakeId(rand) {
    let s = '';
    for (let i = 0; i < 11; i++) s += ID_CHARS[Math.floor(rand() * ID_CHARS.length)];
    return s;
  }

  const ACTIVITY = ['YouTube watch history'];

  function generateSample({ count = 6000, days = 420, seed = 42, now = Date.now() } = {}) {
    const rand = mulberry32(seed);

    const channels = CHANNELS.map(([name, weight, titles]) => {
      const url = `https://www.youtube.com/channel/UC${fakeId(rand)}${fakeId(rand).slice(0, 11)}`;
      const videos = [];
      for (const t of titles) {
        for (let part = 1; part <= 4; part++) {
          videos.push({ id: fakeId(rand), title: part === 1 ? t : `${t} (Part ${part})` });
        }
      }
      return { name, weight, url, videos };
    });
    const weights = channels.map((c) => c.weight);

    // A few favourites that get rewatched a lot.
    const favourites = [];
    for (let i = 0; i < 8; i++) {
      const c = channels[weightedPick(rand, weights)];
      favourites.push({ c, v: c.videos[Math.floor(rand() * c.videos.length)] });
    }

    const items = [];
    for (let i = 0; i < count; i++) {
      // Skew towards recent days.
      const dayOffset = Math.floor(Math.pow(rand(), 1.4) * days);
      const d = new Date(now - dayOffset * DAY);
      d.setHours(weightedPick(rand, HOUR_WEIGHTS), Math.floor(rand() * 60), Math.floor(rand() * 60), 0);
      if (d.getTime() > now) continue;

      let c, v;
      if (rand() < 0.08) ({ c, v } = favourites[Math.floor(rand() * favourites.length)]);
      else {
        c = channels[weightedPick(rand, weights)];
        v = c.videos[Math.floor(rand() * c.videos.length)];
      }

      items.push({
        header: c.name === 'Lofi Lagoon' && rand() < 0.5 ? 'YouTube Music' : 'YouTube',
        title: `Watched ${v.title}`,
        titleUrl: `https://www.youtube.com/watch?v=${v.id}`,
        subtitles: [{ name: c.name, url: c.url }],
        time: d.toISOString(),
        products: ['YouTube'],
        activityControls: ACTIVITY,
      });
    }

    // Sprinkle in ads and removed videos, which the parser should skip.
    for (let i = 0; i < 40; i++) {
      const t = new Date(now - Math.floor(rand() * days) * DAY).toISOString();
      if (i % 2) {
        items.push({
          header: 'YouTube',
          title: 'Watched Totally Real Ad',
          titleUrl: `https://www.youtube.com/watch?v=${fakeId(rand)}`,
          time: t,
          products: ['YouTube'],
          details: [{ name: 'From Google Ads' }],
          activityControls: ACTIVITY,
        });
      } else {
        items.push({
          header: 'YouTube',
          title: 'Watched a video that has been removed',
          titleUrl: `https://www.youtube.com/watch?v=${fakeId(rand)}`,
          time: t,
          products: ['YouTube'],
          activityControls: ACTIVITY,
        });
      }
    }

    items.sort((a, b) => (a.time < b.time ? 1 : -1));
    return items;
  }

  YTR.generateSample = generateSample;
})();
