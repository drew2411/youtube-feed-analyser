// YouTube Data API v3 helpers.
// enrichVideos looks up durations + categories (videos.list, 1 quota unit per 50 videos),
// authenticated with either the user's own API key or an OAuth access token.
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});
  const API = 'https://www.googleapis.com/youtube/v3/';

  // Standard YouTube video category IDs.
  const CATEGORY_NAMES = {
    1: 'Film & Animation', 2: 'Autos & Vehicles', 10: 'Music', 15: 'Pets & Animals', 17: 'Sports',
    18: 'Short Movies', 19: 'Travel & Events', 20: 'Gaming', 21: 'Videoblogging', 22: 'People & Blogs',
    23: 'Comedy', 24: 'Entertainment', 25: 'News & Politics', 26: 'Howto & Style', 27: 'Education',
    28: 'Science & Technology', 29: 'Nonprofits & Activism', 30: 'Movies', 43: 'Shows', 44: 'Trailers',
  };

  function parseISODuration(s) {
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s || '');
    if (!m) return 0;
    return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
  }

  /** auth: { key } or { token } */
  async function youtubeApi(path, params, auth) {
    const qs = new URLSearchParams(params);
    if (auth.key) qs.set('key', auth.key);
    const headers = auth.token ? { Authorization: `Bearer ${auth.token}` } : {};
    const res = await fetch(`${API}${path}?${qs}`, { headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = body && body.error;
      const err = new Error(((e && e.message) || `YouTube API error (${res.status})`).replace(/<[^>]+>/g, ''));
      err.status = res.status;
      err.reason = e && e.errors && e.errors[0] && e.errors[0].reason;
      throw err;
    }
    return body;
  }

  /**
   * Fills `cache` (Map videoId -> {seconds, category} | null) for the given ids.
   * null means the video is unavailable (deleted/private).
   */
  async function enrichVideos(ids, auth, cache, onProgress) {
    const todo = [...new Set(ids)].filter((id) => !cache.has(id));
    for (let i = 0; i < todo.length; i += 50) {
      const batch = todo.slice(i, i + 50);
      const body = await youtubeApi(
        'videos',
        { part: 'contentDetails,snippet', fields: 'items(id,contentDetails/duration,snippet/categoryId)', id: batch.join(',') },
        auth
      );

      const found = new Set();
      for (const item of body.items || []) {
        cache.set(item.id, {
          seconds: parseISODuration(item.contentDetails && item.contentDetails.duration),
          category: CATEGORY_NAMES[item.snippet && item.snippet.categoryId] || 'Other',
        });
        found.add(item.id);
      }
      for (const id of batch) if (!found.has(id)) cache.set(id, null);

      if (onProgress) onProgress(Math.min(i + 50, todo.length), todo.length);
    }
    return cache;
  }

  YTR.CATEGORY_NAMES = CATEGORY_NAMES;
  YTR.youtubeApi = youtubeApi;
  YTR.enrichVideos = enrichVideos;
  YTR.parseISODuration = parseISODuration;
})();
