// Turns parsed entries into receipt-ready stats.
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});
  const DAY = 86400000;
  const MAX_SECONDS_PER_WATCH = 2 * 3600; // cap long streams so one 10h video doesn't dominate

  const RANGES = {
    '4w': { days: 28, label: 'Last 4 weeks' },
    '6m': { days: 182, label: 'Last 6 months' },
    '1y': { days: 365, label: 'Last year' },
    all: { days: Infinity, label: 'All time' },
  };

  // Ranges are relative to the most recent watch in the file, so older exports still work.
  function filterByRange(entries, range) {
    const r = RANGES[range] || RANGES.all;
    if (!entries.length || r.days === Infinity) return entries;
    let latest = -Infinity;
    for (const e of entries) if (e.time > latest) latest = e.time;
    const cutoff = latest - r.days * DAY;
    return entries.filter((e) => e.time >= cutoff);
  }

  function argmax(arr) {
    let best = 0;
    for (let i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
    return best;
  }

  function longestStreak(dayNums) {
    const days = [...dayNums].sort((a, b) => a - b);
    let best = days.length ? 1 : 0;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
      run = days[i] === days[i - 1] + 1 ? run + 1 : 1;
      if (run > best) best = run;
    }
    return best;
  }

  const CATEGORY_PERSONAS = {
    Gaming: 'Gamer Brain',
    Music: 'Human Jukebox',
    Education: 'Lifelong Learner',
    'Science & Technology': 'Tech Goblin',
    Comedy: 'Professional Laugher',
    'News & Politics': 'Doomscroller',
    Sports: 'Armchair Athlete',
    'Howto & Style': 'DIY Disciple',
    'Film & Animation': 'Cinephile',
    'People & Blogs': 'Vlog Enjoyer',
    Entertainment: 'Entertainment Omnivore',
    'Pets & Animals': 'Cat Video Connoisseur',
    'Autos & Vehicles': 'Gearhead',
    'Travel & Events': 'Armchair Traveller',
  };

  function personality(s) {
    if (!s.total) return 'Nothing to see here';
    const topShare = s.topChannels[0].count / s.total;
    if (s.topCategory && s.topCategory.share > 0.4 && CATEGORY_PERSONAS[s.topCategory.name]) {
      return CATEGORY_PERSONAS[s.topCategory.name];
    }
    if (s.nightOwlPct > 0.25) return 'Certified 3AM Goblin';
    if (topShare > 0.2) return `${s.topChannels[0].name} Superfan`;
    if (s.rewatchRatio > 1.4) return 'Comfort Rewatcher';
    if (s.avgPerActiveDay > 40) return 'Bottomless Scroller';
    if (s.uniqueChannels / s.total > 0.5) return 'Algorithm Explorer';
    return 'Well-Rounded Watcher';
  }

  /**
   * @param entries parsed entries
   * @param enrichment optional Map videoId -> { seconds, category } | null
   */
  function computeStats(entries, enrichment) {
    const channels = new Map();
    const videos = new Map();
    const hours = new Array(24).fill(0);
    const weekdays = new Array(7).fill(0);
    const dayNums = new Set();
    const categories = new Map();
    let first = Infinity;
    let last = -Infinity;
    let seconds = 0;
    let timedWatches = 0;
    let categorisedWatches = 0;

    for (const e of entries) {
      const d = new Date(e.time);
      hours[d.getHours()]++;
      weekdays[d.getDay()]++;
      dayNums.add(Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY));
      if (e.time < first) first = e.time;
      if (e.time > last) last = e.time;

      let c = channels.get(e.channel);
      if (!c) channels.set(e.channel, (c = { name: e.channel, url: e.channelUrl, count: 0 }));
      c.count++;

      let v = videos.get(e.videoId);
      if (!v) videos.set(e.videoId, (v = { id: e.videoId, title: e.title, channel: e.channel, count: 0 }));
      v.count++;

      if (enrichment) {
        const info = enrichment.get(e.videoId);
        if (info) {
          if (info.seconds > 0) {
            seconds += Math.min(info.seconds, MAX_SECONDS_PER_WATCH);
            timedWatches++;
          }
          if (info.category) {
            categories.set(info.category, (categories.get(info.category) || 0) + 1);
            categorisedWatches++;
          }
        }
      }
    }

    const total = entries.length;
    const byCount = (a, b) => b.count - a.count;
    const topChannels = [...channels.values()].sort(byCount).slice(0, 50);
    const topVideos = [...videos.values()].sort(byCount).slice(0, 50);
    const rewatched = topVideos.filter((v) => v.count > 1).slice(0, 10);

    const nightWatches = hours.slice(0, 5).reduce((a, b) => a + b, 0);

    let topCategory = null;
    let categoryList = [];
    if (categorisedWatches > 0) {
      categoryList = [...categories.entries()]
        .map(([name, count]) => ({ name, count, share: count / categorisedWatches }))
        .sort(byCount);
      topCategory = categoryList[0];
    }

    // Extrapolate watch time to un-enriched watches using the average known duration.
    let estHours = null;
    if (timedWatches > 0) {
      estHours = ((seconds / timedWatches) * total) / 3600;
    }

    const stats = {
      total,
      uniqueVideos: videos.size,
      uniqueChannels: channels.size,
      topChannels,
      topVideos,
      rewatched,
      hours,
      weekdays,
      peakHour: argmax(hours),
      peakDay: argmax(weekdays),
      activeDays: dayNums.size,
      longestStreak: longestStreak(dayNums),
      avgPerActiveDay: dayNums.size ? total / dayNums.size : 0,
      nightOwlPct: total ? nightWatches / total : 0,
      rewatchRatio: videos.size ? total / videos.size : 0,
      first: total ? first : null,
      last: total ? last : null,
      estHours,
      enrichedCoverage: total && enrichment ? timedWatches / total : 0,
      topCategory,
      categories: categoryList,
    };
    stats.personality = personality(stats);
    return stats;
  }

  YTR.RANGES = RANGES;
  YTR.filterByRange = filterByRange;
  YTR.computeStats = computeStats;
})();
