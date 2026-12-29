// Draws the receipt onto a <canvas>. The same canvas is shown on screen and exported as PNG.
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});

  const W = 420; // paper width (CSS px)
  const M = 18; // margin around paper for the shadow
  const PAD = 30; // inner padding
  const TOOTH = 8; // torn-edge tooth height
  const FONT_FAMILY = '"Space Mono", "Courier New", Courier, monospace';
  const INK = '#222222';
  const MUTED = '#777777';
  const PAPER = '#fdfcf7';

  const RANGE_LABELS = { '4w': 'Last 4 weeks', '6m': 'Last 6 months', '1y': 'Last year', all: 'All time' };
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const HEIGHTS = { title: 46, center: 20, left: 20, row3: 21, row2: 20, divider: 18, big: 28, barcode: 64, small: 18 };

  const font = (size, bold) => `${bold ? '700 ' : ''}${size}px ${FONT_FAMILY}`;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function truncate(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(text.slice(0, mid) + '…').width <= max) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo).trimEnd() + '…';
  }

  function wrap(ctx, text, max) {
    const words = text.split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width <= max || !line) line = test;
      else {
        lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    return lines.slice(0, 3).map((l) => truncate(ctx, l, max));
  }

  function buildLines(ctx, stats, opts) {
    const L = [];
    const name = (opts.name || '').trim().toUpperCase() || 'YOU';
    const seed = hash(`${name}|${stats.total}|${opts.range}`);
    const r = rng(seed);
    const now = new Date();

    L.push({ t: 'title', text: 'TUBECEIPT' });
    const likes = opts.source === 'likes';
    const rangeText = opts.undated ? 'ALL TIME' : (RANGE_LABELS[opts.range] || '').toUpperCase();
    L.push({ t: 'center', text: `${rangeText} · ${likes ? 'LIKES' : 'WATCH HISTORY'}` });
    L.push({ t: 'space', h: 10 });
    L.push({ t: 'left', text: `ORDER #${1000 + Math.floor(r() * 9000)} FOR ${name}` });
    L.push({
      t: 'left',
      text: now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase(),
    });
    L.push({ t: 'divider' });
    L.push({ t: 'row3', a: 'QTY', b: 'ITEM', c: 'AMT', bold: true });
    L.push({ t: 'divider' });

    const videosMode = opts.mode === 'videos';
    const list = videosMode ? stats.topVideos : opts.mode === 'categories' ? stats.categories : stats.topChannels;
    const items = list.slice(0, 10);
    if (!items.length) L.push({ t: 'center', text: 'NOTHING WATCHED IN THIS RANGE' });
    items.forEach((it, i) => {
      L.push({
        t: 'row3',
        a: String(i + 1).padStart(2, '0'),
        b: (videosMode ? it.title : it.name).toUpperCase(),
        c: fmt(it.count),
      });
    });

    L.push({ t: 'divider' });
    L.push({ t: 'row2', a: 'ITEM COUNT:', b: String(items.length) });
    L.push({ t: 'row2', a: likes ? 'VIDEOS LIKED:' : 'VIDEOS WATCHED:', b: fmt(stats.total) });
    L.push({ t: 'row2', a: 'UNIQUE CHANNELS:', b: fmt(stats.uniqueChannels) });
    if (likes && opts.subscriptions != null) L.push({ t: 'row2', a: 'SUBSCRIPTIONS:', b: fmt(opts.subscriptions) });
    if (stats.estHours != null) {
      L.push({ t: 'row2', a: likes ? 'LIKED RUNTIME:' : 'EST. HOURS:', b: `${fmt(stats.estHours)} HRS` });
    }
    if (stats.topCategory) L.push({ t: 'row2', a: 'TOP CATEGORY:', b: stats.topCategory.name.toUpperCase() });
    if (stats.total && !opts.undated) {
      L.push({ t: 'row2', a: likes ? 'PEAK LIKE HOUR:' : 'PEAK HOUR:', b: hourLabel(stats.peakHour) });
      L.push({ t: 'row2', a: 'FAVE DAY:', b: DAYS[stats.peakDay].toUpperCase() });
      L.push({
        t: 'row2',
        a: likes ? 'LIKE STREAK:' : 'LONGEST STREAK:',
        b: `${stats.longestStreak} DAY${stats.longestStreak === 1 ? '' : 'S'}`,
      });
    }
    if (stats.total && !likes) {
      L.push({ t: 'row2', a: 'DAILY AVG:', b: `${stats.avgPerActiveDay.toFixed(1)} VIDS` });
      const rep = stats.rewatched[0];
      if (rep) L.push({ t: 'row2', a: 'ON REPEAT:', b: `${rep.title} x${rep.count}`.toUpperCase() });
    }

    L.push({ t: 'divider' });
    L.push({ t: 'center', text: 'TOTAL:' });
    ctx.font = font(20, true);
    for (const line of wrap(ctx, stats.personality.toUpperCase(), W - 2 * PAD)) L.push({ t: 'big', text: line });
    L.push({ t: 'divider' });

    L.push({ t: 'left', text: `CARD #: **** **** **** ${now.getFullYear()}` });
    L.push({ t: 'left', text: `AUTH CODE: ${String(Math.floor(r() * 1e6)).padStart(6, '0')}` });
    L.push({ t: 'left', text: `CARDHOLDER: ${name}` });
    L.push({ t: 'space', h: 12 });
    L.push({ t: 'center', text: 'THANK YOU FOR WATCHING!', bold: true });
    L.push({ t: 'space', h: 8 });
    L.push({ t: 'barcode', seed });
    L.push({ t: 'small', text: likes ? 'tubeceipt · quick mode · based on your likes' : 'tubeceipt' });
    return L;
  }

  function paperPath(ctx, x, y, w, h) {
    const n = Math.floor(w / (TOOTH * 2));
    const tw = w / n;
    ctx.beginPath();
    ctx.moveTo(x, y + TOOTH);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(x + i * tw + tw / 2, y);
      ctx.lineTo(x + (i + 1) * tw, y + TOOTH);
    }
    ctx.lineTo(x + w, y + h - TOOTH);
    for (let i = n; i > 0; i--) {
      ctx.lineTo(x + (i - 1) * tw + tw / 2, y + h);
      ctx.lineTo(x + (i - 1) * tw, y + h - TOOTH);
    }
    ctx.closePath();
  }

  function drawBarcode(ctx, seed, x0, y, w, h) {
    const r = rng(seed);
    let x = x0;
    while (true) {
      const bar = 1 + Math.floor(r() * 3);
      const gap = 1 + Math.floor(r() * 3);
      if (x + bar > x0 + w) break;
      ctx.fillRect(x, y, bar, h);
      x += bar + gap;
    }
  }

  function drawReceipt(canvas, stats, opts = {}) {
    const ctx = canvas.getContext('2d');
    const lines = buildLines(ctx, stats, opts);
    const heightOf = (l) => (l.t === 'space' ? l.h : HEIGHTS[l.t]);
    const paperH = lines.reduce((s, l) => s + heightOf(l), 0) + PAD * 2;
    const cssW = W + M * 2;
    const cssH = paperH + M * 2;
    const scale = Math.max(2, Math.ceil(globalThis.devicePixelRatio || 1));

    canvas.width = cssW * scale;
    canvas.height = cssH * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = PAPER;
    paperPath(ctx, M, M, W, paperH);
    ctx.fill();
    ctx.restore();

    ctx.translate(M, M);
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.textBaseline = 'middle';

    let y = PAD;
    for (const l of lines) {
      const h = heightOf(l);
      const cy = y + h / 2;
      switch (l.t) {
        case 'title':
          ctx.font = font(32, true);
          ctx.textAlign = 'center';
          ctx.fillText(l.text, W / 2, cy);
          break;
        case 'center':
          ctx.font = font(13, l.bold);
          ctx.textAlign = 'center';
          ctx.fillText(truncate(ctx, l.text, W - 2 * PAD), W / 2, cy);
          break;
        case 'big':
          ctx.font = font(20, true);
          ctx.textAlign = 'center';
          ctx.fillText(l.text, W / 2, cy);
          break;
        case 'small':
          ctx.font = font(11);
          ctx.textAlign = 'center';
          ctx.fillStyle = MUTED;
          ctx.fillText(l.text, W / 2, cy);
          ctx.fillStyle = INK;
          break;
        case 'left':
          ctx.font = font(13);
          ctx.textAlign = 'left';
          ctx.fillText(truncate(ctx, l.text, W - 2 * PAD), PAD, cy);
          break;
        case 'divider':
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PAD, Math.round(cy) + 0.5);
          ctx.lineTo(W - PAD, Math.round(cy) + 0.5);
          ctx.stroke();
          ctx.restore();
          break;
        case 'row3': {
          const aW = 40;
          const cW = 64;
          ctx.font = font(13, l.bold);
          ctx.textAlign = 'left';
          ctx.fillText(l.a, PAD, cy);
          ctx.fillText(truncate(ctx, l.b, W - 2 * PAD - aW - cW - 8), PAD + aW, cy);
          ctx.textAlign = 'right';
          ctx.fillText(l.c, W - PAD, cy);
          break;
        }
        case 'row2': {
          ctx.font = font(13);
          ctx.textAlign = 'left';
          ctx.fillText(l.a, PAD, cy);
          const aw = ctx.measureText(l.a).width;
          ctx.textAlign = 'right';
          ctx.fillText(truncate(ctx, l.b, W - 2 * PAD - aw - 12), W - PAD, cy);
          break;
        }
        case 'barcode':
          drawBarcode(ctx, l.seed, PAD, y + 4, W - 2 * PAD, h - 8);
          break;
      }
      y += h;
    }
  }

  YTR.drawReceipt = drawReceipt;
})();
