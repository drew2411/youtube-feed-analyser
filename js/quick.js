// Quick mode: sign in with Google (youtube.readonly) and fetch liked videos + subscriptions.
// YouTube's API does not expose watch history, so likes are the closest instant signal.
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});
  const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
  const MAX_LIKES = 1000; // ~40 quota units per user
  const MAX_SUBS = 1000; // ~20 quota units per user

  function loadGis() {
    if (globalThis.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error("Couldn't load Google sign-in. Check your connection or ad blocker."));
      document.head.appendChild(s);
    });
  }

  function getAccessToken(clientId) {
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (r) => {
          if (r.error) reject(new Error(r.error_description || r.error));
          else if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE))
            reject(new Error('YouTube access was not granted, so there is nothing to analyse.'));
          else resolve(r.access_token);
        },
        error_callback: (e) =>
          reject(new Error(e && e.type === 'popup_closed' ? 'Sign-in was cancelled.' : 'Sign-in failed or the popup was blocked.')),
      });
      client.requestAccessToken();
    });
  }

  async function paginate(path, params, token, max, onCount) {
    const items = [];
    let pageToken;
    do {
      const body = await YTR.youtubeApi(path, { ...params, maxResults: 50, ...(pageToken ? { pageToken } : {}) }, { token });
      items.push(...(body.items || []));
      pageToken = body.nextPageToken;
      if (onCount) onCount(items.length);
    } while (pageToken && items.length < max);
    return items.slice(0, max);
  }

  const isMissing = (e) => e.status === 404 || /NotFound|Forbidden/i.test(e.reason || '');

  async function fetchQuickData(clientId, onProgress) {
    await loadGis();
    const token = await getAccessToken(clientId);

    try {
      // Subscriptions
      onProgress('Fetching subscriptions…');
      let subs = [];
      try {
        subs = await paginate('subscriptions', { part: 'snippet', mine: 'true', order: 'alphabetical' }, token, MAX_SUBS, (n) =>
          onProgress(`Fetching subscriptions… ${n}`)
        );
      } catch (e) {
        if (!isMissing(e)) throw e;
      }

      // Liked videos. The "LL" playlist gives the date each video was liked.
      onProgress('Fetching liked videos…');
      const entries = [];
      const cache = new Map();
      let undated = false;
      try {
        const items = await paginate('playlistItems', { part: 'snippet,contentDetails', playlistId: 'LL' }, token, MAX_LIKES, (n) =>
          onProgress(`Fetching liked videos… ${n}`)
        );
        for (const it of items) {
          const s = it.snippet || {};
          const videoId = (it.contentDetails && it.contentDetails.videoId) || (s.resourceId && s.resourceId.videoId);
          const time = Date.parse(s.publishedAt);
          if (!videoId || !s.videoOwnerChannelTitle || Number.isNaN(time)) continue; // deleted/private
          entries.push({
            videoId,
            title: s.title,
            channel: s.videoOwnerChannelTitle,
            channelUrl: s.videoOwnerChannelId ? `https://www.youtube.com/channel/${s.videoOwnerChannelId}` : null,
            time,
          });
        }
        onProgress('Looking up video details…');
        await YTR.enrichVideos(entries.map((e) => e.videoId), { token }, cache, (d, t) =>
          onProgress(`Looking up video details… ${d} / ${t}`)
        );
      } catch (e) {
        if (!isMissing(e)) throw e;
        // Fallback: no like dates available, but we still get the videos.
        undated = true;
        const vids = await paginate('videos', { part: 'snippet,contentDetails', myRating: 'like' }, token, MAX_LIKES, (n) =>
          onProgress(`Fetching liked videos… ${n}`)
        );
        const now = Date.now();
        for (const v of vids) {
          entries.push({
            videoId: v.id,
            title: v.snippet.title,
            channel: v.snippet.channelTitle,
            channelUrl: `https://www.youtube.com/channel/${v.snippet.channelId}`,
            time: now,
          });
          cache.set(v.id, {
            seconds: YTR.parseISODuration(v.contentDetails.duration),
            category: YTR.CATEGORY_NAMES[v.snippet.categoryId] || 'Other',
          });
        }
      }

      const subscriptions = subs
        .map((s) => ({
          title: s.snippet.title,
          channelId: s.snippet.resourceId && s.snippet.resourceId.channelId,
          time: Date.parse(s.snippet.publishedAt),
        }))
        .sort((a, b) => a.time - b.time);

      return { entries, cache, subscriptions, undated };
    } finally {
      // We only need the token once — revoke it so we hold no access afterwards.
      google.accounts.oauth2.revoke(token, () => {});
    }
  }

  YTR.fetchQuickData = fetchQuickData;
})();
