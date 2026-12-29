// Parses Google Takeout YouTube watch history (JSON or HTML) into a flat list of entries:
//   { videoId, title, channel, channelUrl, time (ms epoch), product }
(function () {
  const YTR = (globalThis.YTR = globalThis.YTR || {});

  const VIDEO_ID_RE = /[?&]v=([\w-]{11})/;

  function videoIdFromUrl(url) {
    if (!url) return null;
    const m = String(url).match(VIDEO_ID_RE);
    return m ? m[1] : null;
  }

  function cleanTitle(title) {
    return String(title || '').replace(/^Watched\s+/, '').trim();
  }

  function parseTakeoutJSON(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error("Couldn't read that file as JSON. Is it the watch-history.json from Google Takeout?");
    }
    if (!Array.isArray(data)) {
      throw new Error("Unexpected file format — expected a list of watch history items.");
    }

    const entries = [];
    const skipped = { ads: 0, removed: 0 };

    for (const item of data) {
      if (!item || typeof item.title !== 'string' || !item.time) continue;

      if (Array.isArray(item.details) && item.details.some((d) => /Google Ads/i.test(d && d.name))) {
        skipped.ads++;
        continue;
      }

      const videoId = videoIdFromUrl(item.titleUrl);
      const channel = Array.isArray(item.subtitles) ? item.subtitles[0] : null;
      if (!videoId || !channel || !channel.name) {
        // Removed/private videos have no URL or no channel.
        skipped.removed++;
        continue;
      }

      const time = Date.parse(item.time);
      if (Number.isNaN(time)) continue;

      entries.push({
        videoId,
        title: cleanTitle(item.title),
        channel: channel.name,
        channelUrl: channel.url || null,
        time,
        product: item.header || 'YouTube',
      });
    }

    return { entries, skipped };
  }

  // Takeout HTML dates look like "Dec 27, 2026, 10:46:04 PM IST" (often with a narrow no-break space).
  function parseLooseDate(s) {
    const cleaned = String(s)
      .replace(/[\u202f\u00a0]/g, ' ')
      .replace(/\s+(GMT|UTC)[+-]\d{1,2}(:?\d{2})?$/i, '')
      .replace(/\s+[A-Z]{2,5}$/, '')
      .trim();
    const t = Date.parse(cleaned);
    return Number.isNaN(t) ? null : t;
  }

  function parseTakeoutHTML(text) {
    if (typeof DOMParser === 'undefined') throw new Error('HTML parsing requires a browser.');
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const cells = doc.querySelectorAll('.outer-cell');
    if (!cells.length) {
      throw new Error("Couldn't find any history items in that HTML file. Is it watch-history.html from Google Takeout?");
    }

    const entries = [];
    const skipped = { ads: 0, removed: 0 };

    for (const cell of cells) {
      const content = cell.querySelector('.content-cell');
      if (!content) continue;

      const caption = cell.querySelector('.content-cell.mdl-typography--caption');
      if (caption && /Google Ads/i.test(caption.textContent)) {
        skipped.ads++;
        continue;
      }

      const links = content.querySelectorAll('a');
      const videoLink = links[0];
      const channelLink = links[1];
      const videoId = videoIdFromUrl(videoLink && videoLink.getAttribute('href'));
      if (!videoId || !channelLink) {
        skipped.removed++;
        continue;
      }

      // The date is the last non-empty text node in the content cell.
      let dateText = '';
      for (const node of content.childNodes) {
        if (node.nodeType === 3 && node.textContent.trim()) dateText = node.textContent.trim();
      }
      const time = parseLooseDate(dateText);
      if (time == null) continue;

      const header = cell.querySelector('.header-cell');
      entries.push({
        videoId,
        title: videoLink.textContent.trim(),
        channel: channelLink.textContent.trim(),
        channelUrl: channelLink.getAttribute('href'),
        time,
        product: header ? header.textContent.trim() : 'YouTube',
      });
    }

    return { entries, skipped };
  }

  YTR.parseTakeoutJSON = parseTakeoutJSON;
  YTR.parseTakeoutHTML = parseTakeoutHTML;
  YTR.parseLooseDate = parseLooseDate;
})();
