// UI wiring.
(function () {
  const YTR = globalThis.YTR;
  const CONFIG = globalThis.TUBECEIPT_CONFIG || {};
  const $ = (sel) => document.querySelector(sel);
  const MAX_ENRICH = 5000; // 100 API quota units max

  const state = {
    source: 'history', // 'history' (Takeout upload) | 'likes' (quick mode)
    entries: [],
    range: '6m',
    mode: 'channels',
    name: '',
    cache: new Map(),
    enriched: false,
    subscriptions: null,
    undated: false,
    stats: null,
  };

  const fontsReady = document.fonts
    ? Promise.all([
        document.fonts.load('400 16px "Space Mono"'),
        document.fonts.load('700 16px "Space Mono"'),
      ]).catch(() => {})
    : Promise.resolve();

  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  function setStatus(el, msg, isError) {
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
  }

  // ---------- Loading ----------

  async function handleFile(file) {
    const status = $('#status');
    setStatus(status, `Reading ${file.name}…`);
    try {
      const text = await file.text();
      const head = text.slice(0, 2000);
      const isJSON = /\.json$/i.test(file.name) || /^\s*[[{]/.test(head);
      const isHTML = /\.html?$/i.test(file.name) || /<(html|div|!doctype)/i.test(head);
      if (!isJSON && !isHTML) throw new Error("That doesn't look like a Takeout watch-history file.");
      setStatus(status, 'Crunching your history…');
      await nextFrame();
      const result = isJSON ? YTR.parseTakeoutJSON(text) : YTR.parseTakeoutHTML(text);
      await loadHistory(result, file.name);
    } catch (err) {
      console.error(err);
      setStatus(status, err.message || String(err), true);
    }
  }

  async function loadSample() {
    try {
      const json = JSON.stringify(YTR.generateSample());
      await loadHistory(YTR.parseTakeoutJSON(json), 'sample data');
    } catch (err) {
      console.error(err);
      setStatus($('#status'), err.message || String(err), true);
    }
  }

  async function loadHistory(result, source) {
    if (!result.entries.length) {
      throw new Error(
        'No watched videos found. Make sure you uploaded watch-history (not search-history) and that watch history was turned on.'
      );
    }
    const { ads, removed } = result.skipped;
    setStatus(
      $('#status'),
      `Loaded ${result.entries.length.toLocaleString()} videos from ${source}` +
        (ads || removed ? ` (skipped ${ads} ads, ${removed} removed videos).` : '.')
    );
    await showResults({
      source: 'history',
      entries: result.entries,
      cache: new Map(),
      enriched: false,
      subscriptions: null,
      undated: false,
    });
  }

  async function quickMode() {
    const status = $('#status');
    const btn = $('#quick-btn');
    if (!CONFIG.googleClientId) {
      return setStatus(status, 'Quick mode isn\u2019t set up yet: add your Google OAuth client ID to config.js (see README).', true);
    }
    if (location.protocol === 'file:') {
      return setStatus(status, 'Google sign-in needs a web server. Run "node scripts/serve.js" and open http://localhost:8080.', true);
    }
    btn.disabled = true;
    try {
      setStatus(status, 'Waiting for Google sign-in…');
      const data = await YTR.fetchQuickData(CONFIG.googleClientId, (msg) => setStatus(status, msg));
      if (!data.entries.length && !data.subscriptions.length) {
        throw new Error('No liked videos or subscriptions found on this account. Try the watch-history upload instead.');
      }
      setStatus(
        status,
        `Loaded ${data.entries.length.toLocaleString()} liked videos and ${data.subscriptions.length.toLocaleString()} subscriptions.`
      );
      await showResults({ source: 'likes', ...data, enriched: true });
    } catch (err) {
      console.error(err);
      setStatus(status, err.message || String(err), true);
    } finally {
      btn.disabled = false;
    }
  }

  async function showResults(data) {
    Object.assign(state, data);
    setStatus($('#enrich-status'), '');
    configureControls();
    await fontsReady;
    $('#upload-section').hidden = true;
    $('#results').hidden = false;
    recompute();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Show/hide controls that only make sense for one data source.
  function configureControls() {
    const likes = state.source === 'likes';
    $('#range-group').hidden = state.undated;
    $('#enrich-panel').hidden = likes;
    $('#mode-seg [data-mode="videos"]').hidden = likes;
    $('#hour-card').hidden = state.undated;
    $('#hour-title').textContent = likes ? 'When you hit like' : 'When you watch';
    $('#list-title').textContent = likes ? 'Longest subscriptions' : 'On repeat';
    setMode('channels');
  }

  function setMode(mode) {
    state.mode = mode;
    $('#mode-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  }

  // ---------- Rendering ----------

  function recompute() {
    const filtered = state.undated ? state.entries : YTR.filterByRange(state.entries, state.range);
    state.stats = YTR.computeStats(filtered, state.enriched ? state.cache : null);
    const hasCategories = state.stats.categories.length > 0;
    $('#mode-seg [data-mode="categories"]').hidden = !hasCategories;
    if (state.mode === 'categories' && !hasCategories) setMode('channels');
    redraw();
    renderExtras(state.stats);
  }

  function redraw() {
    YTR.drawReceipt($('#receipt'), state.stats, {
      range: state.range,
      mode: state.mode,
      name: state.name,
      source: state.source,
      undated: state.undated,
      subscriptions: state.subscriptions ? state.subscriptions.length : null,
    });
  }

  function renderExtras(stats) {
    const likes = state.source === 'likes';

    // Hour chart
    const chart = $('#hour-chart');
    chart.replaceChildren();
    const max = Math.max(1, ...stats.hours);
    stats.hours.forEach((n, h) => {
      const bar = document.createElement('div');
      bar.style.height = `${(n / max) * 100}%`;
      bar.title = `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}: ${n.toLocaleString()} videos`;
      if (h === stats.peakHour && n > 0) bar.className = 'peak';
      chart.appendChild(bar);
    });
    $('#hour-caption').textContent = stats.total
      ? `${Math.round(stats.nightOwlPct * 100)}% of your ${likes ? 'likes' : 'watching'} happen between midnight and 5am.`
      : '';

    // Side list: rewatches (history) or oldest subscriptions (likes)
    const list = $('#rewatch-list');
    list.replaceChildren();
    const rows = likes
      ? (state.subscriptions || []).slice(0, 5).map((s) => ({
          text: s.title,
          href: s.channelId ? `https://www.youtube.com/channel/${encodeURIComponent(s.channelId)}` : null,
          meta: Number.isNaN(s.time) ? '' : `subscribed ${new Date(s.time).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })}`,
        }))
      : stats.rewatched.slice(0, 5).map((v) => ({
          text: v.title,
          href: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
          meta: `${v.channel} · watched ${v.count}×`,
        }));
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'meta';
      li.textContent = likes ? 'No subscriptions found.' : 'No rewatches in this range.';
      list.appendChild(li);
    }
    for (const r of rows) {
      const li = document.createElement('li');
      const a = document.createElement(r.href ? 'a' : 'span');
      if (r.href) {
        a.href = r.href;
        a.target = '_blank';
        a.rel = 'noopener';
      }
      a.textContent = r.text;
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = r.meta;
      li.append(a, meta);
      list.appendChild(li);
    }

    // Categories (after enrichment, or always in quick mode)
    const card = $('#category-card');
    card.hidden = !stats.categories.length;
    const cats = $('#category-list');
    cats.replaceChildren();
    for (const c of stats.categories.slice(0, 8)) {
      const li = document.createElement('li');
      li.textContent = `${c.name} — ${Math.round(c.share * 100)}%`;
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('span');
      fill.style.width = `${c.share * 100}%`;
      bar.appendChild(fill);
      li.appendChild(bar);
      cats.appendChild(li);
    }
  }

  // ---------- Enrichment (history mode) ----------

  async function enrich() {
    const key = $('#api-key').value.trim();
    const status = $('#enrich-status');
    if (!key) return setStatus(status, 'Paste an API key first.', true);

    // Prioritise the most-watched videos across all time.
    const counts = new Map();
    for (const e of state.entries) counts.set(e.videoId, (counts.get(e.videoId) || 0) + 1);
    const ids = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_ENRICH).map(([id]) => id);

    const btn = $('#enrich-btn');
    btn.disabled = true;
    try {
      await YTR.enrichVideos(ids, { key }, state.cache, (done, total) =>
        setStatus(status, `Looking up videos… ${done.toLocaleString()} / ${total.toLocaleString()}`)
      );
      state.enriched = true;
      recompute();
      const pct = Math.round(state.stats.enrichedCoverage * 100);
      setStatus(
        status,
        `Done! Durations found for ${pct}% of watches in this range` +
          (counts.size > MAX_ENRICH ? ` (looked up your top ${MAX_ENRICH.toLocaleString()} videos).` : '.') +
          ' Hours are estimated — we can\u2019t tell how much of each video you actually watched.'
      );
    } catch (err) {
      console.error(err);
      setStatus(status, err.message || String(err), true);
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- Export ----------

  function receiptBlob() {
    return new Promise((resolve) => $('#receipt').toBlob(resolve, 'image/png'));
  }

  async function download() {
    const blob = await receiptBlob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tubeceipt-${state.source}-${state.range}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function share() {
    const blob = await receiptBlob();
    const file = new File([blob], `tubeceipt-${state.range}.png`, { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: 'My Tubeceipt' });
    } catch (err) {
      if (err.name !== 'AbortError') console.error(err);
    }
  }

  // ---------- Events ----------

  function init() {
    const input = $('#file-input');
    const drop = $('#dropzone');

    input.addEventListener('change', () => input.files[0] && handleFile(input.files[0]));
    drop.addEventListener('click', (e) => {
      if (e.target.closest('button, label')) return;
      input.click();
    });
    drop.addEventListener('keydown', (e) => {
      if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        input.click();
      }
    });
    ['dragenter', 'dragover'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add('drag');
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.remove('drag');
      })
    );
    drop.addEventListener('drop', (e) => {
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    $('#quick-btn').addEventListener('click', quickMode);
    $('#sample-btn').addEventListener('click', loadSample);

    $('#range-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      $('#range-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
      state.range = btn.dataset.range;
      recompute();
    });
    $('#mode-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      setMode(btn.dataset.mode);
      redraw();
    });
    $('#name-input').addEventListener('input', (e) => {
      state.name = e.target.value;
      redraw();
    });

    $('#enrich-btn').addEventListener('click', enrich);
    $('#api-key').addEventListener('keydown', (e) => e.key === 'Enter' && enrich());
    $('#download-btn').addEventListener('click', download);
    $('#share-btn').addEventListener('click', share);
    $('#reset-btn').addEventListener('click', () => {
      input.value = '';
      $('#results').hidden = true;
      $('#upload-section').hidden = false;
      setStatus($('#status'), '');
    });

    try {
      const probe = new File([new Blob()], 'x.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [probe] })) $('#share-btn').hidden = false;
    } catch (_) {
      /* sharing unsupported */
    }
  }

  init();
})();
